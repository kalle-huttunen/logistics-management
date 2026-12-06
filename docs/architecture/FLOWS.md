# End-to-end Flows

> **Cross-references:** [System](./SYSTEM.md) · [Security](./SECURITY.md) · [Integrations](./INTEGRATIONS.md) · [Edge Functions](./EDGE_FUNCTIONS.md)

Five concrete sequences. Each names the actor, the UI surface, the Edge Function (if any), the audit-log entry written, and the side effects. When something doesn't quite match what you read in a static doc, this is the doc that's right — flows are how the system actually behaves.

---

## 1. Customer places an order

**Actor:** customer · **UI:** Tilaukset → "Uusi tilaus" form

```
LoginPage → MFA verify (customer always has MFA) → Tilaukset
   │
   ▼
Form submit
   │
   ▼
INSERT into orders (status='tilattu', customer_id=auth.uid(), asiakkuus_id from profile)
   │
   ├── RLS allows: "Customer creates own orders" policy (the browser sends asiakkuus_id from the profile)
   ├── trigger orders_guard_role_writes (migration 009): refuses anything but an
   │     unassigned 'tilattu' order on the caller's own asiakkuus and one of its routes
   ├── audit_log: { action: 'create', entity_type: 'order', actor: customer.id }
   ▼
notify-order Edge Function fired (frontend, fire-and-forget)
   │
   └── reads admin + dispatcher recipients from profiles → email + SMS to them
```

The order shows up in the dispatcher's Kanban (`/hallintapaneeli`) immediately — Kanban filters by `.is('deleted_at', null)` and there is no asiakkuus filter for admin/dispatcher.

**Sibling visibility:** another user under the same `asiakkuus_id` will also see this order in their Tilaukset list (RLS resolves visibility through `get_my_asiakkuus_id()`).

---

## 2. Dispatcher assigns or changes driver

**Actor:** admin or dispatcher · **UI:** Hallintapaneeli (Kanban card)

### Initial assignment

```
Kanban card → driver picker → choose driver
   │
   ▼
UPDATE orders SET driver_id = X
   │
   ├── RLS: admin/dispatcher unrestricted on orders
   ├── trigger orders_sync_assignment_status (migration 008): the row has a
   │     driver and status 'tilattu' → status = 'kuski_maaritetty'
   ├── audit_log: { action: 'assign_driver', entity_type: 'order',
   │                metadata: { driver_id, driver_name, previous_driver_id } }
   ▼
notify-driver-assigned (type='assigned')
   │
   └── reads driver email + phone from profiles → email + SMS
```

### Replacement (driver swap)

```
Kanban card → driver picker → choose different driver
   │
   ▼
Confirm dialog ("Vaihda kuljettajaksi X?")
   │
   ▼
UPDATE orders SET driver_id = Y
   │   ─── status only resets to 'kuski_maaritetty' if it was 'tilattu' ───
   │       otherwise existing progress (lastattu/purettu/kirjattu) is preserved
   │
   ├── audit_log: { action: 'assign_driver', metadata: { driver_id: Y, previous_driver_id: X } }
   ▼
notify-driver-assigned for old driver (type='unassigned')   ─── parallel ───
notify-driver-assigned for new driver (type='assigned')
```

The two notification calls go in parallel; either failing toasts but does not roll back the assignment.

### Clearing the driver

The × on the driver chip writes `UPDATE orders SET driver_id = NULL`. The same trigger returns a `kuski_maaritetty` order to `tilattu`; an order further along keeps its status. Audit: `clear_driver { previous_driver_id }`; the cleared driver gets `notify-driver-assigned` with `type='unassigned'`.

The browser never sends a status computed from its own copy of the order, because two dispatchers' boards can each be out of date. The status is decided from the row as stored when the write runs. `syncAssignmentStatus()` in `src/lib/orders.ts` repeats the rule as a conditional update for a database that does not yet have migration 008; with the trigger in place it matches no row.

### Truck (planned) assignment

The same Kanban card carries a separate truck dropdown (`orders.truck_id`). Truck assignment is independent of driver assignment — neither implies the other, and changing one does not touch order `status`.

```
Kanban card → truck picker → choose truck
   │
   ▼
findTruckConflicts(truckId, requested_date)   ─── src/lib/trucks.ts ───
   │   selects other active orders on the same truck + same date (max 5)
   │
   ▼  if conflicts found:
Confirm-to-proceed warning lists the conflicting order codes. Same-date conflicts
are non-blocking — the dispatcher can confirm and continue. Cancelling aborts.
   │
   ▼
UPDATE orders SET truck_id = T
   │   ─── RLS: admin/dispatcher unrestricted on orders ───
   │
   ├── (initial set)   audit_log: { action: 'assign_truck', entity_type: 'order',
   │                                metadata: { truck_id, warned_conflict_with: [order_id, …] } }
   ├── (swap)          audit_log: { action: 'change_truck',
   │                                metadata: { from_truck_id, to_truck_id, warned_conflict_with } }
   ├── (clear to null) audit_log: { action: 'clear_truck',
   │                                metadata: { from_truck_id } }
```

`warned_conflict_with` is an array of order IDs the dispatcher was warned about (empty when no conflict surfaced). It is recorded only on `assign_truck` and `change_truck`; `clear_truck` skips it.

The Kalenteri order modal runs the same conflict check and confirm dialog (`findTruckConflicts()`) and writes the same three audit rows (`logTruckChange()` in `src/lib/trucks.ts`). The before value in each row is the stored truck, read just before the write.

The planned truck flows through to `notify-driver-assigned` — see Edge Function entry — which renders an optional `Auto:` line in the email + SMS body.

---

## 3. Driver completes a keikka

**Actor:** driver · **UI:** Tilaukset (driver view) → DriverOrderView

```
Driver opens own assigned order
   │
   ▼
"Lastattu" button
   │
   ▼
UPDATE orders SET status = 'lastattu'
   │   ─── RLS: "Driver advances own assigned order" ───
   ├── audit_log: status_change { from: 'kuski_maaritetty', to: 'lastattu' }
   ▼
"Purettu" button
   │
   ▼
UPDATE orders SET status = 'purettu'
   ├── audit_log: status_change { from: 'lastattu', to: 'purettu' }
   ▼
"Kirjaa keikka" → form (koodi, tyyppi, paivamaara, Auto, odometer_start, odometer_end)
   │   Auto picker defaults to order.truck_id (planned) but the driver may change
   │   it to the actual truck used. odometer_start / odometer_end are optional;
   │   when both are set, the `odometer_end_gte_start` CHECK constraint rejects
   │   a decreasing pair.
   │
   ▼
INSERT into kirjaukset (driver_id, order_id, truck_id, odometer_start, odometer_end, …)
   │   pricing.ts seeds unit_price via lookupUnitPrice(asiakkuus_route_id, tyyppi)
   │   against asiakkuus_route_prices; admin enters price manually if no row.
   │
   ├── trigger update_truck_odometer (SECURITY DEFINER, search_path pinned):
   │     when truck_id + odometer_end are present, runs
   │       UPDATE trucks SET last_known_odometer =
   │         GREATEST(COALESCE(last_known_odometer, 0), NEW.odometer_end)
   │     so a retroactive (lower) reading never decrements the meter.
   ▼
UPDATE orders SET status = 'kirjattu'
   ├── audit_log: create kirjaus + status_change { from: 'purettu', to: 'kirjattu' }
```

**Driver undo:** from `lastattu` or `purettu` only (not from `kirjattu`). "Kumoa lastaus" → status back to `kuski_maaritetty`; "Kumoa purku" → status back to `lastattu`. Each writes a `status_change` audit entry with the reverse transition. Undo from `kirjattu` is **not offered** — to correct, edit the kirjaus row directly (drivers can edit own kirjaus until admin approves).

---

## 4. Admin approves kirjaus → Fennoa invoice

**Actor:** admin · **UI:** Kirjaukset

```
Admin opens kirjaus row → "Hyväksy"
   │
   ▼
UPDATE kirjaukset SET approved = true
   ├── audit_log: { action: 'approve', entity_type: 'kirjaus' }
   ▼
"Luo Fennoa-lasku" button (visible only when approved + no fennoa_invoice_id yet)
   │
   ▼
src/lib/fennoa.ts → fennoa-create-invoice (Edge)
   │
   ├── JWT + role check (admin only)
   ├── Reads kirjaus + order + asiakkuus
   ├── Verifies asiakkuus has fennoa_customer_id (else error: must sync customer first)
   ├── Builds payload: customer, single line, vat_percent, payment_term, account_code from fennoa_config
   ├── POST to Fennoa
   ├── UPDATE kirjaukset SET fennoa_invoice_id, fennoa_invoice_no, fennoa_status='draft'
   ├── audit_log: { action: 'create_invoice', entity_type: 'fennoa', metadata: { fennoa_invoice_id } }
   ▼
[if fennoa_config.auto_approve = true]
   │
   ▼
fennoa-approve-invoice (chained inside same Edge call)
   ├── POST approve to Fennoa
   ├── [if auto_send] POST send to Fennoa
   ├── UPDATE kirjaukset SET fennoa_status = 'approved' or 'sent'
   ├── audit_log: { action: 'approve_invoice', entity_type: 'fennoa' }
```

**On error:** `kirjaukset.fennoa_error` is filled and the function returns 502. The frontend toasts. No automatic retry. Admin can re-trigger.

**Idempotency:** a second click while `fennoa_invoice_id IS NOT NULL` returns the existing reference (no double-create). To re-issue: void the invoice in Fennoa, clear the tracking columns, re-create.

**Once an invoice exists:** unapprove on the kirjaus is blocked (must void in Fennoa first).

---

## 5. Password recovery (with MFA)

**Actor:** any user (most relevant for admin/customer where MFA is required) · **UI:** LoginPage → email → ChangePasswordPage

```
LoginPage → "Unohditko salasanasi?" → enter email
   │
   ▼
supabase.auth.resetPasswordForEmail()  → user receives email
   │
   ▼
User clicks link → returns to app
   │   Supabase auth event: PASSWORD_RECOVERY
   │   auth-context flips passwordState = 'must_change' (sticky for the session)
   ▼
auth-context resolves profile + checkMfaState
   │
   │  If MFA factor is enrolled:
   ▼
[Gate 1] MfaVerifyPage  ─── must pass before anything else ───
   │
   ▼
[Gate 2] ChangePasswordPage  ─── because passwordState = 'must_change' ───
   │
   ▼
supabase.auth.updateUser({ password })  → 12-char minimum enforced
   │
   ▼
refreshPasswordState()  → reads must_change_password from profiles → 'ok'
   │   (if must_change_password was true, server-side trigger or admin-create-user
   │    flow had set it; the password update path also clears it.)
   ▼
[Gate 3] MFA enroll (skipped — factor already exists)
   ▼
App
```

**Why MFA verify is gate 1:** without this ordering, a password-recovery session from email would skip TOTP. With it, an attacker with email access still has to pass the second factor.

**`passwordState='must_change'` is sticky:** does not auto-clear on `TOKEN_REFRESHED`. Only `refreshPasswordState()` (called after a successful password change) or `signOut()` clears it. Touching the auth gate code: re-verify all four scenarios in [Security § Auth flow](./SECURITY.md#auth-flow).
