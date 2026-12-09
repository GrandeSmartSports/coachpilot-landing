// scripts/fs-db.mjs and fs/lib/runner.mjs: order, the record of what was applied, a changed file refused, the rights
// step after every file, one transaction per file, and the live target refused without the owner's dated OK.
import { mkdtempSync, cpSync, writeFileSync, appendFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DB_DIR, listFiles, rightsSql, memoryDb, pgliteDriver, up, plan, sha256 } from '../lib/runner.mjs';
import { reporter, API_ROLE } from './lib.mjs';

const rep = reporter('runner');
const ok = rep.ok;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const throws = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };

// ---------- the files ----------
const files = listFiles();
ok('numbered files in number order, rights.sql and README.md not among them', files.length >= 25
   && files.every((f, i) => i === 0 || f.num > files[i - 1].num) && !files.some((f) => /rights|README/.test(f.name)));
ok('the design files keep the design block numbers: 001 to 013 without 010, then 101 to 109',
   JSON.stringify(files.filter((f) => f.num < 200 && f.num !== 14).map((f) => f.num)) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 101, 102, 103, 104, 105, 106, 107, 108, 109]));
const rightsText = readFileSync(join(DB_DIR, 'rights.sql'), 'utf8');
ok('the rights step names no role: the API role is a setting', !/service.role/i.test(rightsText) && rightsText.includes('{{api_role}}'));
ok('a role setting that is not a plain name is refused', (await throws(() => rightsSql('x; drop schema fs'))) !== null && (await throws(() => rightsSql(''))) !== null);

// ---------- from zero ----------
const pg = await memoryDb({ apiRole: API_ROLE });
const drv = pgliteDriver(pg);
const first = await up(drv, { apiRole: API_ROLE });
const log = (await pg.query('select file, sha256 from fs.schema_log order by file')).rows;
ok('up applies every file and records each with its checksum', first.applied.length === files.length
   && log.length === files.length && log.every((r) => r.sha256 === files.find((f) => f.name === r.file).sha));
ok('a second up applies nothing', (await up(drv, { apiRole: API_ROLE })).applied.length === 0);
const p0 = await plan(drv);
ok('plan: all applied, nothing missing or changed', p0.applied.length === files.length && !p0.missing.length && !p0.changed.length && !p0.gone.length);

// ---------- a copy of the folder to change ----------
const dir = mkdtempSync(join(tmpdir(), 'fs-db-test-'));
cpSync(DB_DIR, dir, { recursive: true });
const pg2 = await memoryDb({ apiRole: API_ROLE });
const d2 = pgliteDriver(pg2);
await up(d2, { dir, apiRole: API_ROLE });

writeFileSync(join(dir, '990_try.sql'), `create table fs.try_table (id int primary key);
create function fs_api.try_call(p_token text) returns int language sql security definer set search_path = fs, pg_temp as $$ select 1 $$;`);
const added = await up(d2, { dir, apiRole: API_ROLE });
const r = (await pg2.query(`select has_table_privilege('${API_ROLE}','fs.try_table','select') a,
  has_function_privilege('${API_ROLE}','fs_api.try_call(text)','execute') b, has_function_privilege('anon','fs_api.try_call(text)','execute') c`)).rows[0];
ok('a new file is applied, and the rights step runs after it: no table rights, the API role runs the new call, the public key does not',
   JSON.stringify(added.applied) === '["990_try.sql"]' && !r.a && r.b && !r.c, JSON.stringify(r));

writeFileSync(join(dir, '991_broken.sql'), `create table fs.half_made (id int);\nselect no_such_function();`);
const broke = await throws(() => up(d2, { dir, apiRole: API_ROLE }));
const half = (await pg2.query(`select to_regclass('fs.half_made') t, (select count(*) from fs.schema_log where file = '991_broken.sql') n`)).rows[0];
ok('a file that fails rolls back whole, is not recorded, and the error names it', broke?.startsWith('991_broken.sql') && half.t === null && Number(half.n) === 0, broke);
rmSync(join(dir, '991_broken.sql'));

appendFileSync(join(dir, '203_board_api.sql'), '\n-- a late edit\n');
const p1 = await plan(d2, { dir });
ok('plan names a changed file', JSON.stringify(p1.changed) === '["203_board_api.sql"]');
const refused = await throws(() => up(d2, { dir, apiRole: API_ROLE }));
ok('up refuses a changed file and applies nothing', refused?.includes('changed since applied: 203_board_api.sql'), refused);
cpSync(join(DB_DIR, '203_board_api.sql'), join(dir, '203_board_api.sql'));

const tryText = readFileSync(join(dir, '990_try.sql'), 'utf8');
rmSync(join(dir, '990_try.sql'));
const gone = await throws(() => up(d2, { dir, apiRole: API_ROLE }));
ok('up refuses when an applied file is gone', gone?.includes('no longer in') && gone.includes('990_try.sql'), gone);
writeFileSync(join(dir, '990_try.sql'), tryText);

writeFileSync(join(dir, '150_lane_a_later.sql'), `create table fs.lane_a_later (id int);`);
const notes = [];
const late = await up(d2, { dir, apiRole: API_ROLE, log: (s) => notes.push(s) });
ok('a lane A file numbered below a lane B file already applied is applied, with a note', JSON.stringify(late.applied) === '["150_lane_a_later.sql"]'
   && notes.some((n) => n.startsWith('note: 150_lane_a_later.sql')), JSON.stringify(notes));
writeFileSync(join(dir, '150_twin.sql'), 'select 1;');
ok('two files with one number are refused', (await throws(() => listFiles(dir)))?.includes('two files share number 150'));
rmSync(dir, { recursive: true, force: true });
await pg.close(); await pg2.close();

// ---------- the command line ----------
const cli = (args, env = {}) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'fs-db.mjs'), ...args],
  { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });
const built = cli(['up']);
ok('node scripts/fs-db.mjs up builds every file in memory', built.status === 0 && built.stdout.includes(`in memory: ${files.length} files`), built.stdout + built.stderr);
const iso = (d) => d.toISOString().slice(0, 10);
const today = new Date();
const live = [
  cli(['up', '--target', 'live']),
  cli(['up', '--target', 'live', '--ok', iso(today)]),
  cli(['up', '--target', 'live', '--ok', 'Daniel ' + iso(new Date(today.getTime() + 2 * 86400000))]),
  cli(['up', '--target', 'live', '--ok', 'Daniel ' + iso(new Date(today.getTime() - 9 * 86400000))]),
  cli(['up', '--target', 'live', '--ok', 'Daniel ' + iso(today)]),
];
ok('live: refused with no OK, an OK with no name, a future OK, an OK over 7 days old (exit 3, nothing connects)',
   live.slice(0, 4).every((x) => x.status === 3 && x.stdout.includes("owner's dated OK")), JSON.stringify(live.map((x) => x.status)));
ok('live: refused with a good OK while FS_DB_URL and FS_API_ROLE are not set', live[4].status === 3 && live[4].stdout.includes('FS_DB_URL and FS_API_ROLE'), live[4].stdout);
ok('the command line never prints the connection string', !live.some((x) => /postgres(ql)?:\/\//.test(x.stdout + x.stderr)));

rep.done();
