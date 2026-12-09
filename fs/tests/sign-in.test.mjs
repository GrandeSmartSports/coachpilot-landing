// Sign-in by emailed code (fs/db/014_sign_in.sql, design section 7). Every name and address below is made up.
import { freshDb, reporter, API_ROLE, U } from './lib.mjs';

const rep = reporter('sign-in');
const { q, one, val, err } = await freshDb({ layout: 'hosted' });
const ok = rep.ok;

await q(`insert into fs.league values (true,'BLS Little League','BLSLL','America/Los_Angeles','blslittleleague.org','scheduler@blslittleleague.org')`);
const person = async (name, email, extra = {}) => val(
  `insert into fs.people (name, email, under_18, adult_name, adult_email, active) values ($1,$2,$3,$4,$5,$6) returning id`,
  [name, email, !!extra.teen, extra.teen ? 'Parent Person' : null, extra.adult ?? null, extra.active ?? true]);
const P = {
  sched: await person('Sam Scheduler', 'Sched@Example.org'),
  coach: await person('Casey Coach', 'casey@example.org'),
  teenA: await person('Ari Teen', null, { teen: true, adult: 'family@example.org' }),
  teenB: await person('Bo Teen', null, { teen: true, adult: 'family@example.org' }),
  gone: await person('Gone Person', 'gone@example.org', { active: false }),
};
await q(`insert into fs.roles (person_id, role) values ($1,'scheduler')`, [P.sched]);

const start = (email, code) => one(`select fs_api.start_sign_in($1,$2) r`, [email, code]).then((x) => x.r);
const finish = (email, code, who = null) => one(`select fs_api.finish_sign_in($1,$2,$3) r`, [email, code, who]).then((x) => x.r);
const codes = (email) => val(`select count(*) from fs.login_codes where email = $1`, [email]).then(Number);

// ---------- step 1 ----------
const unknown = await start('nobody@example.org', '111111');
ok('an unknown email: nothing to send, nothing stored', unknown.send === false && (await codes('nobody@example.org')) === 0, JSON.stringify(unknown));
const known = await start('  SCHED@example.ORG ', '123456');
ok('a known email, any case and spaces: one code to send, to the address on file in lower case', known.send === true && known.to === 'sched@example.org', JSON.stringify(known));
ok('the answer for an unknown email has no more keys than a send (the router answers both the same)', Object.keys(unknown).every((k) => k in known));
const row = await one(`select * from fs.login_codes where email = 'sched@example.org'`);
ok('the code is stored only as a hash', row && !JSON.stringify(row).includes('123456') && row.code_hash.length === 32);
ok('a code lasts 15 minutes', Math.round((new Date(row.ends_at) - new Date(row.made_at)) / 60000) === 15);
ok('an inactive person gets no code', (await start('gone@example.org', '222222')).send === false && (await codes('gone@example.org')) === 0);
ok('a code that is not six digits is refused (a router bug, never a person)', (await err(`select fs_api.start_sign_in('casey@example.org','12345')`))?.includes('bad_code'));
ok('a bad email shape gets the same no-send answer', (await start('not an email', '333333')).send === false);

// ---------- step 2 ----------
const wrong = await finish('sched@example.org', '654321');
ok('a wrong code: wrong_code, returned not raised, so the try is counted', wrong.error === 'wrong_code' && Number(await val(`select wrong from fs.login_codes where email='sched@example.org'`)) === 1, JSON.stringify(wrong));
ok('an unknown email: the same wrong_code', (await finish('nobody@example.org', '111111')).error === 'wrong_code');
const good = await finish('sched@example.org', '123456');
ok('the right code signs in and returns a token once', typeof good.token === 'string' && good.token.length === 64 && good.person.id === P.sched, JSON.stringify(good));
ok('the session is stored only as a hash', !JSON.stringify(await q(`select * from fs.sessions`)).includes(good.token));
ok('the token works with the design\'s fs.whoami', (await val(`select fs.whoami($1)`, [good.token])) === P.sched);
ok('a session lasts 180 days', Math.round((new Date(await val(`select ends_at from fs.sessions where person_id=$1`, [P.sched])) - Date.now()) / 86400000) === 180);
ok('a used code cannot sign in twice', (await finish('sched@example.org', '123456')).error === 'wrong_code');
const me = await val(`select fs_api.me($1)`, [good.token]);
ok('me: name, roles, the board tabs', me.name === 'Sam Scheduler' && me.roles.includes('scheduler') && me.board === true && me.edits === 'all' && me.tabs.includes('status'), JSON.stringify(me));

// ---------- limits ----------
await start('casey@example.org', '100001');
for (let i = 0; i < 5; i++) await finish('casey@example.org', '999999');
ok('five wrong tries end the live codes: the right code no longer works', (await finish('casey@example.org', '100001')).error === 'wrong_code'
   && Number(await val(`select count(*) from fs.login_codes where email='casey@example.org' and dead_at is not null`)) === 1);
await start('casey@example.org', '100002');
ok('asking again after that works', typeof (await finish('casey@example.org', '100002')).token === 'string');
await q(`delete from fs.login_codes where email = 'casey@example.org'`);
const sends = [];
for (let i = 0; i < 6; i++) sends.push((await start('casey@example.org', String(200000 + i))).send);
ok('5 codes an hour; the sixth is not sent', JSON.stringify(sends) === JSON.stringify([true, true, true, true, true, false]) && (await codes('casey@example.org')) === 5, JSON.stringify(sends));
ok('asking again does not cancel a code already sent: the first of the five still works', typeof (await finish('casey@example.org', '200000')).token === 'string');
ok('once one code signs in, the others for that email end', (await finish('casey@example.org', '200003')).error === 'wrong_code');
await start('sched@example.org', '300000');
await q(`update fs.login_codes set ends_at = now() - interval '1 second' where email='sched@example.org' and used_at is null and dead_at is null`);
ok('after 15 minutes a code is refused', (await finish('sched@example.org', '300000')).error === 'wrong_code');

// ---------- one email, several people ----------
await start('family@example.org', '400000');
const pick = await finish('family@example.org', '400000');
ok('one email, two teens: "Who are you?" with both names, nobody signed in yet', Array.isArray(pick.choose) && pick.choose.length === 2 && !pick.token
   && Number(await val(`select count(*) from fs.sessions where person_id in ($1,$2)`, [P.teenA, P.teenB])) === 0, JSON.stringify(pick));
ok('naming someone not on that email is refused', (await finish('family@example.org', '400000', P.coach)).error === 'wrong_code');
const teen = await finish('family@example.org', '400000', P.teenB);
ok('the same code then signs in the one picked', teen.person?.id === P.teenB, JSON.stringify(teen));

// ---------- signing out ----------
await q(`delete from fs.login_codes where email = 'casey@example.org'`);   // clear the hour's five so a new code is sent
await start('casey@example.org', '500000');
const c1 = (await finish('casey@example.org', '500000')).token;
const ccount = () => val(`select count(*) from fs.sessions where person_id=$1`, [P.coach]).then(Number);
const before = await ccount();
await q(`select fs_api.sign_out($1)`, [c1]);
ok('sign out ends that session on the server', (await ccount()) === before - 1 && (await err(`select fs.whoami($1)`, [c1]))?.includes('sign_in'));
ok('sign out twice is harmless', (await err(`select fs_api.sign_out($1)`, [c1])) === null);
const s2 = await val(`select fs.new_session($1)`, [P.sched]);
const s3 = await val(`select fs.new_session($1)`, [P.sched]);
const out = await val(`select fs_api.sign_out_everywhere($1)`, [s2]);
ok('sign out everywhere ends every session of that person', out.sessions >= 3 && (await err(`select fs.whoami($1)`, [s3]))?.includes('sign_in')
   && (await err(`select fs.whoami($1)`, [good.token]))?.includes('sign_in'), JSON.stringify(out));
ok('and is logged', Number(await val(`select count(*) from fs.log where action='signed_out_everywhere' and person_id=$1`, [P.sched])) === 1);

// ---------- the Scheduler's tools ----------
const sTok = await val(`select fs.new_session($1)`, [P.sched]);
const cTok = await val(`select fs.new_session($1)`, [P.coach]);
ok('help sign in: refused to a coach', (await err(`select fs_api.help_sign_in($1,$2,$3,'600000')`, [cTok, U(), P.sched]))?.includes('not_allowed'));
const help = await val(`select fs_api.help_sign_in($1,$2,$3,'600001')`, [sTok, U(), P.teenA]);
ok('help sign in: the Scheduler gets a code for a teen, on the parent\'s email, logged', help.ok && help.email === 'family@example.org'
   && Number(await val(`select count(*) from fs.log where action='help_sign_in'`)) === 1, JSON.stringify(help));
ok('the help code signs in', (await finish('family@example.org', '600001', P.teenA)).person?.id === P.teenA);
ok('sign this person out: refused to a coach', (await err(`select fs_api.sign_out_person($1,$2,$3)`, [cTok, U(), P.sched]))?.includes('not_allowed'));
await q(`select fs_api.sign_out_person($1,$2,$3)`, [sTok, U(), P.coach]);
ok('sign this person out: their sessions end', (await err(`select fs.whoami($1)`, [cTok]))?.includes('sign_in'));
const meCoach = await val(`select fs_api.me($1)`, [await val(`select fs.new_session($1)`, [P.coach])]);
ok('me for a coach: no board, no edits, More only', meCoach.board === false && meCoach.edits === 'none' && JSON.stringify(meCoach.tabs) === '["more"]', JSON.stringify(meCoach));

// ---------- rights ----------
const r = await one(`select has_function_privilege('anon','fs_api.start_sign_in(text,text)','execute') a,
  has_function_privilege('${API_ROLE}','fs_api.start_sign_in(text,text)','execute') b,
  has_table_privilege('${API_ROLE}','fs.login_codes','select') c, has_function_privilege('${API_ROLE}','fs.store_code(text,text,text)','execute') d`);
ok('rights: the public key cannot start a sign-in; the API role can, and cannot read codes or store one directly', !r.a && r.b && !r.c && !r.d, JSON.stringify(r));
ok('every sign-in ask is counted, known email or not, with no email kept', Number(await val(`select count(*) from fs.sign_in_asks`)) >= 15
   && (await q(`select column_name from information_schema.columns where table_schema='fs' and table_name='sign_in_asks'`)).every((c) => !/mail/.test(c.column_name)));

rep.done();
