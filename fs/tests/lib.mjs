// Shared test helpers: a fresh in-memory database built from fs/db through the runner, and a tiny reporter.
// Every test file prints PASS, FAIL and PENDING lines and ends with "N passed, M failed, K pending".
import { memoryDb, pgliteDriver, postgresDriver, up, PG_TYPES } from '../lib/runner.mjs';

// The API role is a setting (FS_API_ROLE). In memory any plain name works; the live name is never in the repo.
export const API_ROLE = process.env.FS_API_ROLE || 'fs_api_caller';

// On a real Postgres 17 (fs/tests/pg17.mjs sets FS_PG17_HOST and FS_PG17_PORT to a throwaway server): each fresh
// database is a new database on that server, laid out as the hosted project, behind the same small interface.
async function pg17Db({ layout }) {
  const { default: postgres } = await import('postgres');
  const conn = (database) => postgres({ host: process.env.FS_PG17_HOST, port: +process.env.FS_PG17_PORT, user: process.env.FS_PG17_USER || 'fsadmin',
    database, max: 1, idle_timeout: 1, onnotice: () => {},      // idle 1 s: the test process can end
    types: { ...PG_TYPES, int8: { to: 20, from: [20], parse: (x) => Number(x), serialize: (x) => String(x) } } });
  const admin = conn('postgres');
  const name = `fs_t_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await admin.unsafe(`create database ${name}`);
  await admin.unsafe(`do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = '${API_ROLE}') then create role ${API_ROLE}; end if;
    end $$`);
  await admin.end();
  if (layout === 'hosted') {
    const setup = conn(name);
    await setup.unsafe(`create schema extensions; create extension btree_gist schema extensions; create extension citext schema extensions;
      alter database ${name} set search_path = "$user", public, extensions`);
    await setup.end();
  } else if (layout !== 'plain') throw new Error(`unknown layout ${layout}`);
  const sql = conn(name);
  const wrap = (c) => ({
    exec: (s) => c.unsafe(s),
    query: async (s, p = []) => ({ rows: [...(await c.unsafe(s, p))] }),
  });
  return { ...wrap(sql), transaction: (fn) => sql.begin((tx) => fn(wrap(tx))), close: () => sql.end(), driver: postgresDriver(sql) };
}

export async function freshDb({ layout = process.env.FS_LAYOUT || 'hosted', dir } = {}) {
  let pg;
  if (process.env.FS_PG17_HOST) {
    pg = await pg17Db({ layout });
    await up(pg.driver, { apiRole: API_ROLE, ...(dir ? { dir } : {}) });
  } else {
    pg = await memoryDb({ layout, apiRole: API_ROLE });
    await up(pgliteDriver(pg), { apiRole: API_ROLE, ...(dir ? { dir } : {}) });
  }
  const q = async (s, p = []) => (await pg.query(s, p)).rows;
  const one = async (s, p = []) => (await q(s, p))[0];
  const val = async (s, p = []) => {
    const r = await one(s, p);
    return r ? Object.values(r)[0] : undefined;
  };
  const err = async (s, p = []) => {
    try {
      await pg.query(s, p);
      return null;
    } catch (e) {
      return e.message;
    }
  };
  return { pg, q, one, val, err };
}

export function reporter(title) {
  let pass = 0, fail = 0, pending = 0;
  const lines = [];
  return {
    ok(name, cond, extra = '') {
      if (cond) { pass++; lines.push('PASS ' + name); } else { fail++; lines.push('FAIL ' + name + ' ' + extra); }
    },
    pending(name, why) { pending++; lines.push(`PENDING ${name} (${why})`); },
    done() {
      console.log(`# ${title}`);
      console.log(lines.join('\n'));
      console.log(`\n${pass} passed, ${fail} failed, ${pending} pending`);
      if (fail) process.exitCode = 1;
      return { pass, fail, pending };
    },
  };
}

export const U = () => crypto.randomUUID();
