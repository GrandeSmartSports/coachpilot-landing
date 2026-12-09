// Shared test helpers: a fresh in-memory database built from fs/db through the runner, and a tiny reporter.
// Every test file prints PASS, FAIL and PENDING lines and ends with "N passed, M failed, K pending".
import { memoryDb, pgliteDriver, up } from '../lib/runner.mjs';

// The API role is a setting (FS_API_ROLE). In memory any plain name works; the live name is never in the repo.
export const API_ROLE = process.env.FS_API_ROLE || 'fs_api_caller';

export async function freshDb({ layout = process.env.FS_LAYOUT || 'hosted', dir } = {}) {
  const pg = await memoryDb({ layout, apiRole: API_ROLE });
  await up(pgliteDriver(pg), { apiRole: API_ROLE, ...(dir ? { dir } : {}) });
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
