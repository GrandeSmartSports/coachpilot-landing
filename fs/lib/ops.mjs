// Small setup tools shared by scripts/fs-grant.mjs and scripts/fs-backup.mjs (preseason plan P1 tasks 6 and 8).
// Each works on any driver from runner.mjs: the in-memory database (tests, rehearsal) or live (by hand, with the
// owner's dated OK). Nothing here prints a secret; a one-time code is printed once, on purpose, by fs-grant.
import { randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync, realpathSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { FS_DIR } from './runner.mjs';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// Roles a script may give. P1: scheduler. P2 adds the crew and board viewers (same tool, no new code).
export const GRANTS = { scheduler: 'scheduler', crew: 'fields_crew', viewer: 'viewer' };

// The owner's dated OK: "<who> YYYY-MM-DD", dated today or in the 7 days before. Returns the date or null.
export function okDate(ok, today = new Date()) {
  const m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(ok || '');
  if (!m || !/[A-Za-z]/.test(ok.replace(m[0], ''))) return null;
  const d = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const days = (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - d) / 86400000;
  return days >= 0 && days <= 7 ? m[0] : null;
}

function cleanEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!EMAIL.test(e)) throw new Error(`not an email address: ${email}`);
  return e;
}

// Give one person a role. Reuses the person on file with that email (the import adds the Scheduler mailbox as
// "Scheduler" with no role), or adds them. Logged as setup. Running it twice changes nothing the second time.
export async function grantRole(db, { email, role, name, ok = null }) {
  const want = GRANTS[role];
  if (!want) throw new Error(`unknown role ${role}: use ${Object.keys(GRANTS).join(', ')}`);
  const e = cleanEmail(email);
  let out;
  await db.begin(async (tx) => {
    let person = (await tx.rows('select id, name, active from fs.people where lower(email::text) = $1', [e]))[0];
    let added = false;
    if (!person) {
      const nm = String(name || '').trim() || e.split('@')[0];
      person = (await tx.rows('insert into fs.people (name, email) values ($1, $2) returning id, name, active', [nm, e]))[0];
      added = true;
    } else if (!person.active) {
      throw new Error(`${e} is on file but not active; make it active in the tool first`);
    }
    const had = (await tx.rows('select 1 from fs.roles where person_id = $1 and role = $2', [person.id, want])).length > 0;
    if (!had) {
      await tx.rows('insert into fs.roles (person_id, role) values ($1, $2)', [person.id, want]);
      await tx.rows(`insert into fs.log (person_id, via, action, subject, detail) values ($1, 'setup', 'role_granted', $2, $3)`,
        [person.id, want, JSON.stringify({ email: e, person_added: added, ok })]);
    }
    out = { person: person.id, name: person.name, email: e, role: want, added, already: had };
  });
  return out;
}

// A one-time code for when league mail is down: stored as a hash like any other code (15 minutes), logged.
// Returns the six digits so the caller can print them once. Refuses an email that is not on file.
export async function setupCode(db, { email, ok = null, code = String(randomInt(0, 1_000_000)).padStart(6, '0') }) {
  const e = cleanEmail(email);
  let stored = false;
  await db.begin(async (tx) => {
    stored = (await tx.rows(`select fs.store_code($1, $2, 'setup') as ok`, [e, code]))[0].ok;
    if (stored) {
      const p = (await tx.rows('select id from fs.people where lower(email::text) = $1 or lower(adult_email::text) = $1 limit 1', [e]))[0];
      await tx.rows(`insert into fs.log (person_id, via, action, subject, detail) values ($1, 'setup', 'code_made', $2, $3)`,
        [p?.id ?? null, e, JSON.stringify({ ok })]);
    }
  });
  if (!stored) throw new Error(`${e} is not on file (or not active): no code made`);
  return code;
}

// ---------- backup ----------

// Tables left out on purpose: session and sign-in code hashes. A restored board signs everyone in again.
export const BACKUP_SKIP = ['sessions', 'login_codes', 'sign_in_asks', 'requests'];
export const BACKUP_DIR = join(homedir(), 'Workspace', 'ops', 'bls-field-command', 'backups');
const NAME = /^[a-z_][a-z0-9_]{0,62}$/;

// Every fs table as JSON with its row count, read in one read-only transaction (one snapshot).
export async function readBackup(db) {
  let out;
  await db.begin(async (tx) => {
    await tx.exec('set transaction read only');
    const tables = (await tx.rows(`select tablename as t from pg_tables where schemaname = 'fs' order by tablename`))
      .map((r) => r.t).filter((t) => NAME.test(t) && !BACKUP_SKIP.includes(t));
    // one statement, one snapshot; jsonb_build_object takes at most 100 arguments, so 40 tables per call, joined
    const pairs = tables.map((t) => `'${t}', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from fs.${t} x)`);
    const parts = [];
    for (let i = 0; i < pairs.length; i += 40) parts.push(`jsonb_build_object(${pairs.slice(i, i + 40).join(', ')})`);
    const sql = `select ${parts.join(' || ')} as b`;
    const body = tables.length ? (await tx.rows(sql))[0].b : {};
    const files = (await tx.rows('select file from fs.schema_log order by file')).map((r) => r.file);
    out = { tables: body, counts: Object.fromEntries(tables.map((t) => [t, body[t].length])), files, skipped: BACKUP_SKIP };
  });
  return out;
}

// Writes the backup outside the repo only (the repo is public). Returns the path.
export function writeBackup(backup, { dir = BACKUP_DIR, target = 'live', when = new Date() } = {}) {
  const repo = realpathSync(resolve(FS_DIR, '..'));
  mkdirSync(dir, { recursive: true });
  const real = realpathSync(dir);
  if (real === repo || real.startsWith(repo + '/')) throw new Error('refused: backups never go inside the repo');
  const stamp = when.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  let path = join(real, `fs-backup-${target}-${stamp}.json`);
  for (let i = 2; existsSync(path); i++) path = join(real, `fs-backup-${target}-${stamp}-${i}.json`);
  writeFileSync(path, JSON.stringify({ made: when.toISOString(), target, ...backup }, null, 1), { mode: 0o600 });
  return path;
}
