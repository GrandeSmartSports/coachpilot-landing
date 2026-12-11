// The proof on a real Postgres 17 (preseason plan P1 task 23): a throwaway server from Homebrew's postgresql@17 in a
// temp folder (unix socket only, nothing listens on the network), each test database laid out as the hosted project
// (extensions in their own schema, server time zone UTC) or as the design ran them. Runs the 137 design checks, the sign-in, board, divisions,
// import and router tests on it, then stops the server and deletes the folder. Not part of npm test (it needs the server):
//   npm --prefix fs run test:pg17
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const BIN = process.env.FS_PG17_BIN || '/opt/homebrew/opt/postgresql@17/bin';
if (!existsSync(join(BIN, 'pg_ctl'))) {
  console.log(`PENDING real Postgres 17 (no pg_ctl at ${BIN}; brew install postgresql@17)\n\n0 passed, 0 failed, 1 pending`);
  process.exit(0);
}
const dir = mkdtempSync(join(tmpdir(), 'fs-pg17-'));
const data = join(dir, 'data');
const port = String(55000 + Math.floor(Math.random() * 5000));
const run = (cmd, args) => {
  const r = spawnSync(join(BIN, cmd), args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
};
let pass = 0, fail = 0, pending = 0;
try {
  run('initdb', ['-D', data, '-U', 'fsadmin', '--auth=trust', '-E', 'UTF8', '--locale=C', '-c', 'listen_addresses=', '-c', `unix_socket_directories=${dir}`,
    '-c', 'timezone=UTC']);                                                 // as the hosted project

  run('pg_ctl', ['-D', data, '-l', join(dir, 'log.txt'), '-o', `-p ${port}`, '-w', 'start']);
  const version = spawnSync(join(BIN, 'psql'), ['-h', dir, '-p', port, '-U', 'fsadmin', '-d', 'postgres', '-Atc', 'show server_version'], { encoding: 'utf8' }).stdout.trim();
  console.log(`# real Postgres ${version} (throwaway, unix socket only, in ${dir})`);
  const env = { ...process.env, FS_PG17_HOST: dir, FS_PG17_PORT: port, FS_PG17_USER: 'fsadmin' };
  const files = [['design-checks.test.mjs'], ['sign-in.test.mjs', 'hosted'], ['sign-in.test.mjs', 'plain'], ['board.test.mjs', 'hosted'],
    ['board.test.mjs', 'plain'], ['board-pass.test.mjs', 'hosted'], ['divisions.test.mjs', 'hosted'], ['import.test.mjs', 'hosted'], ['router.test.mjs', 'hosted']];
  for (const [file, layout] of files) {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [join(here, file)], { encoding: 'utf8', env: { ...env, ...(layout ? { FS_LAYOUT: layout } : {}) }, maxBuffer: 1 << 24 });
    const m = /(\d+) passed, (\d+) failed, (\d+) pending\s*$/.exec(r.stdout || '');
    const label = `${file}${layout ? ` (${layout})` : ''} on Postgres ${version}`;
    if (!m) { fail++; console.log(`BROKEN ${label}\n${(r.stdout || '').slice(-1500)}\n${(r.stderr || '').slice(-1500)}`); continue; }
    pass += +m[1]; fail += +m[2]; pending += +m[3];
    console.log(`${+m[2] ? 'FAIL' : 'ok  '} ${label.padEnd(52)} ${m[1]} passed, ${m[2]} failed, ${m[3]} pending  ${Date.now() - t0} ms`);
    for (const l of (r.stdout.match(/^FAIL .*$/gm) || []).slice(0, 10)) console.log(l.slice(0, 400));
  }
} finally {
  spawnSync(join(BIN, 'pg_ctl'), ['-D', data, '-m', 'fast', '-w', 'stop'], { encoding: 'utf8' });
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed, ${pending} pending`);
process.exit(fail ? 1 : 0);
