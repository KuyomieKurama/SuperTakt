// Generates src/sqlite-result-codes.json (name -> numeric result code) from the sqlite3.h shipped in the candidate.
// Why: better-sqlite3 exposes `code: 'SQLITE_CONSTRAINT_UNIQUE'`, node:sqlite exposes numeric `errcode`; packages/storage reads the latter.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const header = readFileSync(join(process.env.BSMC_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'better-sqlite3-multiple-ciphers'), 'deps/sqlite3/sqlite3.h'), 'utf8');
const raw = new Map();
for (const m of header.matchAll(/^#define\s+(SQLITE_[A-Z0-9_]+)\s+(\(?[^\n/]+?\)?)\s*(?:\/\*.*)?$/gm)) raw.set(m[1], m[2].trim());
const out = {};
const evalDef = (name, depth = 0) => {
  if (depth > 5) return null;
  const expr = raw.get(name);
  if (expr === undefined) return null;
  const sub = expr.replace(/SQLITE_[A-Z0-9_]+/g, (n) => { const v = evalDef(n, depth + 1); return v === null ? 'NaN' : String(v); });
  if (!/^[\d\s()|<>+x.A-Fa-fNaN]+$/.test(sub)) return null;
  try { const v = Function(`"use strict"; return (${sub});`)(); return Number.isInteger(v) ? v : null; } catch { return null; }
};
const wanted = /^SQLITE_(OK|ERROR|INTERNAL|PERM|ABORT|BUSY|LOCKED|NOMEM|READONLY|INTERRUPT|IOERR|CORRUPT|NOTFOUND|FULL|CANTOPEN|PROTOCOL|EMPTY|SCHEMA|TOOBIG|CONSTRAINT|MISMATCH|MISUSE|NOLFS|AUTH|FORMAT|RANGE|NOTADB|NOTICE|WARNING)(_[A-Z0-9_]+)?$/;
for (const name of raw.keys()) if (wanted.test(name)) { const v = evalDef(name); if (v !== null) out[name] = v; }
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(new URL('../src/sqlite/sqlite-result-codes.json', import.meta.url), JSON.stringify(sorted, null, 1) + '\n');
console.log(Object.keys(sorted).length, 'codes;', 'CONSTRAINT_UNIQUE =', sorted.SQLITE_CONSTRAINT_UNIQUE, 'BUSY_SNAPSHOT =', sorted.SQLITE_BUSY_SNAPSHOT, 'NOTADB =', sorted.SQLITE_NOTADB);
