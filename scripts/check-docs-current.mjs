#!/usr/bin/env node
// Doc drift detector. Run via `npm run check:docs` (or directly).
//
// Catches the failure modes that actually happen:
//   1. Edge Function added/removed but EDGE_FUNCTIONS.md inventory not updated.
//   2. Tab added/removed but SYSTEM.md tabs table not updated.
//   3. CREATE TABLE in a migration but SYSTEM.md tables list not updated.
//   4. Migration files numbered out of sequence.
//
// Exits non-zero on any drift. Output is plain text, suitable for CI logs.

import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '..')

let failures = 0
const fail = (msg) => { failures++; console.error(`✗ ${msg}`) }
const ok = (msg) => console.log(`✓ ${msg}`)
const info = (msg) => console.log(`  ${msg}`)

function setDiff(a, b) { return [...a].filter((x) => !b.has(x)) }

// ─────────────────────────────────────────────────────────────────────────
// 1. Edge Function inventory
// ─────────────────────────────────────────────────────────────────────────
{
  const fnDir = join(repoRoot, 'supabase/functions')
  const fsFunctions = new Set(
    readdirSync(fnDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
      .map((d) => d.name),
  )

  const docPath = join(repoRoot, 'docs/architecture/EDGE_FUNCTIONS.md')
  if (!existsSync(docPath)) {
    fail(`EDGE_FUNCTIONS.md missing at ${docPath}`)
  } else {
    const doc = readFileSync(docPath, 'utf8')
    // Match function names in code-formatted cells: ` `name` `
    const docFunctions = new Set()
    for (const m of doc.matchAll(/\| `([a-z][a-z0-9-]+)`/g)) {
      const name = m[1]
      if (fsFunctions.has(name) || /^(admin-|notify-|fennoa-)/.test(name)) {
        docFunctions.add(name)
      }
    }

    const missingInDocs = setDiff(fsFunctions, docFunctions)
    const missingInFs = setDiff(docFunctions, fsFunctions)

    if (missingInDocs.length === 0 && missingInFs.length === 0) {
      ok(`Edge Function inventory matches filesystem (${fsFunctions.size})`)
    } else {
      if (missingInDocs.length) fail(`Edge Functions on disk but not in EDGE_FUNCTIONS.md: ${missingInDocs.join(', ')}`)
      if (missingInFs.length) fail(`Edge Functions in EDGE_FUNCTIONS.md but not on disk: ${missingInFs.join(', ')}`)
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────
// 2. Tab routes (TabShell.tsx vs SYSTEM.md)
// ─────────────────────────────────────────────────────────────────────────
{
  const tabShellPath = join(repoRoot, 'src/components/TabShell.tsx')
  const systemPath = join(repoRoot, 'docs/architecture/SYSTEM.md')

  if (!existsSync(tabShellPath)) {
    fail(`TabShell.tsx missing at ${tabShellPath}`)
  } else if (!existsSync(systemPath)) {
    fail(`SYSTEM.md missing at ${systemPath}`)
  } else {
    const tabShell = readFileSync(tabShellPath, 'utf8')
    const fsRoutes = new Set(
      [...tabShell.matchAll(/path:\s*'(\/[a-z-]+)'/g)].map((m) => m[1]),
    )

    const systemDoc = readFileSync(systemPath, 'utf8')
    const docRoutes = new Set(
      [...systemDoc.matchAll(/\|\s*`(\/[a-z-]+)`\s*\|/g)].map((m) => m[1]),
    )

    const missingInDocs = setDiff(fsRoutes, docRoutes)
    const missingInFs = setDiff(docRoutes, fsRoutes)

    if (missingInDocs.length === 0 && missingInFs.length === 0) {
      ok(`Tab routes match TabShell.tsx (${fsRoutes.size})`)
    } else {
      if (missingInDocs.length) fail(`Tab routes in TabShell.tsx but not in SYSTEM.md: ${missingInDocs.join(', ')}`)
      if (missingInFs.length) fail(`Tab routes in SYSTEM.md but not in TabShell.tsx: ${missingInFs.join(', ')}`)
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────
// 3. Tables (migrations vs SYSTEM.md tables list)
// ─────────────────────────────────────────────────────────────────────────
{
  const migrationsDir = join(repoRoot, 'supabase/migrations')
  const systemPath = join(repoRoot, 'docs/architecture/SYSTEM.md')

  const fsTables = new Set()
  if (existsSync(migrationsDir)) {
    const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      const sql = readFileSync(join(migrationsDir, f), 'utf8')
      for (const m of sql.matchAll(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?([a-z_]+)\s*\(/gi)) {
        fsTables.add(m[1])
      }
      // Drops are uncommon (the app is pre-launch) but a later migration may
      // remove a table created in an earlier one — honour that so the
      // SYSTEM.md table list reflects the current schema, not history.
      for (const m of sql.matchAll(/DROP TABLE\s+(?:IF EXISTS\s+)?([a-z_]+)/gi)) {
        fsTables.delete(m[1])
      }
    }
  }

  if (!existsSync(systemPath)) {
    fail(`SYSTEM.md missing — cannot check table list`)
  } else if (fsTables.size === 0) {
    fail(`No CREATE TABLE statements found in supabase/migrations/`)
  } else {
    const systemDoc = readFileSync(systemPath, 'utf8')
    // Match table names in code cells inside the table-listing table.
    const docTables = new Set(
      [...systemDoc.matchAll(/\|\s*`([a-z_]+)`\s*\|\s*[A-Z]/g)].map((m) => m[1]),
    )
    // Filter to tables that exist in DB (avoid false positives from other code-cell tables)
    const docTablesInDb = new Set([...docTables].filter((t) => fsTables.has(t)))

    const missingInDocs = setDiff(fsTables, docTablesInDb)
    if (missingInDocs.length === 0) {
      ok(`Database tables documented in SYSTEM.md (${fsTables.size})`)
    } else {
      fail(`Tables in migrations but not in SYSTEM.md tables list: ${missingInDocs.join(', ')}`)
      info(`Found in migrations: ${[...fsTables].sort().join(', ')}`)
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────
// 4. Migration filename sequence
// ─────────────────────────────────────────────────────────────────────────
{
  const migrationsDir = join(repoRoot, 'supabase/migrations')
  if (existsSync(migrationsDir)) {
    const files = readdirSync(migrationsDir)
      .filter((f) => /^\d{3}_.*\.sql$/.test(f))
      .sort()
    const numbers = files.map((f) => parseInt(f.slice(0, 3), 10))
    let sequenced = true
    for (let i = 0; i < numbers.length; i++) {
      if (numbers[i] !== i + 1) {
        fail(`Migration sequence gap: expected 00${i + 1}_ but found ${files[i]}`)
        sequenced = false
        break
      }
    }
    if (sequenced) ok(`Migration filenames are sequential (${files.length})`)
  }
}

// ─────────────────────────────────────────────────────────────────────────
console.log('')
if (failures > 0) {
  console.error(`${failures} doc drift issue(s). Update the docs and re-run.`)
  process.exit(1)
}
console.log('Docs current.')
