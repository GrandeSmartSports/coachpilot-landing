#!/usr/bin/env node
// Fields setup: who may sign in to the board, and a one-time code when league mail is down.
// Preseason plan P1 task 6; go live step 5. Same targets as scripts/fs-db.mjs.
//
//   node scripts/fs-grant.mjs scheduler <email> [--name "Scheduler"]    give the Scheduler role (P1)
//   node scripts/fs-grant.mjs crew <email> --name "<name>"              the fields crew (P2, after the owner's OK)
//   node scripts/fs-grant.mjs viewer <email> --name "<name>"            a board member, read only (P2)
//   node scripts/fs-grant.mjs code <email>                               a one-time sign-in code, printed once
//
// --target pglite (default): a fresh in-memory database built from fs/db, thrown away after (a rehearsal).
// --target live: refuses unless given --ok "<who> YYYY-MM-DD" (the owner's OK, today or in the 7 days before)
//   and FS_DB_URL (never printed). Every grant and every code is written to fs.log as setup.
// The person is matched by email: the import's "Scheduler" row (scheduler@) is reused, never doubled.
// No email is sent from here. The crew and viewer notes go only after the owner OKs their words (P2).
import { memoryDb, pgliteDriver, postgresDriver, up, liveConnect } from '../fs/lib/runner.mjs';
import { grantRole, setupCode, okDate, GRANTS } from '../fs/lib/ops.mjs';

const args = process.argv.slice(2);
const [cmd, email] = args;
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const target = opt('target', 'pglite');
const say = (s) => console.log(s);

async function run(driver, ok) {
  if (cmd === 'code') {
    const code = await setupCode(driver, { email, ok });
    say(`One-time code for ${email.trim().toLowerCase()}: ${code}`);
    say('It works for 15 minutes, once. Read it to the person; do not email it. Logged as setup.');
    return;
  }
  const r = await grantRole(driver, { email, role: cmd, name: opt('name'), ok });
  say(r.already
    ? `${r.email} (${r.name}) already has ${r.role}. Nothing changed.`
    : `${r.email} (${r.name}${r.added ? ', added' : ', on file'}) now has ${r.role}. Logged as setup.`);
}

async function main() {
  if (!['code', ...Object.keys(GRANTS)].includes(cmd) || !email || email.startsWith('--')) {
    say('usage: node scripts/fs-grant.mjs scheduler|crew|viewer|code <email> [--name "<name>"] [--target pglite|live --ok "<who> YYYY-MM-DD"]');
    process.exit(2);
  }
  if (target === 'pglite') {
    const apiRole = process.env.FS_API_ROLE || 'fs_api_caller';
    const pg = await memoryDb({ layout: 'hosted', apiRole });
    const driver = pgliteDriver(pg);
    await up(driver, { apiRole });
    say('In memory (a rehearsal on an empty database; nothing leaves this machine):');
    try {
      await run(driver, null);
    } finally {
      await pg.close();
    }
    return;
  }
  if (target === 'live') {
    const ok = okDate(opt('ok'));
    if (!ok) { say('refused: --target live needs the owner\'s dated OK, for example --ok "Daniel 2026-12-11" (today or the 7 days before)'); process.exit(3); }
    const url = process.env.FS_DB_URL;
    if (!url) { say('refused: set FS_DB_URL first (docs/fs/runbook.md); it is never printed'); process.exit(3); }
    const sql = await liveConnect(url);
    try {
      say(`Live, under the OK dated ${ok}:`);
      await run(postgresDriver(sql), opt('ok'));
    } finally {
      await sql.end();
    }
    return;
  }
  say(`unknown target ${target}`);
  process.exit(2);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
