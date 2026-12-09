// The fs database runner: applies fs/db/NNN_*.sql in number order, one transaction per file,
// records each file's checksum in fs.schema_log, refuses a changed or missing file, and re-applies
// the rights step (fs/db/rights.sql) after every file, inside the same transaction.
//
// Used by scripts/fs-db.mjs (the command line) and by fs/tests (the in-memory database).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DB_DIR = join(FS_DIR, 'db');
const FILE_RE = /^(\d{3})_[a-z0-9_]+\.sql$/;
const ROLE_RE = /^[a-z_][a-z0-9_]{0,62}$/;

// Made before the first file so the runner can record what it applies. Not a numbered file on purpose:
// it has to exist before anything is recorded in it.
export const BOOTSTRAP = `
create schema if not exists fs;
create table if not exists fs.schema_log (
  file text primary key,                                       -- '014_sign_in.sql'
  sha256 text not null,                                        -- of the file's bytes when applied; a changed file is refused
  applied_at timestamptz not null default now(),
  applied_by text not null default current_user
);`;

export function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

// Every numbered file in a folder, in number order. Two files with one number are refused.
export function listFiles(dir = DB_DIR) {
  const out = [];
  const seen = new Map();
  for (const name of readdirSync(dir).sort()) {
    const m = FILE_RE.exec(name);
    if (!m) continue;
    if (seen.has(m[1])) throw new Error(`two files share number ${m[1]}: ${seen.get(m[1])} and ${name}`);
    seen.set(m[1], name);
    const sql = readFileSync(join(dir, name), 'utf8');
    out.push({ name, num: Number(m[1]), sql, sha: sha256(sql) });
  }
  return out.sort((a, b) => a.num - b.num);
}

// The rights step with the API role filled in. The role name is a setting, never written in the repo.
export function rightsSql(apiRole, dir = DB_DIR) {
  if (!apiRole || !ROLE_RE.test(apiRole)) {
    throw new Error('FS_API_ROLE is not set to a plain role name (see fs/db/README.md, Settings)');
  }
  const path = join(dir, 'rights.sql');
  if (!existsSync(path)) throw new Error(`no rights step at ${path}`);
  const t = readFileSync(path, 'utf8');
  if (!t.includes('{{api_role}}')) throw new Error('rights.sql has no {{api_role}} placeholder');
  return t.replaceAll('{{api_role}}', apiRole);
}

// Drivers: the same three calls over PGlite (tests, in memory) and postgres.js (live, by hand only).
export function pgliteDriver(pg) {
  const wrap = (c) => ({
    exec: (s) => c.exec(s),
    rows: async (s, p = []) => (await c.query(s, p)).rows,
  });
  return { ...wrap(pg), begin: (fn) => pg.transaction((tx) => fn(wrap(tx))) };
}

export function postgresDriver(sql) {
  const wrap = (c) => ({
    exec: (s) => c.unsafe(s),
    rows: (s, p = []) => c.unsafe(s, p),
  });
  return { ...wrap(sql), begin: (fn) => sql.begin((tx) => fn(wrap(tx))) };
}

// What is applied, what is missing, what changed, what is gone. Read only, apart from the bootstrap.
export async function plan(driver, { dir = DB_DIR } = {}) {
  await driver.exec(BOOTSTRAP);
  const files = listFiles(dir);
  const applied = new Map((await driver.rows('select file, sha256 from fs.schema_log')).map((r) => [r.file, r.sha256]));
  const byName = new Map(files.map((f) => [f.name, f]));
  const out = { applied: [], missing: [], changed: [], gone: [], outOfOrder: [] };
  const highest = Math.max(-1, ...files.filter((f) => applied.has(f.name)).map((f) => f.num));
  for (const f of files) {
    if (!applied.has(f.name)) {
      out.missing.push(f.name);
      if (f.num < highest) out.outOfOrder.push(f.name);
    } else if (applied.get(f.name) !== f.sha) out.changed.push(f.name);
    else out.applied.push(f.name);
  }
  for (const name of applied.keys()) if (!byName.has(name)) out.gone.push(name);
  return out;
}

// Apply every missing file. Refuses to start if an applied file changed or is gone: write a new numbered file instead.
export async function up(driver, { dir = DB_DIR, apiRole, log = () => {} } = {}) {
  const rights = rightsSql(apiRole, dir);
  const p = await plan(driver, { dir });
  if (p.changed.length) throw new Error(`refused: changed since applied: ${p.changed.join(', ')}. Write a new numbered file instead.`);
  if (p.gone.length) throw new Error(`refused: applied but no longer in ${dir}: ${p.gone.join(', ')}`);
  const files = listFiles(dir).filter((f) => p.missing.includes(f.name));
  for (const name of p.outOfOrder) log(`note: ${name} is numbered below a file already applied; applying it now`);
  for (const f of files) {
    await driver.begin(async (tx) => {
      try {
        await tx.exec(f.sql);
      } catch (e) {
        throw new Error(`${f.name}: ${e.message}`);
      }
      await tx.exec(rights);                                   // the design's "Rights, last", after every file
      await tx.rows('insert into fs.schema_log (file, sha256) values ($1, $2)', [f.name, f.sha]);
    });
    log(`applied ${f.name}`);
  }
  if (!files.length) await driver.exec(rights);                // nothing new: the rights still hold
  return { applied: files.map((f) => f.name) };
}

// How postgres.js sends values, made to match the in-memory engine the tests prove: a string given for a json or
// jsonb value is already JSON text and goes as is (postgres.js would JSON.stringify it again and store a JSON
// string), and a string given for a date or time goes as written (postgres.js would read it as this Mac's local
// time and send it in UTC). Found by the Postgres 17 run (fs/tests/pg17.mjs). Parsing is postgres.js's own.
export const PG_TYPES = {
  json: { to: 114, from: [114, 3802], serialize: (x) => (typeof x === 'string' ? x : JSON.stringify(x)), parse: (x) => JSON.parse(x) },
  date: { to: 1184, from: [1082, 1114, 1184], serialize: (x) => (x instanceof Date ? x.toISOString() : String(x)), parse: (x) => new Date(x) },
};

// The live connection, by hand only (scripts/fs-db.mjs --target live). The driver lives in fs/node_modules.
export async function liveConnect(url) {
  const { default: postgres } = await import('postgres');
  return postgres(url, { max: 1, onnotice: () => {}, types: PG_TYPES });
}

// A fresh in-memory database with the extensions and roles the hosted project has.
// layout 'hosted': extensions in their own schema, as on the hosted project, so a function that pins
// search_path = fs, pg_temp and leans on an extension's operator fails here first.
// layout 'plain': extensions in public, as the design's own checks ran them.
export async function memoryDb({ layout = 'hosted', apiRole } = {}) {
  const { PGlite } = await import('@electric-sql/pglite');
  const { btree_gist } = await import('@electric-sql/pglite/contrib/btree_gist');
  const { citext } = await import('@electric-sql/pglite/contrib/citext');
  const pg = new PGlite({ extensions: { btree_gist, citext } });
  if (!ROLE_RE.test(apiRole || '')) throw new Error('memoryDb needs a plain apiRole');
  await pg.exec(`create role anon; create role authenticated; create role ${apiRole};`);
  if (layout === 'hosted') {
    await pg.exec(`create schema extensions;
      create extension btree_gist schema extensions;
      create extension citext schema extensions;
      set search_path = "$user", public, extensions;`);
  } else if (layout !== 'plain') throw new Error(`unknown layout ${layout}`);
  return pg;
}
