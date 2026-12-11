// The field master design's 137 checks (field-master-design.md, section 6, "What was checked"), ported from
// ~/Workspace/ops/bls-field-command/plan-2026-12-05/field-master-checks/checks.mjs. Changes from the original:
// the database is built from fs/db through the runner (not from the design files), the API role's name is the
// FS_API_ROLE setting, the made-up league's short name reads BLSLL, the four "propose from sizes" checks check its
// retirement and what replaced it (207, owner's decision of Dec 11), and the whole run happens twice:
// once with extensions in their own schema as on the hosted project, once as the design ran them.
// Every name and data value below is made up.
import { freshDb, reporter, API_ROLE, U } from './lib.mjs';

const R = API_ROLE;
const rep = reporter('design checks (field master, 137)');

async function run(layout) {
  const { pg, q, one, val, err } = await freshDb({ layout });
  const ok = (name, cond, extra = '') => rep.ok(`[${layout}] ${name}`, cond, extra);
  const outboxCount = async (cond, p = []) => Number(await val(`select count(*) from fs.outbox where ${cond}`, p));
  // ---------- fixture ----------
  await pg.exec(`insert into fs.league values (true,'BLS Little League','BLSLL','America/Los_Angeles','blslittleleague.org','scheduler@blslittleleague.org')`);
  const S = await val(`insert into fs.seasons (name, first_day, last_day, status) values ('Spring 2027','2027-02-15','2027-06-26','setup') returning id`);
  const D = await val(`insert into fs.divisions (season_id, name, sport, booking_opens_at, base_feet, rubber_feet) values ($1,'Majors','baseball','2027-02-13 09:00',60,46) returning id`, [S]);
  const P = {};
  for (const [k, email, extra] of [['sched','sched@x.org',''],['lead','fields@blslittleleague.org',''],['asst','asst@x.org',''],['coachA','a@x.org',''],['coachB','b@x.org',''],
    ['ump','ump@x.org',''],['teen',null,'teen'],['viewer','v@x.org',''],['stranger','s@x.org',''],['safetybox','safety@blslittleleague.org',''],['umplead','ul@x.org','']]) {
    P[k] = await val(`insert into fs.people (name, email, phone, under_18, adult_name, adult_email) values ($1,$2,$3,$4,$5,$6) returning id`,
      [k, email, k === 'lead' ? '253-555-0101' : null, extra === 'teen', extra === 'teen' ? 'Parent' : null, extra === 'teen' ? 'parent@x.org' : null]);
    await q(`insert into fs.sessions (token_hash, person_id, ends_at) values (sha256(convert_to($1,'UTF8')), $2, now() + interval '30 days')`, ['tok-' + k, P[k]]);
  }
  await q(`insert into fs.roles (person_id, role, on_call) values ($1,'scheduler',false),($2,'fields_crew',true),($3,'fields_crew',false),($4,'viewer',false),($5,'umpire_lead',false)`,
    [P.sched, P.lead, P.asst, P.viewer, P.umplead]);
  await q(`insert into fs.umpires (person_id, cleared_on, active) values ($1,'2027-01-01',true),($2,'2027-01-01',true)`, [P.ump, P.teen]);
  await q(`insert into fs.board_contacts (role, person_id) values ('Fields',$1),('Safety',$2)`, [P.lead, P.safetybox]);
  const O = {};
  O.district = await val(`insert into fs.owners (name, kind, sheet_group, confirmed, needs_insurance, insurance_rule_confirmed) values ('Sumner-Bonney Lake School District','school_district','BONNEY LAKE SUMNER SCHOOL DISTRICK FIELDS',true,true,true) returning id`);
  O.hoa = await val(`insert into fs.owners (name, kind, needs_insurance) values ('Lake Jane Estates HOA','hoa',false) returning id`);
  O.city = await val(`insert into fs.owners (name, kind, needs_insurance) values ('City of Bonney Lake','city',true) returning id`);   // stand-in rule
  const SI = {};
  SI.maple = await val(`insert into fs.sites (key, name, short_name, owner_id) values ('maple-lawn-elementary','Maple Lawn Elementary','Maple Lawn',$1) returning id`, [O.district]);
  SI.lj = await val(`insert into fs.sites (key, name, short_name, owner_id) values ('lake-jane-park','Lake Jane Park','Lake Jane',$1) returning id`, [O.hoa]);
  SI.ay = await val(`insert into fs.sites (key, name, short_name, owner_id) values ('allan-yorke','Allan Yorke Park','Allan Yorke',$1) returning id`, [O.city]);
  const F = {};
  F.mle = await val(`insert into fs.fields (key, site_id, name, base_feet, rubber_feet) values ('mle',$1,'East','{60}','{46}') returning id`, [SI.maple]);
  F.mlw = await val(`insert into fs.fields (key, site_id, name, base_feet, rubber_feet) values ('mlw',$1,'West','{60}','{35}') returning id`, [SI.maple]);
  F.lj = await val(`insert into fs.fields (key, site_id, name, use, base_feet, rubber_feet) values ('lj',$1,'Field','practice',null,'{35}') returning id`, [SI.lj]);
  F.ay1 = await val(`insert into fs.fields (key, site_id, name, base_feet, rubber_feet) values ('ay1',$1,'1','{60}','{35,46}') returning id`, [SI.ay]);
  F.gz = await val(`insert into fs.fields (key, site_id, name, use, base_feet, rubber_feet) values ('gz',$1,'Gratzer-like','game_practice',null,null) returning id`, [SI.lj]);
  ok('field park copied from the site', (await val(`select park from fs.fields where id=$1`, [F.mle])) === 'Maple Lawn');
  await q(`update fs.sites set short_name='Maple Lawn El' where id=$1`, [SI.maple]);
  ok('renaming a site renames park on its fields', (await val(`select park from fs.fields where id=$1`, [F.mlw])) === 'Maple Lawn El');
  await q(`update fs.sites set short_name='Maple Lawn' where id=$1`, [SI.maple]);
  const T = {};
  T.bears = await val(`insert into fs.teams (season_id, division_id, name) values ($1,$2,'Bears') returning id`, [S, D]);
  T.cubs = await val(`insert into fs.teams (season_id, division_id, name) values ($1,$2,'Cubs') returning id`, [S, D]);
  await q(`insert into fs.team_coaches (team_id, person_id) values ($1,$2),($3,$4)`, [T.bears, P.coachA, T.cubs, P.coachB]);
  await q(`insert into fs.stretches (season_id, name, first_day, last_day, share, opens_at) values ($1,'After clocks','2027-03-15','2027-06-27',1,'2027-03-06 09:00')`, [S]);
  const PM = {};
  PM.d = await val(`insert into fs.permits (season_id, owner, owner_id, request_ref, status) values ($1,'district',$2,'2896789','approved') returning id`, [S, O.district]);
  PM.h = await val(`insert into fs.permits (season_id, owner, owner_id, status) values ($1,'other',$2,'approved') returning id`, [S, O.hoa]);
  PM.c = await val(`insert into fs.permits (season_id, owner, owner_id, status) values ($1,'city',$2,'to_confirm') returning id`, [S, O.city]);
  PM.t = await val(`insert into fs.permits (season_id, owner, owner_id, status) values ($1,'other',$2,'to_confirm') returning id`, [S, O.hoa]);   // a Lions-like request still to confirm
  PM.w = await val(`insert into fs.permits (season_id, owner, owner_id, status) values ($1,'other',$2,'what_if') returning id`, [S, O.hoa]);
  PM.x = await val(`insert into fs.permits (season_id, owner, owner_id, status) values ($1,'other',$2,'denied') returning id`, [S, O.hoa]);
  ok('permit status to_confirm accepted, unknown refused', (await err(`insert into fs.permits (season_id, owner, status) values ($1,'other','maybe')`, [S])) !== null);
  ok('a permit must say whose it is (no default to the district)', (await err(`insert into fs.permits (season_id, owner_id, status) values ($1,$2,'approved')`, [S, O.city])) !== null);
  ok('one permit per owner and request number', (await err(`insert into fs.permits (season_id, owner, owner_id, request_ref, status) values ($1,'district',$2,'2896789','asked')`, [S, O.district])) !== null);
  ok("an owner rule with an empty weekday list is refused", (await err(`insert into fs.owner_rules (owner_id, rule, dows, at_time, said) values ($1,'earliest_start','{}','18:00','x')`, [O.district])) !== null);
  for (const [d, s] of [['2027-04-13','19:52'],['2027-04-17','19:57'],['2027-04-20','20:00'],['2027-04-22','20:02'],['2027-04-27','20:08'],['2027-05-25','20:44'],['2027-06-01','20:51']])
    await q(`insert into fs.daylight values ($1,$2)`, [d, s]);
  const held = async (permit, field, day, s, e) => q(`insert into fs.held (season_id, permit_id, field_id, day, start_time, end_time) values ($1,$2,$3,$4,$5,$6)`, [S, permit, field, day, s, e]);
  for (const d of ['2027-04-13','2027-04-20','2027-04-27']) await held(PM.d, F.mle, d, '17:00', '20:00');
  await held(PM.d, F.mle, '2027-04-22', '17:00', '20:00');
  await held(PM.d, F.mlw, '2027-04-13', '17:00', '20:00'); await held(PM.d, F.mlw, '2027-04-17', '09:00', '18:00'); await held(PM.d, F.mlw, '2027-04-27', '17:00', '20:00');
  await held(PM.h, F.lj, '2027-04-13', '17:00', '20:00');
  await held(PM.c, F.ay1, '2027-05-25', '17:00', '20:00'); await held(PM.c, F.ay1, '2027-06-01', '17:00', '20:00');
  await held(PM.t, F.gz, '2027-05-25', '17:00', '20:00'); await held(PM.w, F.gz, '2027-06-01', '17:00', '20:00'); await held(PM.x, F.lj, '2027-04-20', '17:00', '20:00');

  // ---------- feed (12/9: insurance and request status warn, never remove time) ----------
  const ot = async (f, d) => q(`select start_time::text s, end_time::text e from fs.open_times($1,$2,$2) where field_id=$3 order by 1`, [S, d, f]);
  const uh = async (f, d) => one(`select not_agreed, not_covered from fs.usable_held where field_id=$1 and day=$2`, [f, d]);
  ok('no certificate: district time is still offered (warnings only)', (await ot(F.mle, '2027-04-13')).length === 2);
  ok('no certificate: it carries the board-side warning "Not covered"', (await uh(F.mle, '2027-04-13'))?.not_covered === true);
  ok('the dry run setting is gone: nothing is left to switch off', (await err(`update fs.seasons set dry_run_ignore_insurance=true where id=$1`, [S])) !== null);
  ok('owner that needs no certificate: offered, no warning', (await ot(F.lj, '2027-04-13')).length === 2 && (await uh(F.lj, '2027-04-13'))?.not_covered === false);
  const C = await val(`insert into fs.insurance_certs (owner_id, covers_from, covers_to, entered_by) values ($1,'2027-01-02','2027-04-15',$2) returning id`, [O.district, P.sched]);
  ok('certificate not delivered: still offered, still warns', (await ot(F.mle, '2027-04-13')).length === 2 && (await uh(F.mle, '2027-04-13'))?.not_covered === true);
  await q(`update fs.insurance_certs set delivered_on='2026-12-20' where id=$1`, [C]);
  ok('delivered certificate: the warning clears on Tue Apr 13', (await uh(F.mle, '2027-04-13'))?.not_covered === false);
  ok('after the certificate runs out: Tue Apr 20 still offered, the warning is back', (await ot(F.mle, '2027-04-20')).length === 2 && (await uh(F.mle, '2027-04-20'))?.not_covered === true);
  const otCols = Object.keys((await q(`select * from fs.open_times($1,'2027-04-13','2027-04-13') limit 1`, [S]))[0] ?? {});
  ok('open time carries no warnings to the coach side', JSON.stringify(otCols) === JSON.stringify(['field_id','day','start_time','end_time']), JSON.stringify(otCols));
  await q(`insert into fs.owner_rules (owner_id, site_id, rule, dows, at_time, said) values ($1,$2,'earliest_start','{1,2,3,4,5}','17:30','Test rule: 5:30')`, [O.district, SI.maple]);
  const r1 = await ot(F.mle, '2027-04-13');
  ok('owner earliest start trims the window', r1.length === 2 && r1[0].s === '17:30:00' && r1[1].e === '20:00:00', JSON.stringify(r1));
  await q(`update fs.insurance_certs set covers_to='2027-12-31' where id=$1`, [C]);
  ok('weekday rule leaves Saturday alone', (await ot(F.mlw, '2027-04-17'))[0]?.s === '09:00:00');
  ok('a request still To confirm: its time is offered and warns "Not agreed yet"', (await ot(F.ay1, '2027-05-25')).length > 0 && (await uh(F.ay1, '2027-05-25'))?.not_agreed === true);
  await q(`update fs.permits set status='approved' where id=$1`, [PM.c]);
  const ayw = await uh(F.ay1, '2027-05-25');
  ok('stand-in certificate rule: the city keeps its time with no certificate and warns; Agreed clears "Not agreed yet"', (await ot(F.ay1, '2027-05-25')).length > 0 && ayw?.not_covered === true && ayw?.not_agreed === false, JSON.stringify(ayw));
  ok('What-if and Denied time is not offered', (await ot(F.gz, '2027-06-01')).length === 0 && (await ot(F.lj, '2027-04-20')).length === 0);
  await q(`insert into fs.insurance_certs (owner_id, covers_from, covers_to, delivered_on, entered_by) values ($1,'2027-01-01','2027-06-30','2026-12-30',$2)`, [O.city, P.sched]);
  await q(`insert into fs.owner_rules (owner_id, rule, from_day, said) values ($1,'nothing_after','2027-05-27','City: nothing reservable from Fri May 28')`, [O.city]);
  ok('owner last date: May 25 offered, Jun 1 not', (await ot(F.ay1, '2027-05-25')).length > 0 && (await ot(F.ay1, '2027-06-01')).length === 0);
  // "Propose from sizes" is retired by 207 (owner, Dec 11): divisions are recommended from the sizes on every read
  // and a stored cell is a person's choice. Its four checks now check that it refuses and what replaced it; then the
  // fixture stores the cells the design's propose made, so every later check runs on the design's own state.
  const pe = await err(`select fs.propose_fits($1)`, [S]);
  ok('propose from sizes is retired (207): it refuses', /not_used/.test(pe || ''), pe);
  ok('propose from sizes is retired (207): it writes no cell', Number(await val(`select count(*) from fs.field_fits`)) === 0);
  const rec = Object.fromEntries((await q(`select f.key, c.rec from fs.fit_cells($1) c join fs.fields f on f.id = c.field_id`, [S])).map(r => [r.key, r.rec]));
  ok('what replaced it: games only where size fits and use allows; an unknown base size gets nothing until it is filled in',
    rec.mle === 'both' && rec.mlw === 'p' && rec.lj === null && rec.ay1 === 'both' && rec.gz === null, JSON.stringify(rec));
  ok('what replaced it stores nothing', Number(await val(`select count(*) from fs.field_fits`)) === 0);
  await q(`insert into fs.field_fits (field_id, division_id, practice, games, confirmed)
    select f.id, $1, true, f.key in ('mle','ay1'), false from fs.fields f where f.key in ('mle','mlw','lj','ay1','gz')`, [D]);

  // ---------- booking on top ----------
  const book = async (tok, team, field, day, start, weekly, now) => one(`select fs_api.book_practice($1,$2,$3,$4,$5,$6,$7,$8) r`, [tok, U(), team, field, day, start, weekly, now]);
  const b1 = (await book('tok-coachA', T.bears, F.mle, '2027-04-13', '17:30', true, '2027-03-10 12:00')).r;
  ok('weekly booking lands on the three held Tuesdays', JSON.stringify(b1.booked) === JSON.stringify(['2027-04-13','2027-04-20','2027-04-27']), JSON.stringify(b1));
  const bt = (await book('tok-coachA', T.bears, F.gz, '2027-05-25', '17:00', false, '2027-03-10 12:00')).r;
  ok('a coach can book time still To confirm (the calendar guard reads the same rule)', JSON.stringify(bt.booked) === JSON.stringify(['2027-05-25']), JSON.stringify(bt));
  ok('a practice cannot sit on What-if time', (await err(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, team_id) values ($1,$2,'2027-06-01','17:00','18:30','practice',$3)`, [S, F.gz, T.cubs]))?.includes('no_field_time'));
  await book('tok-coachB', T.cubs, F.mlw, '2027-04-13', '17:30', false, '2027-03-10 12:00');
  const G = await val(`insert into fs.games (season_id, division_id, home_team_id, away_team_id, status) values ($1,$2,$3,$4,'posted') returning id`, [S, D, T.bears, T.cubs]);
  await q(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, game_id) values ($1,$2,'2027-04-17','09:00','11:00','game',$3)`, [S, F.mlw, G]);
  await q(`select fs.take_spot($1,1,$2,$3)`, [G, P.ump, P.sched]);

  // ---------- site page and codes ----------
  await q(`insert into fs.lock_codes (site_id, label, code) values ($1,'Gate, north lot','1234')`, [SI.maple]);
  await q(`insert into fs.lock_codes (site_id, label, kind, held_by) values ($1,'Shed','key','Hook in the snack shack')`, [SI.maple]);
  ok('a keyed lock must say where the key is', (await err(`insert into fs.lock_codes (site_id, label, kind) values ($1,'Shed 2','key')`, [SI.maple])) !== null);
  const sp = async (tok, site = SI.maple, now = '2027-04-12 12:00') => one(`select fs_api.site_page($1,$2,$3) r`, [tok, site, now]);
  ok('a coach booked at the site sees Show code', (await sp('tok-coachA')).r.actions.includes('show_codes'));
  ok('umpire does not see Show code', !(await sp('tok-ump')).r.actions.includes('show_codes'));
  ok('viewer reads the site but cannot report', !(await sp('tok-viewer')).r.actions.includes('report'));
  ok('stranger refused the site page', (await err(`select fs_api.site_page('tok-stranger',$1)`, [SI.maple]))?.includes('not_allowed'));
  ok('umpire refused codes', (await err(`select fs_api.show_codes('tok-ump',$1)`, [SI.maple]))?.includes('not_allowed'));
  ok('viewer refused codes', (await err(`select fs_api.show_codes('tok-viewer',$1)`, [SI.maple]))?.includes('not_allowed'));
  const codes = (await one(`select fs_api.show_codes('tok-coachA',$1,'2027-04-12 12:00') r`, [SI.maple])).r;
  ok('coach gets the code and where the key is, and the showing is logged', codes.codes.find(c => c.label === 'Gate, north lot').code === '1234'
     && codes.codes.find(c => c.label === 'Shed').key_at === 'Hook in the snack shack'
     && Number(await val(`select count(*) from fs.log where action='codes_shown' and person_id=$1`, [P.coachA])) === 1);
  await q(`insert into fs.lock_codes (site_id, label, code) values ($1,'Gate','4321')`, [SI.ay]);
  ok('a coach not booked at a site: no Show code there, and its codes are refused', !(await sp('tok-coachA', SI.ay)).r.actions.includes('show_codes')
     && (await err(`select fs_api.show_codes('tok-coachA',$1,'2027-04-12 12:00')`, [SI.ay]))?.includes('not_allowed'));
  ok('a booking earlier this week still counts', (await err(`select fs_api.show_codes('tok-coachA',$1,'2027-04-29 12:00')`, [SI.maple])) === null);
  ok('once the last booking there is in a past week, the codes are refused', (await err(`select fs_api.show_codes('tok-coachA',$1,'2027-05-03 12:00')`, [SI.maple]))?.includes('not_allowed'));
  ok('the fields crew sees codes at any site', (await err(`select fs_api.show_codes('tok-asst',$1,'2027-04-12 12:00')`, [SI.ay])) === null);
  const spCoach = (await sp('tok-coachA')).r, spUmp = (await sp('tok-ump')).r, spView = (await sp('tok-viewer')).r;
  ok('coach side: no owner, insurance or request status on the site page (coach and umpire)', [spCoach, spUmp].every(x => !('owner' in x.site) && !('insurance' in x.site) && x.fields.every(f => !('requests' in f))), JSON.stringify(spCoach.site));
  ok("board side: a viewer sees the owner, insurance and each field's request status", spView.site.owner === 'Sumner-Bonney Lake School District' && spView.site.insurance?.needed === true
     && spView.fields.every(f => Array.isArray(f.requests) && f.requests.includes('approved')), JSON.stringify(spView));
  ok('service role cannot read the codes table directly', !(await val(`select has_table_privilege('${R}','fs.lock_codes','select')`)));

  // ---------- reports ----------
  const report = async (tok, req, kind, field, note, same = null, now = null) => one(`select fs_api.report_problem($1,$2,$3,$4,null,$5,$6,$7) r`, [tok, req, kind, field, note, same, now]);
  ok('stranger cannot report', (await err(`select fs_api.report_problem('tok-stranger',$1,'safety',$2)`, [U(), F.mle]))?.includes('not_allowed'));
  const req1 = U();
  const rep1 = (await report('tok-ump', req1, 'cannot_play', F.mle, 'Standing water at home plate')).r;
  ok('report subject made from kind and field', (await val(`select subject from fs.issues where id=$1`, [rep1.issue])) === "Can't play: Maple Lawn East");
  ok("can't play: crew and Fields mailbox by email and alert (lead is the Fields mailbox, so one copy)", (await outboxCount(`dedupe_key=$1`, ['issue:' + rep1.issue + ':filed'])) === 4,
     String(await outboxCount(`dedupe_key=$1`, ['issue:' + rep1.issue + ':filed'])));
  ok('field report messages carry no season', (await outboxCount(`dedupe_key=$1 and season_id is not null`, ['issue:' + rep1.issue + ':filed'])) === 0);
  ok("can't play shows the on-call number", rep1.call === '253-555-0101');
  const rep1b = (await report('tok-ump', req1, 'cannot_play', F.mle, 'Standing water at home plate')).r;
  ok('a repeated tap returns the first report and files nothing new', rep1b.issue === rep1.issue && Number(await val(`select count(*) from fs.issues`)) === 1);
  const claimed1 = await val(`select fs_api.claim_messages(200)`);
  const toAsst = claimed1.find(m => m.kind === 'field_problem_urgent' && m.channel === 'email' && m.to === 'asst@x.org');
  ok('season in setup: the crew alert still reaches the real crew member, not test mode', !!toAsst && !toAsst.would_go_to, JSON.stringify(claimed1.filter(m => m.kind === 'field_problem_urgent')));
  const before = await outboxCount('true');
  const same = (await report('tok-coachB', U(), 'cannot_play', F.mle, 'still wet', rep1.issue)).r;
  ok('"Same thing?" adds to the open report, no second report or alert', same.same === true && (await outboxCount('true')) === before && Number(await val(`select count(*) from fs.issue_events where what='me_too'`)) === 1);
  const rep2 = (await report('tok-teen', U(), 'safety', F.mlw, 'Fence post snapped behind 1st')).r;
  ok('safety: the Safety mailbox is added', (await outboxCount(`dedupe_key=$1 and person_id=$2`, ['issue:' + rep2.issue + ':filed', P.safetybox])) === 2);
  const rep3 = (await report('tok-coachA', U(), 'equipment', F.mle, 'No chalk')).r;
  ok('equipment on a field not in use: email only, no alert', (await outboxCount(`dedupe_key=$1 and channel='push'`, ['issue:' + rep3.issue + ':filed'])) === 0 && (await outboxCount(`dedupe_key=$1`, ['issue:' + rep3.issue + ':filed'])) === 2);
  ok('equipment kind can be switched off; safety kind cannot', !(await val(`select always from fs.message_kinds where kind='field_problem'`)) && (await val(`select always from fs.message_kinds where kind='field_problem_urgent'`)));
  ok('a report with no kind is refused', (await err(`select fs_api.report_problem('tok-coachA',$1,'mud',$2)`, [U(), F.mle]))?.includes('pick_a_kind'));
  const rep4 = (await report('tok-asst', U(), 'cannot_play', F.mlw, 'Gate chained shut', rep1.issue)).r;
  ok('"Same thing?" does not merge a report on another field at the same site', !rep4.same && rep4.issue !== rep1.issue);

  // ---------- working a report ----------
  const work = async (tok, issue, action, note = null, to = null) => one(`select fs_api.work_issue($1,$2,$3,$4,$5,$6) r`, [tok, U(), issue, action, note, to]);
  ok('a coach cannot work a report', (await err(`select fs_api.work_issue('tok-coachA',$1,$2,'take')`, [U(), rep1.issue]))?.includes('not_allowed'));
  await work('tok-asst', rep1.issue, 'take');
  const st1 = await one(`select status, assigned_to from fs.issues where id=$1`, [rep1.issue]);
  ok("I'll take it: in progress, assigned", st1.status === 'in_progress' && st1.assigned_to === P.asst);
  await work('tok-asst', rep1.issue, 'reply', 'Pump is in the Lakeridge job box. Coming at 6:15.');
  ok('a reply reaches the reporter', (await outboxCount(`kind='report_answered' and person_id=$1`, [P.ump])) === 1);
  ok('"Not ours" needs a line the reporter reads', (await err(`select fs_api.work_issue('tok-asst',$1,$2,'not_ours')`, [U(), rep3.issue]))?.includes('say_why'));
  await work('tok-lead', rep1.issue, 'fixed', 'Pumped and dried, playable.');
  const st2 = await one(`select status, resolved_at is not null r, response from fs.issues where id=$1`, [rep1.issue]);
  ok('Fixed: resolved with the reply, reporter told again', st2.status === 'resolved' && st2.r && (await outboxCount(`kind='report_answered' and person_id=$1`, [P.ump])) === 2);
  const takeFixed = await err(`select fs_api.work_issue('tok-asst',$1,$2,'take')`, [U(), rep1.issue]);
  ok("\"I'll take it\" on a fixed report is refused in words, not by a broken check", takeFixed?.includes('not_open'), takeFixed);
  await work('tok-lead', rep3.issue, 'assign', null, P.asst);
  ok('Assign tells the crew member', (await outboxCount(`dedupe_key=$1`, ['issue:' + rep3.issue + ':assigned:' + P.asst])) === 1);
  ok('cannot assign to a coach', (await err(`select fs_api.work_issue('tok-lead',$1,$2,'assign',null,$3)`, [U(), rep3.issue, P.coachA]))?.includes('not_crew'));
  ok("\"Owner's job\" needs a line the reporter reads", (await err(`select fs_api.work_issue('tok-lead',$1,$2,'owner_job')`, [U(), rep4.issue]))?.includes('say_who'));
  await work('tok-lead', rep4.issue, 'owner_job', 'Told the district building approver Tue');
  const st4 = await one(`select status, with_owner_on is not null w from fs.issues where id=$1`, [rep4.issue]);
  ok("\"Owner's job\": stays in progress, marked with the owner, reporter told", st4.status === 'in_progress' && st4.w && (await outboxCount(`kind='report_answered' and person_id=$1`, [P.asst])) === 1);

  // ---------- who sees which problems ----------
  const probs = async tok => (await sp(tok)).r.problems;
  const coachBsees = await probs('tok-coachB');
  ok('a coach does not see an unchecked report from someone else', !coachBsees.some(p => p.ref === rep3.ref) && !coachBsees.some(p => p.ref === rep2.ref), JSON.stringify(coachBsees));
  ok('a coach sees their own report', (await probs('tok-coachA')).some(p => p.ref === rep3.ref));
  ok('a board member who only looks sees every open report', (await probs('tok-viewer')).length === 3);
  const crewSees = await probs('tok-lead');
  ok("the crew sees a teen reporter as first name and (Umpire)", crewSees.find(p => p.ref === rep2.ref)?.by === 'teen (Umpire)', JSON.stringify(crewSees));

  // ---------- close, extend, reopen ----------
  const prev = async (tok, field, from, to = null) => one(`select fs_api.close_field($1,$2,$3,'Fence post snapped',$4,$5,null,null,true) r`, [tok, U(), field, from, to]);
  ok('a coach cannot close a field', (await err(`select fs_api.close_field('tok-coachA',$1,$2,'x','2027-04-13 12:00',null,null,null,true)`, [U(), F.mle]))?.includes('not_allowed'));
  const pv = (await prev('tok-lead', F.mlw, '2027-04-13 12:00')).r;
  ok('the count before "until reopened": tonight and tomorrow only (1 practice, no game)', pv.practices === 1 && pv.games === 0 && pv.through === '2027-04-14', JSON.stringify(pv));
  const pv2 = (await prev('tok-lead', F.mlw, '2027-04-13 12:00', '2027-04-17')).r;
  ok('the count to a date: 1 practice, 1 game, 1 umpire, 2 coaches', pv2.practices === 1 && pv2.games === 1 && pv2.umpires === 1 && pv2.coaches === 2, JSON.stringify(pv2));
  ok('the count changes nothing', Number(await val(`select count(*) from fs.closures`)) === 0);
  const cl = (await one(`select fs_api.close_field('tok-lead',$1,$2,'Fence post snapped behind 1st base','2027-04-13 12:00',null,$3) r`, [U(), F.mlw, rep2.issue])).r;
  ok('until reopened: the practice tonight comes off, the game on Saturday does not', cl.practices === 1 && cl.games === 0, JSON.stringify(cl));
  ok('until reopened writes tonight and tomorrow (2 closure rows), not the season', Number(await val(`select count(*) from fs.calendar where closure_id=$1 and state='live'`, [cl.closure])) === 2);
  ok('a second close on a field already closed is refused', (await err(`select fs_api.close_field('tok-asst',$1,$2,'Backstop netting down','2027-04-14 09:00')`, [U(), F.mlw]))?.includes('already_closed'));
  ok('coach of the practice told once per channel', (await outboxCount(`kind='practice_taken' and person_id=$1`, [P.coachB])) === 2);
  ok('the reporter hears the field is closed', (await outboxCount(`kind='report_answered' and person_id=$1`, [P.teen])) === 1);
  ok('closure messages wait 2 minutes for Undo', (await outboxCount(`batch_id=$1 and send_after < now() + interval '100 seconds'`, [cl.batch])) === 0);
  for (const d of ['2027-04-13', '2027-04-14', '2027-04-15']) await q(`select fs.extend_closures($1)`, [d]);
  ok('each evening adds the day after tomorrow: closed through Sat Apr 17 by Thu evening', (await val(`select closed_through::text from fs.closures where id=$1`, [cl.closure])) === '2027-04-17');
  ok('running the evening job twice adds nothing', Number(await val(`select fs.extend_closures('2027-04-15')`)) === 0);
  ok('the game is postponed when its day is reached, with a trail line', (await one(`select status, trail from fs.games where id=$1`, [G])).trail?.includes('Field closed Sat Apr 17'));
  ok('the umpire assignment is ended, not deleted', (await val(`select state from fs.assignments where game_id=$1`, [G])) === 'off');
  ok('both coaches of the game told', (await outboxCount(`kind='game_changed'`)) === 4);
  ok('the umpire told, the umpire lead gets one summary', (await outboxCount(`kind='umpire_off' and person_id=$1`, [P.ump])) === 2 && (await outboxCount(`kind='umpire_summary' and person_id=$1`, [P.umplead])) === 1);
  ok("an evening's extension sends at once (no Undo to wait for)", (await outboxCount(`kind='game_changed' and send_after > now() + interval '10 seconds'`)) === 0);
  ok('closed time leaves the Book list', (await ot(F.mlw, '2027-04-17')).length === 0);
  ok('a raw closure row with no order is refused', (await err(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, title) values ($1,$2,'2027-04-20','00:00','23:00','closure','x')`, [S, F.lj])) !== null);
  // a closure laid over an existing rain closure
  await one(`select fs_api.close_field('tok-sched',$1,$2,'Rain','2027-04-13 12:00','2027-04-13',null,'rain') r`, [U(), F.lj]);
  const cl2 = (await one(`select fs_api.close_field('tok-sched',$1,$2,'Mole holes','2027-04-13 00:00','2027-04-14') r`, [U(), F.lj])).r;
  const pieces = await q(`select day::text, start_time::text s, end_time::text e from fs.calendar where closure_id=$1 order by day, start_time`, [cl2.closure]);
  ok('a closure over a rain closure fills only the gaps', pieces.length === 2 && pieces[0].e === '12:00:00' && pieces[1].s === '00:00:00', JSON.stringify(pieces));
  // a dated close on Maple Lawn East, where the Bears hold three Tuesdays
  const cl3 = (await one(`select fs_api.close_field('tok-lead',$1,$2,'Backstop netting down','2027-04-13 12:00','2027-04-30') r`, [U(), F.mle])).r;
  ok('a dated close: weekly practice loses all three dates, one message per channel', cl3.practices === 3 && (await outboxCount(`kind='practice_taken' and person_id=$1`, [P.coachA])) === 2, JSON.stringify(cl3));
  const ro = (await one(`select fs_api.reopen_field('tok-lead',$1,$2,'2027-04-19 00:00') r`, [U(), cl3.closure])).r;
  ok('reopen ends the rows from that day on, keeps the days before', Number(await val(`select count(*) from fs.calendar where closure_id=$1 and state='live'`, [cl3.closure])) === 6);
  const msg = await one(`select payload from fs.outbox where kind='field_reopened' and person_id=$1 and channel='email'`, [P.coachA]);
  ok('the coach who lost dates still ahead hears, with only those dates', msg && JSON.stringify(msg.payload.days) === JSON.stringify(['2027-04-20','2027-04-27']), JSON.stringify(msg));
  ok('reopened time is offered again', (await ot(F.mle, '2027-04-20')).length === 2);
  ok('cannot reopen twice', (await err(`select fs_api.reopen_field('tok-lead',$1,$2)`, [U(), cl3.closure]))?.includes('already_open'));
  await one(`select fs_api.reopen_field('tok-lead',$1,$2,'2027-04-19 00:00',true) r`, [U(), cl.closure]);
  ok('Reopen with Fixed resolves the report and tells the reporter', (await val(`select status from fs.issues where id=$1`, [rep2.issue])) === 'resolved' && (await outboxCount(`kind='report_answered' and person_id=$1`, [P.teen])) === 2);
  ok('a reopened order stops growing', Number(await val(`select fs.extend_closures('2027-04-18')`)) === 0);
  const claimed2 = await val(`select fs_api.claim_messages(200)`);
  const toTeen = claimed2.find(m => m.kind === 'report_answered' && m.to === 'parent@x.org');
  ok("season in setup: a teen reporter's answer reaches the parent", !!toTeen && !toTeen.would_go_to, JSON.stringify(claimed2.filter(m => m.kind === 'report_answered')));
  await one(`select fs_api.reopen_field('tok-sched',$1,$2,'2027-04-14 10:00') r`, [U(), cl2.closure]);
  ok('reopen in the middle of a day cuts that day back to the minute', (await val(`select end_time::text from fs.calendar where closure_id=$1 and day='2027-04-14' and state='live'`, [cl2.closure])) === '10:00:00');
  const jan = await err(`select fs_api.close_field('tok-lead',$1,$2,'Winter Warm Up','2027-01-23 08:00','2027-01-23')`, [U(), F.lj]);
  ok('a field can be closed before the season starts (Jan 23 dry run)', jan === null && Number(await val(`select count(*) from fs.calendar where field_id=$1 and day='2027-01-23' and kind='closure'`, [F.lj])) === 1, jan);

  // ---------- Undo of a close ----------
  await q(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, team_id) values ($1,$2,'2027-05-25','17:00','18:30','practice',$3)`, [S, F.ay1, T.cubs]);
  const G2 = await val(`insert into fs.games (season_id, division_id, home_team_id, away_team_id, status, trail) values ($1,$2,$3,$4,'posted','Moved Tue.') returning id`, [S, D, T.bears, T.cubs]);
  await q(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, game_id) values ($1,$2,'2027-06-01','17:00','19:00','game',$3)`, [S, F.ay1, G2]);
  await q(`select fs.take_spot($1,1,$2,$3)`, [G2, P.ump, P.sched]);
  const rep5 = (await report('tok-lead', U(), 'cannot_play', F.ay1, 'Lights pole down')).r;
  const cl5 = (await one(`select fs_api.close_field('tok-lead',$1,$2,'Light pole down','2027-05-25 08:00','2027-06-01',$3) r`, [U(), F.ay1, rep5.issue])).r;
  ok('close before Undo: practice, game and umpire come off', cl5.practices === 1 && cl5.games === 1 && cl5.umpires === 1, JSON.stringify(cl5));
  const un = await val(`select fs.undo_closure($1,$2)`, [cl5.batch, P.lead]);
  const g2 = await one(`select status, trail from fs.games where id=$1`, [G2]);
  ok('Undo: the game is posted again with its old trail', g2.status === 'posted' && g2.trail === 'Moved Tue.', JSON.stringify(g2));
  ok('Undo: the practice and the game are back on the calendar', Number(await val(`select count(*) from fs.calendar where field_id=$1 and kind in ('practice','game') and state='live'`, [F.ay1])) === 2);
  ok('Undo: the umpire is back on', (await val(`select state from fs.assignments where game_id=$1`, [G2])) === 'on');
  ok('Undo: the order is undone, its rows ended, the report unlinked', (await val(`select undone_at is not null from fs.closures where id=$1`, [cl5.closure]))
     && Number(await val(`select count(*) from fs.calendar where closure_id=$1 and state='live'`, [cl5.closure])) === 0
     && (await val(`select closure_id from fs.issues where id=$1`, [rep5.issue])) === null);
  ok('Undo: unsent messages are dropped', (await outboxCount(`batch_id=$1 and state='queued'`, [cl5.batch])) === 0 && (await outboxCount(`batch_id=$1 and state='skipped'`, [cl5.batch])) > 0);
  ok('after Undo the field can be closed again', (await err(`select fs_api.close_field('tok-lead',$1,$2,'x','2027-05-25 08:00','2027-05-25',null,null,true)`, [U(), F.ay1])) === null);

  // ---------- rain out over a whole site: one call, one batch ----------
  await q(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, team_id) values ($1,$2,'2027-04-27','17:00','18:30','practice',$3)`, [S, F.mle, T.cubs]);
  await q(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, team_id) values ($1,$2,'2027-04-27','17:00','18:30','practice',$3)`, [S, F.mlw, T.bears]);
  const rain = await err(`select fs_api.close_field('tok-lead',$1,$2,'Wet field','2027-04-27 08:00','2027-04-27',null,'rain',false,null,true)`, [U(), F.mle]);
  ok('rain out of two fields in one call does not fail', rain === null, rain);
  const rb = await val(`select batch_id from fs.closures where why='rain' and from_day='2027-04-27' limit 1`);
  ok('rain out: one batch, one order per field, both practices off with reason rain',
     Number(await val(`select count(*) from fs.closures where batch_id=$1`, [rb])) === 2
     && Number(await val(`select count(*) from fs.calendar where batch_id=$1 and kind='practice' and off_why='rain'`, [rb])) === 2);
  ok('rain out: each coach told once per channel', (await outboxCount(`kind='practice_taken' and batch_id=$1 and person_id=$2`, [rb, P.coachA])) === 2 && (await outboxCount(`kind='practice_taken' and batch_id=$1 and person_id=$2`, [rb, P.coachB])) === 2);
  ok('cancel list "Rained out" reads the reason code, not the title', (await val(`select rained_out from fs.cancel_list where field='East' and day='2027-04-27'`)) === true);

  // ---------- warn teams and reports on a field in use ----------
  await book('tok-coachB', T.cubs, F.mle, '2027-04-20', '17:30', false, '2027-04-18 12:00');
  const G3 = await val(`insert into fs.games (season_id, division_id, home_team_id, away_team_id, status) values ($1,$2,$3,$4,'posted') returning id`, [S, D, T.bears, T.cubs]);
  await q(`insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, game_id) values ($1,$2,'2027-04-22','17:00','19:00','game',$3)`, [S, F.mle, G3]);
  await q(`select fs.take_spot($1,1,$2,$3)`, [G3, P.ump, P.sched]);
  const w = (await one(`select fs_api.warn_teams('tok-lead',$1,$2,'Holes in left field, roped off. The field is open.','2027-04-18 12:00') r`, [U(), rep3.issue])).r;
  ok('Warn teams reaches the coaches booked there this week and the umpire on the game', w.messages === 6 && (await outboxCount(`kind='field_warning' and person_id=$1`, [P.ump])) === 2, JSON.stringify(w));
  ok('once warned, other coaches see the known problem', (await probs('tok-coachB')).some(p => p.ref === rep3.ref));
  const rep6 = (await report('tok-coachB', U(), 'equipment', F.mle, 'No base at second', null, '2027-04-20 16:30')).r;
  ok('equipment report on a field in use within 2 hours: alert to the crew and the Call button', rep6.call === '253-555-0101' && (await outboxCount(`dedupe_key=$1 and channel='push' and kind='field_problem_urgent'`, ['issue:' + rep6.issue + ':filed'])) === 2);

  // ---------- photos ----------
  const ticket = (tok, bytes, issue, field) => `select fs_api.photo_ticket('${tok}','${U()}',${bytes},${issue ? `'${issue}'` : 'null'},${field ? `'${field}'` : 'null'})`;
  ok('someone who said "Same thing" can add a photo', (await err(ticket('tok-coachB', 300000, rep1.issue, null))) === null);
  for (let i = 0; i < 2; i++) await q(ticket('tok-ump', 300000, rep1.issue, null));
  ok('a fourth photo on a report is refused', (await err(ticket('tok-ump', 300000, rep1.issue, null)))?.includes('photo_limit'));
  ok("someone else's report: no photo", (await err(ticket('tok-coachA', 300000, rep1.issue, null)))?.includes('not_allowed'));
  ok('a photo over 700 KB is refused', (await err(ticket('tok-lead', 800000, null, F.mle)))?.includes('photo_too_big'));
  ok('a coach cannot add a field record photo', (await err(ticket('tok-coachA', 300000, null, F.mle)))?.includes('not_allowed'));
  const ph = (await one(ticket('tok-lead', 300000, null, F.mle) + ' r')).r;
  await q(`select fs_api.photo_ready('tok-lead',$1)`, [ph.photo]);
  ok('photo ticket then ready', (await val(`select state from fs.photos where id=$1`, [ph.photo])) === 'ready');

  // ---------- prep ----------
  const item = await val(`insert into fs.prep_items (label) values ('Bases and plugs in the box') returning id`);
  const item2 = await val(`insert into fs.prep_items (label, applies_to) values ('Holes and lips raked out','dirt') returning id`);
  await val(`insert into fs.prep_items (label, applies_to) values ('Job box locked','job_box') returning id`);
  ok('a coach cannot tick prep', (await err(`select fs_api.prep_check('tok-coachA',$1,$2,$3,'done')`, [U(), F.mle, item]))?.includes('not_allowed'));
  const pc = (await one(`select fs_api.prep_check('tok-lead',$1,$2,$3,'problem') r`, [U(), F.mle, item])).r;
  ok('a prep Problem opens a report on the crew list', pc.issue && (await val(`select subject from fs.issues where id=$1`, [pc.issue])) === 'Equipment: Maple Lawn East');
  const ag = (await one(`select fs_api.prep_check('tok-lead',$1,$2,null,'done') r`, [U(), F.mle])).r;
  const pcs = Object.fromEntries((await q(`select i.label, c.state from fs.prep_checks c join fs.prep_items i on i.id=c.item_id where c.field_id=$1`, [F.mle])).map(r => [r.label, r.state]));
  ok('"All good" ticks what fits and is not ticked, and leaves the Problem alone', ag.ticked === 1 && pcs['Holes and lips raked out'] === 'done' && pcs['Bases and plugs in the box'] === 'problem' && !('Job box locked' in pcs), JSON.stringify(pcs));
  await one(`select fs_api.prep_check('tok-lead',$1,$2,$3,'done') r`, [U(), F.mle, item]);
  ok('ticking Done later keeps the link to the report', (await one(`select state, issue_id from fs.prep_checks where field_id=$1 and item_id=$2`, [F.mle, item])).issue_id === pc.issue);

  // ---------- timed notes ----------
  await q(`update fs.issues set made_at = now() - interval '3 hours', status='open', assigned_to=null, resolved_at=null where id=$1`, [rep2.issue]);
  ok('safety report waiting 2 hours: every Scheduler, email and alert', Number(await val(`select fs.safety_waiting()`)) === 2);
  ok('and only once, with no season', Number(await val(`select fs.safety_waiting()`)) === 0 && (await outboxCount(`kind='safety_waiting' and season_id is not null`)) === 0);
  ok('insurance: 30 days before the city certificate runs out, the Scheduler is told', Number(await val(`select fs.insurance_due('2027-05-31')`)) === 1);
  ok('insurance: nothing on a quiet day', Number(await val(`select fs.insurance_due('2027-05-30')`)) === 0);
  await q(`insert into fs.insurance_certs (owner_id, covers_from, covers_to, delivered_on, entered_by) values ($1,'2027-07-01','2027-12-31','2027-05-01',$2)`, [O.city, P.sched]);
  ok("insurance: next year's certificate entered early stops the reminder", Number(await val(`select fs.insurance_due('2027-06-23')`)) === 0 && (await val(`select fs.covered_to($1,'2027-06-23')::text`, [O.city])) === '2027-12-31');
  const fsw = Number(await val(`select fs.status_warnings('2027-04-19')`));
  const fsp = await val(`select payload from fs.outbox where kind='field_status' and person_id=$1`, [P.sched]);
  ok('field status email on a Monday: the Scheduler, one line per owner, with what is booked under a warning', fsw === 1 && fsp?.owners?.length === 1
     && fsp.owners[0].owner === 'Lake Jane Estates HOA' && fsp.owners[0].not_agreed === true && fsp.owners[0].practices === 1, JSON.stringify(fsp));
  ok('field status email: once a day, and not on a quiet Wednesday', Number(await val(`select fs.status_warnings('2027-04-19')`)) === 0 && Number(await val(`select fs.status_warnings('2027-04-21')`)) === 0);

  // ---------- cancel list ----------
  const cr = await one(`select not_covered, give_back_by::text from fs.cancel_list where field = 'West' and day='2027-04-17'`);
  ok('cancel list row has the new column', cr && cr.not_covered === false, JSON.stringify(cr));
  await q(`update fs.insurance_certs set delivered_on=null where id=$1`, [C]);
  ok('cancel list marks time with no certificate', (await val(`select not_covered from fs.cancel_list where field = 'West' and day='2027-04-17'`)) === true);
  await q(`update fs.insurance_certs set delivered_on='2026-12-20' where id=$1`, [C]);
  await q(`insert into fs.owner_rules (owner_id, rule, days, said) values ($1,'cancel_notice',5,'Test: 5 business days')`, [O.district]);
  ok("the owner's notice rule sets the give back date", (await val(`select give_back_by::text from fs.cancel_list where field='West' and day='2027-04-17'`)) === '2027-04-12');

  // ---------- rights ----------
  const rights = await one(`select has_schema_privilege('anon','fs_api','usage') a, has_function_privilege('anon','fs_api.report_problem(text,uuid,text,uuid,uuid,text,uuid,timestamp)','execute') b,
    has_function_privilege('${R}','fs_api.report_problem(text,uuid,text,uuid,uuid,text,uuid,timestamp)','execute') c, has_function_privilege('anon','fs_api.claim_messages(int)','execute') d,
    has_table_privilege('${R}','fs.issues','select') e`);
  ok('rights: public key has nothing; master key runs fs_api only', !rights.a && !rights.b && rights.c && !rights.d && !rights.e, JSON.stringify(rights));
  ok('a check on issues: a field problem needs a site', (await err(`insert into fs.issues (category, kind, subject, reported_by, reported_as) values ('field_issue','safety','x',$1,'coach')`, [P.coachA])) !== null);
  ok('a check on issues: only field problems carry a kind', (await err(`insert into fs.issues (category, kind, site_id, subject, reported_by, reported_as) values ('gear','safety',$2,'x',$1,'coach')`, [P.coachA, SI.maple])) !== null);
  ok('one crew member on call at a time', (await err(`update fs.roles set on_call=true where person_id=$1 and role='fields_crew'`, [P.asst])) !== null);

}

await run('hosted');
await run('plain');

// The base design's own 59 checks (design-draft.md section 3, "What was checked") exist only as prose. They are
// written as tests first in January's booking slice; until then they are listed here, not counted as passed.
for (const group of ['the field rule (overlap, game on a practice, outside held time)', 'booking (session, team, opening, second coach, repeated tap)',
  'the equal share and the leftover clock', 'the clock change (15 Tuesdays at 5:00 PM)', 'held time (start cancelling, put back, the cancel list, give back date)',
  'drafts (over practices, two drafts, one team twice, hidden open time)', 'posting a division (3 games, lost dates, one message, coach refused)',
  'one place at a time (team, umpire, back to back, one spot)', 'nothing to re-cut (two 150 minute games off, Undo of a batch)',
  'messages (no double queue, two worker runs, test mode, parent copy)']) {
  rep.pending(`base design section 3: ${group}`, 'January, booking slice');
}
rep.done();
