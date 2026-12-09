#!/usr/bin/env node
// Fields backup by hand: every fs table as JSON with its row count, read in one read-only transaction, written to
// ~/Workspace/ops/bls-field-command/backups/ (never this repo: it is public). Preseason plan P1 task 8; go live
// step 9. Run it after every live write session until the nightly restored backup lands (P3).
//
//   node scripts/fs-backup.mjs --target live           FS_DB_URL set (never printed); reads only
//   node scripts/fs-backup.mjs                          a rehearsal on a fresh in-memory database
//   --out <folder>                                      another folder outside the repo
//
// Left out on purpose: session and sign-in code hashes, sign-in asks and request numbers (nobody needs them back;
// a restored board signs everyone in again). File mode 600.
import { memoryDb, pgliteDriver, postgresDriver, up, liveConnect } from '../fs/lib/runner.mjs';
import { readBackup, writeBackup, BACKUP_DIR } from '../fs/lib/ops.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const target = opt('target', 'pglite');
const dir = opt('out', BACKUP_DIR);
const say = (s) => console.log(s);

function report(b, path) {
  const total = Object.values(b.counts).reduce((a, n) => a + n, 0);
  say(`Backup: ${Object.keys(b.counts).length} tables, ${total} rows, ${b.files.length} database files applied.`);
  for (const [t, n] of Object.entries(b.counts)) if (n) say(`  ${t.padEnd(24)} ${n}`);
  say(`Saved to ${path}`);
}

async function main() {
  if (target === 'pglite') {
    const apiRole = process.env.FS_API_ROLE || 'fs_api_caller';
    const pg = await memoryDb({ layout: 'hosted', apiRole });
    const driver = pgliteDriver(pg);
    await up(driver, { apiRole });
    const b = await readBackup(driver);
    report(b, writeBackup(b, { dir, target: 'rehearsal' }));
    await pg.close();
    return;
  }
  if (target === 'live') {
    const url = process.env.FS_DB_URL;
    if (!url) { say('refused: set FS_DB_URL first (docs/fs/runbook.md); it is never printed'); process.exit(3); }
    const sql = await liveConnect(url);
    try {
      const b = await readBackup(postgresDriver(sql));
      report(b, writeBackup(b, { dir, target: 'live' }));
    } finally {
      await sql.end();
    }
    return;
  }
  say(`unknown target ${target}`);
  process.exit(2);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
