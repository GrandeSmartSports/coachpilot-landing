// The fs-api router (supabase/functions/fs-api/core.ts), run by Node 24 over the in-memory database as the API role,
// with the fake league mailbox. Also the league mail driver and the live rpc, each with a fake fetch.
// No live call, no real email. Every name and address here is made up.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { freshDb, reporter, API_ROLE, U } from './lib.mjs';
import { pgliteRpc } from '../lib/pglite-rpc.mjs';
import { loadFunction, FUNCTIONS } from '../lib/ts-functions.mjs';

const rep = reporter('router');
const ok = rep.ok;
const { makeHandler, MIN_PAGE, PAGE_VERSION } = await loadFunction('fs-api/core.ts');
const { fakeMail } = await loadFunction('fs-api/fake-mail.ts');
const { leagueMail, leagueFrom, buildMime } = await loadFunction('fs-api/lib/league-mail.ts');
const { postgrestRpc } = await loadFunction('fs-api/rpc-postgrest.ts');
const { sixDigits, codeMessage } = await loadFunction('fs-api/auth.ts');
const { CALLS } = await loadFunction('fs-api/calls.ts');

const { pg, q, val } = await freshDb({ layout: process.env.FS_LAYOUT || 'hosted' });
await q(`insert into fs.league values (true,'BLS Little League','BLSLL','America/Los_Angeles','blslittleleague.org','scheduler@blslittleleague.org')`);
await q(`insert into fs.seasons (name, first_day, last_day, status) values ('Spring 2027','2027-02-15','2027-06-26','setup')`);
const P = {};
for (const [k, email, role] of [['sched', 'sched@example.org', 'scheduler'], ['viewer', 'viewer@example.org', 'viewer'], ['crew', 'crew@example.org', 'fields_crew'], ['coach', 'coach@example.org', null]]) {
  P[k] = await val(`insert into fs.people (name, email) values ($1,$2) returning id`, [k[0].toUpperCase() + k.slice(1) + ' Test', email]);
  if (role) await q(`insert into fs.roles (person_id, role) values ($1,$2)`, [P[k], role]);
}
// one email, two people: a parent with two teen umpires
const kidA = await val(`insert into fs.people (name, under_18, adult_name, adult_email) values ('Kid A Test', true, 'Parent Test', 'parent@example.org') returning id`);
await q(`insert into fs.people (name, under_18, adult_name, adult_email) values ('Kid B Test', true, 'Parent Test', 'parent@example.org')`);
const owner = await val(`insert into fs.owners (name, kind) values ('Test City','city') returning id`);
const site = await val(`insert into fs.sites (key, name, short_name, owner_id) values ('test-park','Test Park','Test',$1) returning id`, [owner]);
const field = await val(`insert into fs.fields (key, site_id, park, name) values ('test-park-1',$1,'','1') returning id`, [site]);

const mail = fakeMail('scheduler@blslittleleague.org');
const logs = [];
const baseRpc = pgliteRpc(pg, API_ROLE);
let failNext = [];                                              // codes to throw before the real call, for the retry tests
const rpc = async (fn, args) => {
  if (failNext.length) throw Object.assign(new Error('could not serialize access'), { code: failNext.shift() });
  return baseRpc(fn, args);
};
const pending = [];                                             // sign-in mail still going after the answer
const flush = () => Promise.all(pending.splice(0));
const handle = makeHandler({ rpc, mail, log: (l) => logs.push(l), origins: ['https://go.example.org'], defer: (p) => pending.push(p) });
const post = async (body, init = {}) => {
  const r = await handle(new Request('http://local/fs-api', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), ...init }));
  return { status: r.status, headers: r.headers, ...(await r.json().catch(() => ({}))) };
};
const callAs = (token, call, args = {}, extra = {}) => post({ call, args, token, v: PAGE_VERSION, ...extra });

// ---------- the door ----------
ok('signed out: a board call answers "sign in"', (await post({ call: 'me', v: PAGE_VERSION })).error === 'sign_in');
ok('signed out with a made-up token: "sign in"', (await callAs('x'.repeat(64), 'board_status')).error === 'sign_in');
const old = await post({ call: 'me', v: MIN_PAGE - 1 });
ok('an older page gets "updating" and the oldest version accepted', old.error === 'updating' && old.min === MIN_PAGE);
ok('a page that sends no version gets "updating"', (await post({ call: 'me' })).error === 'updating');
ok('a call not on the list does not exist', (await post({ call: 'claim_messages', v: PAGE_VERSION, token: 'x'.repeat(40) })).error === 'not_found');
ok('a name off the object prototype is not a call', (await post({ call: 'constructor', v: PAGE_VERSION })).error === 'not_found');
ok('GET is refused', (await handle(new Request('http://local/fs-api'))).status === 405);
ok('a body that is not JSON is refused', (await post('{nope')).status === 400);
ok('the design calls the board does not use are not reachable (message worker, codes)',
  !('claim_messages' in CALLS) && !('show_codes' in CALLS) && !('post_division' in CALLS));

// ---------- sign in ----------
const known = await post({ call: 'start_sign_in', v: PAGE_VERSION, args: { email: 'Sched@Example.org ' } });
await flush();
const sentOne = mail.sent.length === 1 && mail.sent[0].to[0] === 'sched@example.org';
ok('a known email: "check your email", and the code goes out at once', known.ok && known.data.check_email === true && sentOne);
const code = mail.lastCode('sched@example.org');
ok('the code is 6 digits, in the subject and the text', /^\d{6}$/.test(code || '') && mail.sent[0].text.includes(code));
ok('only a hash of the code is kept', (await val(`select count(*)::int from fs.login_codes where code_hash = convert_to($1,'UTF8')`, [code])) === 0
  && (await val(`select count(*)::int from fs.login_codes where email = 'sched@example.org'`)) === 1);
const unknown = await post({ call: 'start_sign_in', v: PAGE_VERSION, args: { email: 'nobody@example.org' } });
ok('an unknown email gets the very same answer, and nothing is sent', JSON.stringify(unknown) === JSON.stringify(known) && mail.sent.length === 1);
const junk = await post({ call: 'start_sign_in', v: PAGE_VERSION, args: { email: 'not an email' } });
ok('a malformed email gets the same answer too', JSON.stringify(junk) === JSON.stringify(known) && mail.sent.length === 1);
ok('a wrong code: "wrong_code"', (await post({ call: 'finish_sign_in', v: PAGE_VERSION, args: { email: 'sched@example.org', code: code === '000000' ? '111111' : '000000' } })).error === 'wrong_code');
const fin = await post({ call: 'finish_sign_in', v: PAGE_VERSION, args: { email: 'sched@example.org', code } });
ok('the right code signs in and returns a token and the person', fin.ok && typeof fin.data.token === 'string' && fin.data.person.id === P.sched);
const T = { sched: fin.data.token };
const me = await callAs(T.sched, 'me');
ok('me: the Scheduler sees the board and edits all', me.ok && me.data.board === true && me.data.edits === 'all');
ok('a used code does not work twice', (await post({ call: 'finish_sign_in', v: PAGE_VERSION, args: { email: 'sched@example.org', code } })).error === 'wrong_code');

await post({ call: 'start_sign_in', v: PAGE_VERSION, args: { email: 'parent@example.org' } });
await flush();
const pc = mail.lastCode('parent@example.org');
const ch = await post({ call: 'finish_sign_in', v: PAGE_VERSION, args: { email: 'parent@example.org', code: pc } });
ok('one email, two people: "who are you?" with both names', ch.ok && Array.isArray(ch.data.choose) && ch.data.choose.length === 2);
const kid = await post({ call: 'finish_sign_in', v: PAGE_VERSION, args: { email: 'parent@example.org', code: pc, person: kidA } });
ok('picking a name signs that person in', kid.ok && kid.data.person.id === kidA);
ok('a teen umpire account is refused on the board', (await callAs(kid.data.token, 'board_status')).error === 'not_allowed');

for (const k of ['viewer', 'crew', 'coach']) T[k] = await val(`select fs.new_session($1)`, [P[k]]);

// ---------- reads and edits ----------
const st = await callAs(T.sched, 'board_status');
ok('board_status reaches the database as the API role', st.ok && Array.isArray(st.data.lines));
ok('a coach is refused on the board', (await callAs(T.coach, 'fields_list', { chip: 'all' })).error === 'not_allowed');
ok('a bad id is refused before the database', (await callAs(T.sched, 'field_board', { field: 'nope' })).error === 'bad_value');
ok('a write with no request number is refused', (await callAs(T.sched, 'edit_field', { field, changes: { notes: 'x' } })).error === 'bad_value');
const rq = U();
const logBefore = await val(`select count(*)::int from fs.log where action = 'field_edited'`);
const e1 = await callAs(T.sched, 'edit_field', { field, changes: { notes: 'Gate by the north lot' } }, { rq });
const e2 = await callAs(T.sched, 'edit_field', { field, changes: { notes: 'Gate by the north lot' } }, { rq });
ok('an edit goes through with its request number', e1.ok && e1.data.changed.after.notes === 'Gate by the north lot');
ok('a repeated tap returns the first answer and edits once',
  e2.ok && JSON.stringify(e2.data) === JSON.stringify(e1.data) && (await val(`select count(*)::int from fs.log where action = 'field_edited'`)) === logBefore + 1);
ok('a viewer is refused on an edit in plain words', (await callAs(T.viewer, 'edit_field', { field, changes: { notes: 'x' } }, { rq: U() })).error === 'not_allowed');
ok('the crew may edit a field', (await callAs(T.crew, 'edit_field', { field, changes: { lights_confirmed: true } }, { rq: U() })).ok);
ok('the crew is refused on an owner', (await callAs(T.crew, 'edit_owner', { owner, changes: { notes: 'x' } }, { rq: U() })).error === 'not_allowed');
ok('changes must be an object', (await callAs(T.sched, 'edit_field', { field, changes: ['notes'] }, { rq: U() })).error === 'bad_value');
const need = await callAs(T.crew, 'add_need', { need: { title: 'Check the gate lock', kind: 'access' } }, { rq: U() });
ok('the crew adds a need', need.ok && need.data.need.title === 'Check the gate lock');
ok('Drop with no line why: "say_why"', (await callAs(T.crew, 'work_need', { need: need.data.need.id, action: 'drop' }, { rq: U() })).error === 'say_why');
ok('Doing', (await callAs(T.crew, 'work_need', { need: need.data.need.id, action: 'doing' }, { rq: U() })).data.need.status === 'doing');

// ---------- owner contacts: board side only ----------
const oc = await callAs(T.viewer, 'owner_contacts');
ok('Contacts: a viewer reads them; the owner with none says "needed"', oc.ok && oc.data.owners.length === 1 && oc.data.owners[0].needed === true && oc.data.can_edit === false);
ok('Contacts: a coach is refused', (await callAs(T.coach, 'owner_contacts')).error === 'not_allowed');
const added = await callAs(T.crew, 'add_owner_contact', { owner, contact: { name: 'Parks Desk', email: 'parks@example.org' } }, { rq: U() });
ok('Contacts: the crew adds one through the router', added.ok && added.data.contact.name === 'Parks Desk');
ok('Contacts: a viewer is refused on an edit', (await callAs(T.viewer, 'edit_owner_contact', { contact: added.data.contact.id, changes: { phone: '555-0100' } }, { rq: U() })).error === 'not_allowed');
ok('Contacts: a contact with no name: "say_what"', (await callAs(T.crew, 'add_owner_contact', { owner, contact: { email: 'x@example.org' } }, { rq: U() })).error === 'say_what');

// ---------- the board pass (fs/db/205): Overview, Fields, To do, policies, a site's problems, certificate dates ----------
const ov = await callAs(T.viewer, 'league_overview');
ok('Overview: a viewer reads it through the router (no time argument from the page)', ov.ok && ov.data.fields === 1 && ov.data.season?.name === 'Spring 2027');
const fpg = await callAs(T.crew, 'fields_page');
ok('Fields page: the crew reads it, with Edit', fpg.ok && fpg.data.sites[0].fields[0].name === '1' && fpg.data.can_edit === true);
const tdl = await callAs(T.viewer, 'todo_list');
ok('To do: worked out from the records, read through the router', tdl.ok && tdl.data.counts.fields === 1 && tdl.data.sites[0].blanks.includes('address'));
ok('Policies: read through the router', (await callAs(T.viewer, 'league_policies')).ok);
const site1 = fpg.data.sites[0].id;
const spr = await callAs(T.viewer, 'site_problems', { site: site1 });
ok('Site problems: a viewer reads them by site (no time argument from the page)', spr.ok && Array.isArray(spr.data.problems) && !!spr.data.today);
ok('Certificate dates: read through the router', (await callAs(T.viewer, 'cert_dates')).ok);
const NEW_READS = ['league_overview', 'fields_page', 'todo_list', 'league_policies', 'site_problems', 'cert_dates'];
ok('the new reads refuse a coach', (await Promise.all(NEW_READS.map((c) => callAs(T.coach, c, c === 'site_problems' ? { site: site1 } : {}))))
  .every((r) => r.error === 'not_allowed'));
ok('the new reads are not marked as writes (no request number)', NEW_READS.every((c) => CALLS[c] && !CALLS[c].write));

// ---------- divisions on fields (fs/db/207): two reads, two writes; any board member may change them ----------
const div = await val(`insert into fs.divisions (season_id, sport, name, base_feet, rubber_feet) select id, 'baseball', 'Majors', 60, 46 from fs.seasons returning id`);
await q(`update fs.fields set base_feet = '{60}', rubber_feet = '{35}' where id = $1`, [field]);
const fvr = await callAs(T.viewer, 'field_views');
ok('Field views: a viewer reads them through the router (no time argument from the page), the recommendation from the sizes',
  fvr.ok && fvr.data.fields.length === 1 && fvr.data.fields[0].rec[div] === 'p' && fvr.data.divisions[0].id === div && fvr.data.can_change === true);
const fdr = await callAs(T.viewer, 'field_divisions', { field });
ok('Field divisions: read by field, with its change list', fdr.ok && fdr.data.divisions[0].fit === 'p' && Array.isArray(fdr.data.changes));
const DIV_READS = ['field_views', 'field_divisions'];
ok('the division reads refuse a coach and are not writes', (await Promise.all(DIV_READS.map((c) => callAs(T.coach, c, c === 'field_divisions' ? { field } : {}))))
  .every((r) => r.error === 'not_allowed') && DIV_READS.every((c) => CALLS[c] && !CALLS[c].write));
ok('the division writes take a request number', CALLS.set_fit?.write === true && CALLS.clear_fits?.write === true
  && (await callAs(T.viewer, 'set_fit', { field, division: div, choice: 'no' })).error === 'bad_value');
const sq = U();
const fit1 = await callAs(T.viewer, 'set_fit', { field, division: div, choice: 'no' }, { rq: sq });
const fit2 = await callAs(T.viewer, 'set_fit', { field, division: div, choice: 'no' }, { rq: sq });
ok('a viewer sets one division on one field; a repeated tap returns the first answer and changes it once', fit1.ok && fit1.data.fit === 'no'
  && JSON.stringify(fit2.data) === JSON.stringify(fit1.data) && (await val(`select count(*)::int from fs.log where action = 'fit_set'`)) === 1);
ok('set_fit: a coach is refused; a word it does not know is a bad value', (await callAs(T.coach, 'set_fit', { field, division: div, choice: 'no' }, { rq: U() })).error === 'not_allowed'
  && (await callAs(T.viewer, 'set_fit', { field, division: div, choice: 'sometimes' }, { rq: U() })).error === 'bad_value');
const cl = await callAs(T.viewer, 'clear_fits', { field }, { rq: U() });
ok('clear_fits: back to recommended for the whole field, through the router', cl.ok && cl.data.cleared.length === 1 && cl.data.cleared[0].was === 'no');
ok('a viewer may now fill in a field fact through the router (base paths), and still not its notes',
  (await callAs(T.viewer, 'edit_field', { field, changes: { base_feet: [60, 70] } }, { rq: U() })).ok
  && (await callAs(T.viewer, 'edit_field', { field, changes: { notes: 'x' } }, { rq: U() })).error === 'not_allowed');
ok('me: a viewer may change field facts ("facts")', (await callAs(T.viewer, 'me')).data.facts === true);

// ---------- one retry on a lost race ----------
logs.length = 0;
failNext = ['40001'];
const r1 = await callAs(T.sched, 'board_status');
ok('a lost race is retried once and the page never sees it', r1.ok && logs.some((l) => l.includes('retried once')));
failNext = ['40P01'];
ok('a deadlock is retried once too', (await callAs(T.sched, 'needs_list', { chip: 'open' })).ok);
failNext = ['40001', '40001'];
ok('a second loss reaches the page as "failed"', (await callAs(T.sched, 'board_status')).error === 'failed');
failNext = ['42P01'];
ok('any other database error is not retried and reads "failed"', (await callAs(T.sched, 'board_status')).error === 'failed' && failNext.length === 0);
failNext = [];

// ---------- help sign in ----------
const hq = U();
const help = await callAs(T.sched, 'help_sign_in', { person: P.crew }, { rq: hq });
ok('Help sign in: the Scheduler gets a one-time code', help.ok && /^\d{6}$/.test(help.data.code));
ok('that code signs the person in', (await post({ call: 'finish_sign_in', v: PAGE_VERSION, args: { email: 'crew@example.org', code: help.data.code } })).ok);
const help2 = await callAs(T.sched, 'help_sign_in', { person: P.crew }, { rq: hq });
ok('a repeated tap gets its own code, and that one works too', help2.ok && help2.data.code !== help.data.code
  && (await post({ call: 'finish_sign_in', v: PAGE_VERSION, args: { email: 'crew@example.org', code: help2.data.code } })).ok);
ok('the crew cannot use Help sign in', (await callAs(T.crew, 'help_sign_in', { person: P.viewer }, { rq: U() })).error === 'not_allowed');

// ---------- mail down, sign out ----------
mail.down = true;
logs.length = 0;
const down = await post({ call: 'start_sign_in', v: PAGE_VERSION, args: { email: 'viewer@example.org' } });
await flush();
ok('league mail down: the phone gets the same answer', JSON.stringify(down) === JSON.stringify(known));
ok('league mail down: one log line, with no address and no code', logs.length === 1 && /not sent/.test(logs[0]) && !logs[0].includes('@') && !/\d{6}/.test(logs[0]));
mail.down = false;
const out = await callAs(T.sched, 'sign_out_everywhere');
ok('sign out everywhere ends the sessions on the server', out.ok && out.data.sessions >= 1 && (await callAs(T.sched, 'me')).error === 'sign_in');

// ---------- the answer never waits for the mailbox ----------
{
  // A mailbox that takes 2 seconds: the known email still answers at once, the same as an unknown one.
  const slowMail = { from: mail.from, sent: [], send: (m) => new Promise((r) => setTimeout(() => { slowMail.sent.push(m); r({ ok: true }); }, 2000)) };
  const later = [];
  const h2 = makeHandler({ rpc, mail: slowMail, log: () => {}, defer: (p) => later.push(p) });
  const ask = async (email) => {
    const t0 = performance.now();
    const r = await h2(new Request('http://local/fs-api', { method: 'POST', body: JSON.stringify({ call: 'start_sign_in', v: PAGE_VERSION, args: { email } }) }));
    return { ms: performance.now() - t0, body: await r.json() };
  };
  const k = await ask('crew@example.org');
  const u = await ask('nobody-here@example.org');
  ok('sign-in timing: a known email answers before its mail is sent, like an unknown one', k.ms < 1000 && u.ms < 1000
    && JSON.stringify(k.body) === JSON.stringify(u.body) && slowMail.sent.length === 0 && later.length === 1, `${k.ms} ${u.ms}`);
  await Promise.all(later);
  ok('sign-in timing: the deferred mail still goes out', slowMail.sent.length === 1 && slowMail.sent[0].to[0] === 'crew@example.org');
}

// ---------- what the router says and logs ----------
const allLogs = logs.join('\n');
ok('the router never logs a token', !Object.values(T).some((t) => allLogs.includes(t)));
const cors = await handle(new Request('http://local/fs-api', { method: 'OPTIONS', headers: { origin: 'https://go.example.org' } }));
const other = await handle(new Request('http://local/fs-api', { method: 'OPTIONS', headers: { origin: 'https://elsewhere.example.org' } }));
ok('pages on the league origin may call; other origins get no permission', cors.headers.get('access-control-allow-origin') === 'https://go.example.org'
  && !other.headers.get('access-control-allow-origin'));
const answer = await post({ call: 'me', v: PAGE_VERSION });
ok('answers are never cached', answer.headers.get('cache-control') === 'no-store');

// ---------- the sign-in email ----------
const m = codeMessage('someone@example.org', '123456');
const words = [m.subject, m.text, m.html.replace(/<[^>]+>/g, ' ')].join('\n');
ok('the sign-in email: the league on top, the code, no dashes', m.text.startsWith('BLS Little League\nField scheduler') && m.text.includes('123456') && !/[\u2013\u2014]/.test(words));
ok('the sign-in email: no "BLS" alone and no product name', !/\bBLS\b(?! Little League)/.test(words) && !/Field Command|CoachPilot|Field Master|cueops/i.test(words));
const codes = new Set(Array.from({ length: 300 }, sixDigits));
ok('codes: always 6 digits, and they vary', [...codes].every((c) => /^\d{6}$/.test(c)) && codes.size > 290);

// ---------- the league mail driver ----------
let threw = '';
try { leagueFrom('fields@coachpilot.org'); } catch (e) { threw = e.message; }
ok('a sender outside the league domain is refused', threw === 'sender_not_league');
try { leagueMail({ clientId: 'a', clientSecret: 'b', refreshToken: 'c', user: 'noreply@example.org' }); threw = ''; } catch (e) { threw = e.message; }
ok('the driver itself refuses a non-league sender before any call', threw === 'sender_not_league');
const calls = [];
const fakeFetch = async (url, init) => {
  calls.push({ url, init });
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
  return new Response(JSON.stringify({ id: 'm1' }), { status: 200 });
};
const lm = leagueMail({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', user: 'scheduler@blslittleleague.org' }, fakeFetch);
const s1 = await lm.send(codeMessage('coach@example.org', '654321'));
const raw = JSON.parse(calls[1].init.body).raw.replace(/-/g, '+').replace(/_/g, '/');
const mime = Buffer.from(raw, 'base64').toString('utf8');
ok('the driver signs in to the league mailbox, then sends one message', s1.ok && calls.length === 2 && calls[0].url.includes('oauth2') && calls[1].url.includes('gmail.googleapis.com'));
ok('From is "BLS Little League" on the league address; replies go there too',
  /^From: BLS Little League <scheduler@blslittleleague.org>$/m.test(mime) && /^Reply-To: BLS Little League <scheduler@blslittleleague.org>$/m.test(mime));
await lm.send(codeMessage('coach@example.org', '111222'));
ok('the mailbox sign-in is reused while it lasts', calls.filter((c) => c.url.includes('oauth2')).length === 1);
const noCreds = leagueMail({ clientId: '', clientSecret: '', refreshToken: '', user: 'scheduler@blslittleleague.org' }, async () => { throw new Error('should not call'); });
ok('no mailbox sign-in on file: "mail_down", nothing called', (await noCreds.send(codeMessage('a@example.org', '123123'))).error === 'mail_down');
let injected = '';
try { buildMime('BLS Little League <a@blslittleleague.org>', 'x', { to: ['a@example.org\r\nBcc: b@example.org'], subject: 's', text: 't', html: 'h' }, 'b1'); } catch (e) { injected = e.message; }
ok('a recipient with a line break is refused', injected === 'no_recipient');
const drv = readFileSync(new URL('fs-api/lib/league-mail.ts', FUNCTIONS), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '');
ok('the driver has no backup sender (no Resend, no coachpilot.org, no cueops.io)', !/resend|coachpilot\.org|cueops/i.test(drv));

// ---------- the live rpc, with a fake fetch ----------
const seen = [];
const live = postgrestRpc('https://project.example.org/', 'key-123', async (url, init) => {
  seen.push({ url, init });
  if (JSON.parse(init.body).p_token === 'bad') return new Response(JSON.stringify({ code: 'P0001', message: 'not_allowed' }), { status: 400 });
  return new Response(JSON.stringify({ lines: [] }), { status: 200 });
});
const lr = await live('board_status', [{ name: 'p_token', type: 'text', value: 'tok' }]);
ok('live rpc: one POST to rpc/<function> in the fs_api schema, named arguments',
  lr.lines && seen[0].url === 'https://project.example.org/rest/v1/rpc/board_status' && seen[0].init.headers['Content-Profile'] === 'fs_api'
  && JSON.parse(seen[0].init.body).p_token === 'tok');
let le = null;
try { await live('board_status', [{ name: 'p_token', type: 'text', value: 'bad' }]); } catch (e) { le = e; }
ok('live rpc: a raised word keeps its code and message', le && le.message === 'not_allowed' && le.code === 'P0001');

// ---------- the Deno entry ----------
const idx = readFileSync(new URL('fs-api/index.ts', FUNCTIONS), 'utf8');
ok('the Deno entry reads its key and the mailbox by setting name only', /Deno\.env\.get\(k\)/.test(idx) && !/eyJ[A-Za-z0-9_-]{10,}/.test(idx) && !/sk_|re_[A-Za-z0-9]{10,}/.test(idx));
const deno = spawnSync('deno', ['check', fileURLToPath(new URL('fs-api/index.ts', FUNCTIONS))], { encoding: 'utf8' });
if (deno.error) rep.pending('deno check of the edge function', 'deno is not installed here');
else ok('deno check: the edge function and its modules type-check', deno.status === 0, deno.stderr.slice(-400));

await pg.close();
rep.done();
