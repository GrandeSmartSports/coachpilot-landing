// The setup tools (preseason plan P1 tasks 6 to 8): scripts/fs-grant.mjs, scripts/fs-backup.mjs and
// scripts/fs-deploy.sh, with their shared pieces in fs/lib/ops.mjs. In memory only; nothing live, nothing deployed.
// Every name and address here is made up.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freshDb, reporter } from './lib.mjs';
import { pgliteDriver, PG_TYPES } from '../lib/runner.mjs';
import { grantRole, setupCode, okDate, readBackup, writeBackup, BACKUP_SKIP } from '../lib/ops.mjs';

const rep = reporter('setup tools');
const ok = rep.ok;
const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..');
const node = (script, args, env = {}) => spawnSync(process.execPath, [join(ROOT, 'scripts', script), ...args],
  { encoding: 'utf8', env: { ...process.env, FS_DB_URL: '', ...env } });
const tmp = mkdtempSync(join(tmpdir(), 'fs-ops-'));
const today = new Date();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- the live driver sends values as the tests prove them ----------
ok('live driver: a JSON string goes as is, never stringified twice', PG_TYPES.json.serialize('{"a":1}') === '{"a":1}' && PG_TYPES.json.serialize({ a: 1 }) === '{"a":1}');
ok('live driver: a date or time string goes as written, never shifted to UTC', PG_TYPES.date.serialize('2027-04-13 12:00') === '2027-04-13 12:00'
  && PG_TYPES.date.serialize(new Date('2027-04-13T19:00:00Z')) === '2027-04-13T19:00:00.000Z');

// ---------- the dated OK ----------
const daysAgo = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return iso(d); };
ok('OK: dated today with a name', okDate(`Daniel ${iso(today)}`) === iso(today));
ok('OK: up to 7 days old', okDate(`Daniel ${daysAgo(7)}`) === daysAgo(7) && okDate(`Daniel ${daysAgo(8)}`) === null);
ok('OK: no name, no date or a future date is refused', okDate(iso(today)) === null && okDate('Daniel') === null && okDate(`Daniel ${daysAgo(-1)}`) === null);

// ---------- grant ----------
const { pg, q, val } = await freshDb();
const db = pgliteDriver(pg);
await q(`insert into fs.league values (true,'BLS Little League','BLSLL','America/Los_Angeles','blslittleleague.org','scheduler@blslittleleague.org')`);
const sched = await val(`insert into fs.people (name, email) values ('Scheduler','scheduler@example.org') returning id`);
const g1 = await grantRole(db, { email: ' Scheduler@Example.org ', role: 'scheduler', ok: 'Test 2026-12-11' });
ok('grant: the person on file is reused by email (never doubled)', g1.person === sched && !g1.added && !g1.already
  && Number(await val(`select count(*) from fs.people where lower(email::text) = 'scheduler@example.org'`)) === 1);
ok('grant: the Scheduler role is given and logged as setup with the OK', await val(`select fs.has_role($1,'scheduler')`, [sched])
  && (await q(`select via, detail from fs.log where action = 'role_granted'`)).some((r) => r.via === 'setup' && r.detail.ok === 'Test 2026-12-11'));
const g2 = await grantRole(db, { email: 'scheduler@example.org', role: 'scheduler' });
ok('grant: a second run changes nothing and logs nothing', g2.already && Number(await val(`select count(*) from fs.log where action = 'role_granted'`)) === 1);
const g3 = await grantRole(db, { email: 'crew.one@example.org', role: 'crew', name: 'Crew One' });
ok('grant: a new person is added for the crew (P2)', g3.added && g3.role === 'fields_crew' && await val(`select fs.has_role($1,'fields_crew')`, [g3.person]));
const g4 = await grantRole(db, { email: 'board.member@example.org', role: 'viewer' });
ok('grant: a viewer, named from the mailbox when no name is given', g4.added && g4.name === 'board.member' && g4.role === 'viewer');
const refused = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
ok('grant: an unknown role is refused', /unknown role/.test(await refused(() => grantRole(db, { email: 'x@example.org', role: 'coach' }))));
ok('grant: a bad email is refused', /not an email/.test(await refused(() => grantRole(db, { email: 'nope', role: 'viewer' }))));
await q(`update fs.people set active = false where id = $1`, [g4.person]);
ok('grant: a person on file but not active is refused', /not active/.test(await refused(() => grantRole(db, { email: 'board.member@example.org', role: 'crew' }))));

// ---------- a one-time code when league mail is down ----------
const code = await setupCode(db, { email: 'scheduler@example.org', ok: 'Test 2026-12-12' });
ok('code: six digits, stored only as a hash, made "setup"', /^\d{6}$/.test(code)
  && Number(await val(`select count(*) from fs.login_codes where via = 'setup' and email = 'scheduler@example.org'`)) === 1
  && Number(await val(`select count(*) from fs.login_codes where code_hash = convert_to($1,'UTF8')`, [code])) === 0);
const fin = await val(`select fs_api.finish_sign_in('scheduler@example.org', $1)`, [code]);
ok('code: it signs the person in once', typeof fin.token === 'string' && fin.person.id === sched
  && (await val(`select fs_api.finish_sign_in('scheduler@example.org', $1)`, [code])).error === 'wrong_code');
ok('code: logged as setup, with no code in the log', (await q(`select subject, detail from fs.log where action = 'code_made'`))
  .every((r) => r.subject === 'scheduler@example.org' && !JSON.stringify(r.detail).includes(code)));
ok('code: an email not on file gets no code', /not on file/.test(await refused(() => setupCode(db, { email: 'nobody@example.org' }))));

// ---------- backup ----------
let stmts = [];
const spy = {
  ...db,
  begin: (fn) => db.begin((tx) => fn({ exec: (s) => { stmts.push(s); return tx.exec(s); }, rows: (s, p) => { stmts.push(s); return tx.rows(s, p); } })),
};
const b = await readBackup(spy);
const realCount = Number(await val(`select count(*) from fs.people`));
ok('backup: one read-only transaction, nothing but reads', /^set transaction read only$/.test(stmts[0])
  && !stmts.some((s) => /\b(insert|update|delete|truncate|alter|drop|create)\b/i.test(s.replace(/'[^']*'/g, ''))));
ok('backup: every fs table with its row count', b.counts.people === realCount && b.tables.people.length === realCount
  && 'owner_contacts' in b.counts && 'needs' in b.counts && b.files.includes('204_owner_contacts.sql'));
ok('backup: session and code hashes left out', BACKUP_SKIP.every((t) => !(t in b.counts)) && !JSON.stringify(b).includes('token_hash'));
const out = join(tmp, 'backups');
const path = writeBackup(b, { dir: out, target: 'test', when: new Date('2026-12-12T18:30:00Z') });
ok('backup: written outside the repo, readable by its owner only', existsSync(path) && (statSync(path).mode & 0o777) === 0o600
  && JSON.parse(readFileSync(path, 'utf8')).counts.people === realCount && /fs-backup-test-20261212-1830\.json$/.test(path));
ok('backup: a second one the same minute never overwrites the first', writeBackup(b, { dir: out, target: 'test', when: new Date('2026-12-12T18:30:00Z') }) !== path
  && readdirSync(out).length === 2);
ok('backup: never inside the repo', /never go inside the repo/.test(await refused(() => writeBackup(b, { dir: join(ROOT, 'fs') }))));
await pg.close();

// ---------- the command lines ----------
const gr = node('fs-grant.mjs', ['scheduler', 'scheduler@example.org']);
ok('fs-grant: an in-memory rehearsal adds and grants', gr.status === 0 && /In memory/.test(gr.stdout) && /now has scheduler/.test(gr.stdout), gr.stderr + gr.stdout);
const gc = node('fs-grant.mjs', ['code', 'nobody@example.org']);
ok('fs-grant code: refuses an email not on file', gc.status === 1 && /not on file/.test(gc.stderr));
const gl = node('fs-grant.mjs', ['scheduler', 'scheduler@example.org', '--target', 'live']);
ok('fs-grant live: refused without the dated OK', gl.status === 3 && /refused/.test(gl.stdout));
const gl2 = node('fs-grant.mjs', ['scheduler', 'scheduler@example.org', '--target', 'live', '--ok', `Test ${iso(today)}`]);
ok('fs-grant live: refused without FS_DB_URL', gl2.status === 3 && /FS_DB_URL/.test(gl2.stdout));
ok('fs-grant: no command, no email: usage', node('fs-grant.mjs', []).status === 2);
const bk = node('fs-backup.mjs', ['--out', join(tmp, 'rehearsal')]);
ok('fs-backup: an in-memory rehearsal saves a file outside the repo', bk.status === 0 && /Saved to/.test(bk.stdout) && readdirSync(join(tmp, 'rehearsal')).length === 1, bk.stderr);
const bl = node('fs-backup.mjs', ['--target', 'live']);
ok('fs-backup live: refused without FS_DB_URL', bl.status === 3 && /FS_DB_URL/.test(bl.stdout));

// ---------- the deploy script (never run for real here) ----------
const SH = join(ROOT, 'scripts', 'fs-deploy.sh');
const sh = (args) => spawnSync('bash', [SH, ...args], { encoding: 'utf8' });
ok('fs-deploy: the script parses', spawnSync('bash', ['-n', SH]).status === 0);
ok('fs-deploy: refused without the dated OK', sh([]).status === 3 && sh(['--ok', 'Daniel 2020-01-01']).status === 3);
const dry = sh(['--ok', `Test ${iso(today)}`, '--dry-run']);
const at = (s) => dry.stdout.indexOf(s);
ok('fs-deploy dry run: tests, then secrets, then deploy, then the signed-out check', dry.status === 0 && at('npm --prefix') > 0
  && at('npm --prefix') < at('FS_DB_KEY') && at('FS_DB_KEY') < at('functions deploy fs-api') && at('functions deploy fs-api') < at('expect "error":"sign_in"'), dry.stdout);
ok('fs-deploy: no JWT check, pinned in the script', /functions deploy fs-api .*--no-verify-jwt/.test(dry.stdout));
const shText = readFileSync(SH, 'utf8');
ok('fs-deploy: names secrets only, never a value', /FS_MAIL_REFRESH_TOKEN/.test(shText) && !/eyJ[A-Za-z0-9_-]{10,}|sk_[A-Za-z0-9]{10,}/.test(shText)
  && !/secrets set/.test(shText));

rmSync(tmp, { recursive: true, force: true });
rep.done();
