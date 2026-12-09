#!/usr/bin/env node
// Fields database files: build, check and apply fs/db.
//
//   node scripts/fs-db.mjs up            build every file into a fresh in-memory database (default target)
//   node scripts/fs-db.mjs plan          list applied, missing and changed files
//   node scripts/fs-db.mjs up --target live --ok "Daniel 2026-12-11"
//
// --target pglite (default): in memory, nothing leaves this machine. --layout hosted (default) or plain.
// --target live: the hosted project. Refuses unless all of these hold:
//   --ok "<who> YYYY-MM-DD"  the owner's dated OK, dated today or in the 7 days before;
//   FS_DB_URL                 the database connection string (a secret: never printed);
//   FS_API_ROLE               the role the fs-api function's key maps to (fs/db/README.md, Settings).
// A changed file is always refused: write a new numbered file instead.
import { DB_DIR, up, plan, pgliteDriver, postgresDriver, memoryDb, listFiles, liveConnect } from '../fs/lib/runner.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const target = opt('target', 'pglite');
const say = (s) => console.log(s);

function okDate(ok, today = new Date()) {
  const m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(ok || '');
  if (!m || !/[A-Za-z]/.test(ok.replace(m[0], ''))) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = (t - d.getTime()) / 86400000;
  return days >= 0 && days <= 7 ? m[0] : null;
}

async function main() {
  if (!['up', 'plan', 'status'].includes(cmd)) {
    say('usage: node scripts/fs-db.mjs up|plan [--target pglite|live] [--layout hosted|plain] [--ok "<who> YYYY-MM-DD"]');
    process.exit(2);
  }
  if (target === 'pglite') {
    const apiRole = process.env.FS_API_ROLE || 'fs_api_caller';   // any plain name works in memory
    const pg = await memoryDb({ layout: opt('layout', 'hosted'), apiRole });
    const driver = pgliteDriver(pg);
    if (cmd === 'up') {
      const t0 = Date.now();
      const r = await up(driver, { apiRole, log: say });
      const n = (await pg.query(`select
          (select count(*) from pg_tables where schemaname = 'fs') as tables,
          (select count(*) from pg_proc where pronamespace = 'fs_api'::regnamespace) as api,
          (select count(*) from pg_proc where pronamespace = 'fs'::regnamespace) as internal`)).rows[0];
      say(`in memory: ${r.applied.length} files, ${n.tables} tables, ${n.api} fs_api functions, ${n.internal} fs functions, ${Date.now() - t0} ms`);
    } else {
      const p = await plan(driver);
      say(JSON.stringify(p, null, 2));
    }
    await pg.close();
    return;
  }
  if (target === 'live') {
    const ok = okDate(opt('ok'));
    if (!ok) {
      say('refused: --target live needs the owner\'s dated OK, for example --ok "Daniel 2026-12-11" (today or the 7 days before)');
      process.exit(3);
    }
    const url = process.env.FS_DB_URL;
    const apiRole = process.env.FS_API_ROLE;
    if (!url || !apiRole) {
      say('refused: set FS_DB_URL and FS_API_ROLE first (fs/db/README.md, Settings); neither is ever printed');
      process.exit(3);
    }
    const sql = await liveConnect(url);
    try {
      const driver = postgresDriver(sql);
      if (cmd === 'up') {
        say(`live, under the OK dated ${ok}: ${listFiles(DB_DIR).length} files in fs/db`);
        const r = await up(driver, { apiRole, log: say });
        say(`applied ${r.applied.length} files`);
      } else {
        say(JSON.stringify(await plan(driver), null, 2));
      }
    } finally {
      await sql.end();
    }
    return;
  }
  say(`unknown target ${target}`);
  process.exit(2);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
