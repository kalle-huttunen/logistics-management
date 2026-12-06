-- Harden SECURITY DEFINER helpers against search-path injection (CVE-2018-1058).
--
-- get_my_role / get_my_asiakkuus_id / handle_new_user run with elevated
-- privileges and are the backbone of every RLS policy. Without an explicit
-- search_path a caller can shadow `profiles` or the `user_role` enum by
-- creating objects in a schema that precedes `public` on their session
-- search_path (typically `pg_temp`) and hijack the admin role check.
--
-- Pinning search_path to `public, pg_temp` (pg_temp last) forces name
-- resolution through our own schema first and closes the class of attacks.
-- `update_updated_at` is a plain SECURITY INVOKER trigger, but pinning it
-- is cheap hardening against future misuse.

ALTER FUNCTION public.get_my_role()         SET search_path = public, pg_temp;
ALTER FUNCTION public.get_my_asiakkuus_id() SET search_path = public, pg_temp;
ALTER FUNCTION public.handle_new_user()     SET search_path = public, pg_temp;
ALTER FUNCTION public.update_updated_at()   SET search_path = public, pg_temp;
