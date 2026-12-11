// The board side (fs/db/201 to 203): Status lines, the field list, the owners board, the needs list, the edit forms
// and every edit, by role. A made-up league in the real league's shape; no real name, address or number.
import { freshDb, reporter, API_ROLE, U } from './lib.mjs';

const rep = reporter('board');
const ok = rep.ok;
const { q, one, val, err } = await freshDb({ layout: 'hosted' });
const NOW = '2026-12-13 10:00';                                 // Sun Dec 13, the day P1 lands

// ---------- a made-up league ----------
await q(`insert into fs.league values (true,'BLS Little League','BLSLL','America/Los_Angeles','blslittleleague.org','scheduler@blslittleleague.org')`);
const S = await val(`insert into fs.seasons (name, first_day, last_day, status) values ('Spring 2027','2027-02-15','2027-06-26','setup') returning id`);
const D = await val(`insert into fs.divisions (season_id, name, sport) values ($1,'Majors','baseball') returning id`, [S]);
const P = {}, T = {};
for (const k of ['sched', 'crew', 'crew2', 'viewer', 'umplead', 'coach', 'ump', 'stranger']) {
  P[k] = await val(`insert into fs.people (name, email) values ($1,$2) returning id`, [k[0].toUpperCase() + k.slice(1) + ' Person', k + '@example.org']);
  T[k] = await val(`select fs.new_session($1)`, [P[k]]);
}
await q(`insert into fs.roles (person_id, role) values ($1,'scheduler'),($2,'fields_crew'),($3,'fields_crew'),($4,'viewer'),($5,'umpire_lead')`,
  [P.sched, P.crew, P.crew2, P.viewer, P.umplead]);
const team = await val(`insert into fs.teams (season_id, division_id, name) values ($1,$2,'Bears') returning id`, [S, D]);
await q(`insert into fs.team_coaches (team_id, person_id) values ($1,$2)`, [team, P.coach]);
await q(`insert into fs.umpires (person_id, cleared_on) values ($1,'2027-01-01')`, [P.ump]);

const owner = (name, kind, needs, confirmedRule, confirmed = true) => val(
  `insert into fs.owners (name, kind, needs_insurance, insurance_rule_confirmed, confirmed) values ($1,$2,$3,$4,$5) returning id`,
  [name, kind, needs, confirmedRule, confirmed]);
const O = {
  district: await owner('Test School District', 'school_district', true, true),
  city: await owner('Test City', 'city', true, false),
  lions: await owner('Test Lions Club', 'club', true, false, false),
  hoa: await owner('Test HOA', 'hoa', false, false),
};
const site = (key, name, short, o, active = true) => val(
  `insert into fs.sites (key, name, short_name, owner_id, active) values ($1,$2,$3,$4,$5) returning id`, [key, name, short, o, active]);
const SI = {
  north: await site('north-el', 'North Elementary', 'North', O.district),
  east: await site('east-ms', 'East Middle School', 'East MS', O.district),
  old: await site('old-el', 'Old Elementary', 'Old', O.district, false),
  river: await site('river-park', 'River Park', 'River', O.city),
  lions: await site('lions-park', 'Lions Park', 'Lions', O.lions),
  pond: await site('pond-park', 'Pond Park', 'Pond', O.hoa),
};
await q(`update fs.sites set address = '1 Test Way', address_confirmed = true where id = $1`, [SI.north]);
const field = (key, s, name, base, rubber, extra = {}) => val(
  `insert into fs.fields (key, site_id, name, base_feet, rubber_feet, use, surface, has_lights, lights_confirmed, bases, active)
   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
  [key, s, name, base, rubber, extra.use ?? 'game_practice', extra.surface ?? 'grass_dirt', extra.lights ?? false,
   extra.lightsKnown ?? false, extra.bases ?? 'new_double_first', extra.active ?? true]);
const F = {
  ne: await field('north-east', SI.north, 'East', '{60}', '{46}', { lightsKnown: true }),
  nw: await field('north-west', SI.north, 'West', '{60}', '{35}'),
  e60: await field('east-60', SI.east, '60', '{60}', '{46}', { lights: true }),
  eturf: await field('east-turf', SI.east, 'Turf', null, null, { surface: 'turf', bases: 'unknown' }),
  old: await field('old-field', SI.old, 'Field', null, null, { active: false }),
  r1: await field('river-1', SI.river, '1', '{60}', '{35,46}', { lightsKnown: true }),
  r2: await field('river-2', SI.river, '2', '{60}', '{}', { lightsKnown: true }),
  r3: await field('river-3', SI.river, '3', '{60}', '{}', { surface: 'turf', lights: true, lightsKnown: true }),
  l1: await field('lions-1', SI.lions, '1', '{60,70}', '{46}'),
  pond: await field('pond-field', SI.pond, 'Field', '{}', '{35}', { use: 'practice', bases: 'none' }),
};
const permit = async (key, ownerKind, o, status, ref, fields, extra = {}) => {
  const id = await val(`insert into fs.permits (season_id, key, owner, owner_id, status, request_ref, title, next_step, covers)
                        values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [S, key, ownerKind, o, status, ref, extra.title ?? key, extra.next ?? null, extra.covers ?? null]);
  for (const f of fields) await q(`insert into fs.permit_fields values ($1,$2)`, [id, f]);
  return id;
};
const PM = {
  d1: await permit('district-100', 'district', O.district, 'approved', '100', [F.ne, F.nw], { covers: 'Mon to Fri 5:00 to 8:00, 95 dates, Feb 15 to Jun 25' }),
  d2: await permit('district-101', 'district', O.district, 'approved', '101', [F.e60]),
  d3: await permit('district-102', 'district', O.district, 'asked', '102', [F.eturf]),
  d4: await permit('district-103', 'district', O.district, 'cancelled', '103', [F.old]),
  city: await permit('city-river', 'city', O.city, 'to_confirm', null, [F.r1, F.r2, F.r3]),
  cityEv: await permit('city-river-events', 'city', O.city, 'approved', null, [F.r3], { title: 'River 3 events' }),
  lions: await permit('lions', 'other', O.lions, 'to_confirm', null, [F.l1], { next: 'Contract not settled' }),
  hoa: await permit('hoa', 'other', O.hoa, 'to_confirm', null, [F.pond]),
};
await q(`insert into fs.owner_rules (owner_id, rule, from_day, to_day, said) values ($1,'request_window','2027-01-01','2027-01-31','Requests Jan 1 to 31 only')`, [O.city]);
await q(`insert into fs.owner_rules (owner_id, rule, from_day, said) values ($1,'nothing_after','2027-05-27','Nothing reservable from Fri May 28')`, [O.city]);
await q(`insert into fs.insurance_certs (key, owner_id, covers_from, covers_to, delivered_on, entered_by) values ('district-2026',$1,'2026-01-01','2027-01-01','2026-01-05',$2)`, [O.district, P.sched]);
const POL = {
  y26: await val(`insert into fs.insurance_policies (key, year, policy_ref, covers_from, covers_to, status) values ('p26',2026,'TEST-2026-1','2026-01-01','2027-01-01','approved') returning id`),
  y27: await val(`insert into fs.insurance_policies (key, year, policy_ref, covers_from, covers_to, status, source) values ('p27',2027,'TEST-2027-1','2027-01-01','2028-01-01','approved','Data Center, made up') returning id`),
};
const name = (pol, legal, o, status) => val(`insert into fs.insured_names (policy_id, legal_name, owner_id, status) values ($1,$2,$3,$4) returning id`, [pol, legal, o, status]);
const N = {
  d26: await name(POL.y26, 'Test School District Ballfields', O.district, 'approved'),
  c26: await name(POL.y26, 'Test City Parks', O.city, 'approved'),
  u26: await name(POL.y26, 'Unmatched Sports Center', null, 'approved'),
  d27: await name(POL.y27, 'Test School District Ballfields', O.district, 'to_decide'),
  c27: await name(POL.y27, 'Test City Parks', O.city, 'to_decide'),
};
const need = async (title, kind, extra = {}) => {
  const id = await val(`insert into fs.needs (key, title, kind, owner_id, site_id, permit_id, due_on, status, closed_at, source)
                        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'made up') returning id`,
    [extra.key ?? null, title, kind, extra.owner ?? null, extra.site ?? null, extra.permit ?? null, extra.due ?? null,
     extra.status ?? 'open', extra.status === 'done' ? '2026-12-01' : null]);
  for (const f of extra.fields ?? []) await q(`insert into fs.need_fields values ($1,$2)`, [id, f]);
  return id;
};
const NE = {
  ins: await need('Add the district as a 2027 additional insured', 'insurance', { owner: O.district, due: '2026-12-31' }),
  city: await need('File the city request', 'paperwork', { owner: O.city, permit: PM.city, site: SI.river, fields: [F.r1, F.r2, F.r3], due: '2027-01-04' }),
  lights: await need('Confirm the lights', 'field_facts', { fields: [F.ne, F.nw], due: '2026-12-01' }),
  gear: await need('Chalker for West', 'gear', { site: SI.north, fields: [F.nw], due: '2026-12-10' }),
  done: await need('An old one', 'upkeep', { status: 'done' }),
};
await q(`insert into fs.daylight values ('2027-03-02','18:01')`);
await q(`insert into fs.held (season_id, permit_id, field_id, day, start_time, end_time) values ($1,$2,$3,'2027-03-02','17:00','20:00')`, [S, PM.d1, F.ne]);
const heldBefore = JSON.stringify(await q(`select id, status, start_time, end_time from fs.held order by id`));

// ---------- helpers ----------
const call = async (fn, tok, ...args) => (await one(`select fs_api.${fn}(${[tok, ...args].map((_, i) => '$' + (i + 1)).join(',')}) r`, [tok, ...args])).r;
const status = async (tok = T.sched, now = NOW) => (await one(`select fs_api.board_status($1,$2) r`, [tok, now])).r;
const line = (s, key) => s.lines.filter((l) => l.key === key);

// ---------- Status ----------
const st = await status();
const texts = st.lines.map((l) => `${l.level}: ${l.text}`);
ok('Status: the district certificate runs out, red', line(st, 'insurance').length === 1
   && line(st, 'insurance')[0].text === 'Test School District: certificate runs out Fri Jan 1.' && line(st, 'insurance')[0].level === 'red', JSON.stringify(texts));
ok('Status: 2027 additional insureds none added, 3 named for 2026, $52 each, red inside 30 days',
   line(st, 'insured_names')[0]?.text === '2027 additional insureds: none added. 3 were named for 2026. $52 each.' && line(st, 'insured_names')[0]?.level === 'red', JSON.stringify(texts));
ok('Status: the league policy line', line(st, 'policy')[0]?.text === 'League policy 2027: approved, Jan 1 2027 to Jan 1 2028 (TEST-2027-1).' && line(st, 'policy')[0]?.level === 'info', JSON.stringify(texts));
const reqs = line(st, 'request');
ok('Status: the city request with its window (opens in 19 days) and last date', reqs[0]?.text === 'River Park: Test City, To confirm. Requests Jan 1 to 31 (opens in 19 days). Nothing after Thu May 27.' && reqs[0]?.level === 'amber', JSON.stringify(reqs));
ok('Status: the Lions-like request with its next step', reqs[1]?.text === 'Lions Park: Test Lions Club, To confirm. Contract not settled.', JSON.stringify(reqs));
ok('Status: a To confirm request with no next step and no window gets no line of its own', reqs.length === 2);
ok('Status: district requests by status, the ones not Agreed named by site', line(st, 'district_requests')[0]?.text === 'District requests: 2 Agreed, 1 Asked (East MS), 1 Cancelled (Old).', JSON.stringify(texts));
ok('Status: not agreed yet counts active fields (an Agreed events request does not settle a field still To confirm)', line(st, 'not_agreed')[0]?.text === 'Not agreed yet: 6 of 9 active fields.', JSON.stringify(texts));
ok('Status: needs open and overdue', line(st, 'needs')[0]?.text === 'Needs: 4 open.' && line(st, 'needs_overdue')[0]?.text === 'Overdue: 2' && line(st, 'needs_overdue')[0]?.level === 'red', JSON.stringify(texts));
ok('Status: missing facts', line(st, 'missing')[0]?.text === 'Missing facts: 4 addresses, lights on 4 fields, sizes on 1 field.', JSON.stringify(texts));
ok('Status: each line opens its list', st.lines.every((l) => typeof l.opens === 'string' && l.opens.length > 0));
ok('Status: no sign-in flood line on a quiet day', line(st, 'sign_in_flood').length === 0);
await q(`insert into fs.sign_in_asks (at) select now() from generate_series(1, 201)`);
ok('Status: more than 200 code asks in 10 minutes: a red line for the Scheduler only',
   line(await status(), 'sign_in_flood')[0]?.level === 'red' && line(await status(T.viewer), 'sign_in_flood').length === 0);
await q(`delete from fs.sign_in_asks`);
ok('Status: a crew member, the umpire lead and a viewer read the same lines', (await status(T.crew)).lines.length === st.lines.length
   && (await status(T.umplead)).lines.length === st.lines.length && (await status(T.viewer)).edits === 'none');

// ---------- the two sides: coaches, umpires and strangers get nothing from the board ----------
const reads = [
  ['board_status', []], ['fields_list', ['all']], ['field_board', [F.ne]], ['owners_board', []], ['needs_list', ['open']],
  ['edit_form', ['field', F.ne]],
];
for (const who of ['coach', 'ump', 'stranger']) {
  let refused = 0;
  for (const [fn, args] of reads) if ((await err(`select fs_api.${fn}(${['$1', ...args.map((_, i) => '$' + (i + 2))].join(',')})`, [T[who], ...args]))?.includes('not_allowed')) refused++;
  ok(`${who} is refused on every board read (${reads.length})`, refused === reads.length, String(refused));
}
const coachSite = (await one(`select fs_api.site_page($1,$2,$3) r`, [T.coach, SI.north, NOW])).r;
ok('the coach side site page still has no owner, insurance or request status', !('owner' in coachSite.site) && !('insurance' in coachSite.site) && coachSite.fields.every((f) => !('requests' in f)));
ok('signed out: sign in', (await err(`select fs_api.board_status('nope')`))?.includes('sign_in'));

// ---------- Fields ----------
const fl = await call('fields_list', T.viewer, 'all', NOW);
const card = (list, id) => list.sites.flatMap((s) => s.fields || []).find((f) => f.id === id);
ok('Fields: All lists the 9 active fields at 5 active sites', fl.counts.all === 9 && fl.sites.length === 5 && fl.counts.inactive === 1, JSON.stringify(fl.counts));
const ne = card(fl, F.ne);
ok('Fields: a district field warns "Not covered from Sat Jan 2" in red', ne.warnings.some((w) => w.text === 'Not covered from Sat Jan 2' && w.level === 'red'), JSON.stringify(ne.warnings));
ok('Fields: an Agreed district field has no "Not agreed yet"', !ne.warnings.some((w) => w.key === 'not_agreed'));
const r3 = card(fl, F.r3);
ok('Fields: a city field: "Not agreed yet: Test City, To confirm" and amber "Insurance not confirmed"', r3.warnings.some((w) => w.text === 'Not agreed yet: Test City, To confirm')
   && r3.warnings.some((w) => w.text === 'Insurance not confirmed' && w.level === 'amber'), JSON.stringify(r3.warnings));
const pond = card(fl, F.pond);
ok('Fields: an owner that needs no certificate has no insurance warning', !pond.warnings.some((w) => w.key === 'not_covered') && pond.warnings.length === 1, JSON.stringify(pond.warnings));
ok('Fields: facts lines', ne.facts === '60 ft bases · rubber 46 (not confirmed) · no lights · grass and dirt'
   && card(fl, F.eturf).facts === 'size not confirmed · lights unknown · turf'
   && pond.facts === 'practice only · no base pegs · rubber 35 (not confirmed) · lights unknown · grass and dirt'
   && card(fl, F.e60).facts === '60 ft bases · rubber 46 (not confirmed) · lights (not confirmed) · grass and dirt', JSON.stringify([ne.facts, card(fl, F.eturf).facts, pond.facts, card(fl, F.e60).facts]));
ok('Fields: open needs counted on each field', ne.needs === 1 && card(fl, F.nw).needs === 2);
const flw = await call('fields_list', T.viewer, 'warnings', NOW);
const flm = await call('fields_list', T.viewer, 'missing', NOW);
const fli = await call('fields_list', T.viewer, 'inactive', NOW);
ok('Fields: Warnings, Missing facts and Inactive chips', flw.counts.warnings === 9 && flm.sites.flatMap((s) => s.fields).every((f) => f.missing.length > 0)
   && !card(flm, F.ne) && card(flm, F.eturf)?.missing.includes('sizes')
   && fli.sites.length === 1 && card(fli, F.old) && !card(fl, F.old), JSON.stringify(flm.counts));
ok('Fields: a viewer gets no Edit, the crew does', fl.actions.length === 0 && (await call('fields_list', T.crew, 'all', NOW)).actions.includes('edit'));
ok('Fields: an unknown chip is refused', (await err(`select fs_api.fields_list($1,'bogus')`, [T.sched]))?.includes('bad_chip'));
const fb = await call('field_board', T.viewer, F.old, NOW);
ok('Field board: an inactive field opens on the board side, with its requests', fb.active === false && fb.requests[0]?.word === 'Cancelled' && fb.site.active === false, JSON.stringify(fb.requests));
const fbne = await call('field_board', T.crew, F.ne, NOW);
ok('Field board: owner, insurance chip, requests with what they cover, needs', fbne.owner.name === 'Test School District' && fbne.owner.insurance.text === 'Covered to Fri Jan 1'
   && fbne.owner.insurance.level === 'amber' && fbne.requests[0]?.covers?.startsWith('Mon to Fri') && fbne.open_needs.length === 1 && fbne.actions.includes('edit'), JSON.stringify(fbne.owner));

// ---------- Owners ----------
const ob = await call('owners_board', T.viewer, NOW);
const oc = (id) => ob.owners.find((o) => o.id === id);
ok('Owners: one card per owner, Needs you first', ob.owners.length === 4 && ob.owners[0].needs_you === true && ob.needs_you === 3, JSON.stringify(ob.owners.map((o) => [o.name, o.reasons])));
ok('Owners: the district: covered to Fri Jan 1 (amber), names for 2027 and 2026, its requests in order', oc(O.district).insurance.text === 'Covered to Fri Jan 1'
   && oc(O.district).insured.map((y) => y.year).join() === '2027,2026' && oc(O.district).insured[0].names[0].word === 'To decide'
   && oc(O.district).permits.map((p) => p.word).join() === 'Agreed,Agreed,Asked,Cancelled' && oc(O.district).reasons.includes('insurance'), JSON.stringify(oc(O.district).reasons));
ok('Owners: the city: insurance not confirmed, its window and rules in its words, needs you (window, names)', oc(O.city).insurance.text === 'Insurance not confirmed'
   && oc(O.city).window?.text === 'Requests Jan 1 to 31 (opens in 19 days).' && oc(O.city).rules.length === 2 && oc(O.city).reasons.includes('window'), JSON.stringify(oc(O.city)));
ok('Owners: the HOA: not needed, nothing needs you', oc(O.hoa).insurance.text === 'Not needed' && oc(O.hoa).needs_you === false);
ok('Owners: a 2026 name with no owner is listed apart', ob.unmatched.length === 1 && ob.unmatched[0].legal_name === 'Unmatched Sports Center');
ok('Owners: the policies, newest first', ob.policies.map((p) => p.year).join() === '2027,2026' && ob.policies[0].to_do === 2);
ok('Owners: only the Scheduler may change anything here', ob.can_edit === false && (await call('owners_board', T.crew, NOW)).can_edit === false && (await call('owners_board', T.sched, NOW)).can_edit === true);

// ---------- Needs ----------
const nl = await call('needs_list', T.crew, 'open', NOW);
ok('Needs: grouped by kind in the board order', nl.kinds.map((k) => k.kind).join() === 'insurance,paperwork,gear,field_facts', JSON.stringify(nl.kinds.map((k) => k.kind)));
ok('Needs: counts by chip', nl.counts.open === 4 && nl.counts.overdue === 2 && nl.counts.done === 1, JSON.stringify(nl.counts));
const cityNeed = nl.kinds.find((k) => k.kind === 'paperwork').needs[0];
ok('Needs: where it is, its request, its due date', cityNeed.where === 'Test City · River Park · 1, 2, 3' && cityNeed.permit?.word === 'To confirm' && cityNeed.due_text === 'Due Mon Jan 4', JSON.stringify(cityNeed));
const lightsNeed = nl.kinds.find((k) => k.kind === 'field_facts').needs[0];
ok('Needs: overdue in words, fields named with their site', lightsNeed.overdue && lightsNeed.due_text === 'Overdue: Tue Dec 1' && lightsNeed.where === 'North East, North West', JSON.stringify(lightsNeed));
ok('Needs: the crew may work them, a viewer may not', cityNeed.actions.includes('done') && (await call('needs_list', T.viewer, 'open', NOW)).kinds[0].needs[0].actions.length === 0);
ok('Needs: the Overdue and Done chips', (await call('needs_list', T.crew, 'overdue', NOW)).kinds.flatMap((k) => k.needs).length === 2
   && (await call('needs_list', T.crew, 'done', NOW)).kinds.flatMap((k) => k.needs).length === 1);

// ---------- edit forms ----------
const ffCrew = await call('edit_form', T.crew, 'field', F.ne);
ok('Edit form: a crew member may change the facts, not active or the name', ffCrew.can_edit.includes('lights_confirmed') && !ffCrew.can_edit.includes('active') && !ffCrew.can_edit.includes('name')
   && ffCrew.choices.bases.length === 5, JSON.stringify(ffCrew.can_edit));
ok('Edit form: the Scheduler may change active', (await call('edit_form', T.sched, 'field', F.ne)).can_edit.includes('active'));
const oldSiteViewer = await call('edit_form', T.viewer, 'site', SI.old);
ok('Edit form: an inactive site opens for a viewer, read only, with no owner fix-it contact', oldSiteViewer.record.active === false && oldSiteViewer.can_edit.length === 0
   && !('owner_contact' in oldSiteViewer.record));
ok('Edit form: the crew sees the owner fix-it contact field', 'owner_contact' in (await call('edit_form', T.crew, 'site', SI.old)).record);
const gearForm = await call('edit_form', T.crew, 'gear', F.nw);
ok('Edit form: gear lists every item, not known where nothing is on file', gearForm.record.items.length === 8 && gearForm.record.items.every((i) => i.state === 'unknown'));
ok('Edit form: an unknown kind is refused', (await err(`select fs_api.edit_form($1,'bogus',$2)`, [T.sched, F.ne]))?.includes('bad_kind'));

// ---------- edits by role ----------
const tries = {
  edit_field: [F.nw, { lights_confirmed: true }],
  edit_site: [SI.river, { access_note: 'Gate by the north lot' }],
  edit_gear: [F.nw, 'chalker', { state: 'yes', kept_in: 'Job box 2' }],
  add_need: [{ title: 'Count the base sets', kind: 'gear' }],
  edit_owner: [O.city, { contact_name: 'Parks desk' }],
  set_permit: [PM.lions, { next_step: 'Meet the club Tue' }],
  set_certificate: [await val(`select id from fs.insurance_certs where key='district-2026'`), { file_path: 'certs/x.pdf' }],
  set_insured_name: [N.c27, { note: 'Ask the city' }],
};
const attempt = (fn, tok, args) => {
  const ps = [tok, U(), ...args.map((a) => (typeof a === 'object' && a !== null ? JSON.stringify(a) : a))];
  return err(`select fs_api.${fn}(${ps.map((_, i) => '$' + (i + 1)).join(',')})`, ps);
};
for (const who of ['stranger', 'coach', 'ump']) {
  let refused = 0;
  for (const [fn, args] of Object.entries(tries)) if ((await attempt(fn, T[who], args))?.match(/not_allowed|sign_in/)) refused++;
  refused += (await err(`select fs_api.add_certificate($1,$2,$3,'2027-01-01','2028-01-01')`, [T[who], U(), O.city]))?.includes('not_allowed') ? 1 : 0;
  refused += (await err(`select fs_api.work_need($1,$2,$3,'doing')`, [T[who], U(), NE.gear]))?.includes('not_allowed') ? 1 : 0;
  ok(`${who}: every edit refused (10)`, refused === 10, String(refused));
}
// Board members who only read until Dec 11 (a viewer, the umpire lead) may now fill in a field's facts and its gear
// (owner, Dec 11; fs/db/207, checked in divisions.test.mjs). Every other edit stays refused, and so does a field fact
// that is not one of them (notes).
for (const who of ['viewer', 'umplead']) {
  let refused = 0;
  for (const [fn, args] of Object.entries(tries)) {
    const a = fn === 'edit_field' ? [F.nw, { notes: 'Gate code changed' }] : args;
    if (fn !== 'edit_gear' && (await attempt(fn, T[who], a))?.match(/not_allowed/)) refused++;
  }
  refused += (await err(`select fs_api.add_certificate($1,$2,$3,'2027-01-01','2028-01-01')`, [T[who], U(), O.city]))?.includes('not_allowed') ? 1 : 0;
  refused += (await err(`select fs_api.work_need($1,$2,$3,'doing')`, [T[who], U(), NE.gear]))?.includes('not_allowed') ? 1 : 0;
  ok(`${who}: every edit but a field's facts and gear refused (9)`, refused === 9, String(refused));
}
const crewOk = [];
for (const fn of ['edit_field', 'edit_site', 'edit_gear', 'add_need']) crewOk.push(await attempt(fn, T.crew, tries[fn]));
ok('fields crew: fields, sites, gear and needs allowed', crewOk.every((e) => e === null), JSON.stringify(crewOk));
const crewNo = [];
for (const fn of ['edit_owner', 'set_permit', 'set_certificate', 'set_insured_name']) crewNo.push(await attempt(fn, T.crew, tries[fn]));
crewNo.push(await err(`select fs_api.add_certificate($1,$2,$3,'2027-01-01','2028-01-01')`, [T.crew, U(), O.city]));
crewNo.push(await err(`select fs_api.add_insured_name($1,$2,$3,'New Owner Fields')`, [T.crew, U(), POL.y27]));
ok('fields crew: owners, requests, certificates and insured names refused (read only)', crewNo.every((e) => e?.includes('not_allowed')), JSON.stringify(crewNo));
ok('fields crew: a Scheduler-only fact on a field is refused (active)', (await attempt('edit_field', T.crew, [F.nw, { active: false }]))?.includes('not_allowed'));
ok('fields crew: a Scheduler-only fact on a site is refused (owner)', (await attempt('edit_site', T.crew, [SI.river, { owner_id: O.hoa }]))?.includes('not_allowed'));
const schedOk = [];
for (const fn of ['edit_owner', 'set_permit', 'set_certificate', 'set_insured_name']) schedOk.push(await attempt(fn, T.sched, tries[fn]));
ok('Scheduler: owners, requests, certificates and insured names allowed', schedOk.every((e) => e === null), JSON.stringify(schedOk));
ok('a fact that is not on the record is refused as a bad change', (await attempt('edit_field', T.sched, [F.nw, { colour: 'green' }]))?.includes('bad_change'));
ok('a value the table refuses comes back as bad_value', (await attempt('edit_field', T.sched, [F.nw, { use: 'parking' }]))?.includes('bad_value'));
ok('an empty change is refused', (await attempt('edit_field', T.sched, [F.nw, {}]))?.includes('nothing_to_change'));

// ---------- the log, the repeated tap ----------
const log = await one(`select person_id, detail from fs.log where action='field_edited' and subject=$1`, [F.nw]);
ok('each edit logs who, before and after, only for what changed', log.person_id === P.crew && JSON.stringify(log.detail.before) === '{"lights_confirmed":false}'
   && JSON.stringify(log.detail.after) === '{"lights_confirmed":true}', JSON.stringify(log));
const req = U();
const e1 = await call('edit_field', T.sched, req, F.ne, JSON.stringify({ notes: 'Mound rebuilt' }));
const e2 = await call('edit_field', T.sched, req, F.ne, JSON.stringify({ notes: 'Mound rebuilt' }));
ok('a repeated tap edits once and returns the first answer', JSON.stringify(e1) === JSON.stringify(e2)
   && Number(await val(`select count(*) from fs.log where action='field_edited' and subject=$1`, [F.ne])) === 1);
ok('the edit returns the fresh record and what this person may change', e1.form.record.notes === 'Mound rebuilt' && e1.form.can_edit.includes('active'));
const sizes = await call('edit_field', T.crew, U(), F.eturf, JSON.stringify({ base_feet: [60, 70], rubber_feet: [] }));
ok('sizes: a list sets distances, an empty list is "none", never unknown', JSON.stringify(sizes.form.record.base_feet) === '[60,70]' && JSON.stringify(sizes.form.record.rubber_feet) === '[]');
await call('edit_field', T.crew, U(), F.eturf, JSON.stringify({ base_feet: null }));
ok('sizes: null puts a size back to unknown', (await val(`select base_feet from fs.fields where id=$1`, [F.eturf])) === null);
const unchanged = await call('edit_field', T.crew, U(), F.nw, JSON.stringify({ lights_confirmed: true }));
ok('an edit that changes nothing writes no log line', JSON.stringify(unchanged.changed.after) === '{}'
   && Number(await val(`select count(*) from fs.log where action='field_edited' and subject=$1`, [F.nw])) === 1);
await call('edit_site', T.sched, U(), SI.river, JSON.stringify({ short_name: 'River Pk' }));
ok('renaming a site renames park on its fields (the design trigger)', (await val(`select park from fs.fields where id=$1`, [F.r1])) === 'River Pk');
await call('edit_site', T.sched, U(), SI.river, JSON.stringify({ short_name: 'River' }));
const gearRow = await one(`select state, kept_in, checked_by from fs.field_gear where field_id=$1 and item='chalker'`, [F.nw]);
ok('gear: the item row is written with who checked it', gearRow.state === 'yes' && gearRow.kept_in === 'Job box 2' && gearRow.checked_by === P.crew);
const gearBoard = await call('field_board', T.crew, F.nw, NOW);
ok('gear: lines in words, and the change shows on the field board', gearBoard.gear[0]?.text === 'Chalker: Job box 2' && gearBoard.changes.length >= 2, JSON.stringify(gearBoard.gear));

// ---------- requests ----------
const sp = await call('set_permit', T.sched, U(), PM.city, JSON.stringify({ status: 'asked', fields: [F.r1, F.r2] }));
ok('a request: status, status date, fields, logged before and after', sp.permit.word === 'Asked' && sp.permit.fields.length === 2
   && (await val(`select status_on::text from fs.permits where id=$1`, [PM.city])) !== null
   && JSON.stringify(sp.changed.before.status) === '"to_confirm"' && sp.changed.after.fields.length === 2, JSON.stringify(sp.changed));
ok('a request status the table does not know is refused', (await attempt('set_permit', T.sched, [PM.city, { status: 'maybe' }]))?.includes('bad_value'));
await call('set_permit', T.sched, U(), PM.d1, JSON.stringify({ status: 'denied' }));
await call('set_permit', T.sched, U(), PM.d1, JSON.stringify({ status: 'approved' }));
await call('set_permit', T.sched, U(), PM.city, JSON.stringify({ status: 'to_confirm', fields: [F.r1, F.r2, F.r3] }));

// ---------- insurance: Add certificate, and a 2027 name Delivered ----------
const covered = (o, d) => val(`select fs.covered($1,$2)`, [o, d]);
const ac = await call('add_certificate', T.sched, U(), O.district, '2027-01-01', '2028-01-01', null, null);
ok('Add certificate, not delivered: still Not covered from Sat Jan 2', (await covered(O.district, '2027-03-01')) === false
   && card(await call('fields_list', T.sched, 'all', NOW), F.ne).warnings.some((w) => w.text === 'Not covered from Sat Jan 2'), JSON.stringify(ac));
await call('set_certificate', T.sched, U(), ac.certificate, JSON.stringify({ delivered_on: '2026-12-14' }));
ok('delivered: fs.covered says covered, the field warning and the Status line clear', (await covered(O.district, '2027-03-01')) === true
   && !card(await call('fields_list', T.sched, 'all', NOW), F.ne).warnings.some((w) => w.key === 'not_covered')
   && line(await status(), 'insurance').length === 0);
const dl = await call('set_insured_name', T.sched, U(), N.c27, JSON.stringify({ status: 'delivered', delivered_on: '2026-12-20' }));
const cityCerts = () => val(`select count(*) from fs.insurance_certs where owner_id=$1`, [O.city]).then(Number);
ok('a 2027 name Delivered writes the certificate row: the city is covered through fs.covered', dl.name.status === 'delivered' && (await covered(O.city, '2027-03-01')) === true
   && (await cityCerts()) === 1 && card(await call('fields_list', T.sched, 'all', NOW), F.r1).warnings.every((w) => w.key !== 'not_covered'));
const cityChip = (await call('owners_board', T.sched, NOW)).owners.find((o) => o.id === O.city).insurance;
ok('a certificate that starts after today but covers all the league\'s use: "Covered from Fri Jan 1 to Sat Jan 1", no warning', cityChip.state === 'covered_later'
   && cityChip.text === 'Covered from Fri Jan 1 to Sat Jan 1' && cityChip.level === 'info', JSON.stringify(cityChip));
ok('the delivery is logged before and after', JSON.stringify(dl.changed.before.status) === '"to_decide"' && JSON.stringify(dl.changed.after.status) === '"delivered"');
await call('set_insured_name', T.sched, U(), N.c27, JSON.stringify({ status: 'approved' }));
ok('moved off Delivered: the certificate stops counting, the row stays', (await covered(O.city, '2027-03-01')) === false && (await cityCerts()) === 1);
await call('set_insured_name', T.sched, U(), N.c27, JSON.stringify({ status: 'delivered' }));
ok('Delivered again reuses the same certificate row', (await covered(O.city, '2027-03-01')) === true && (await cityCerts()) === 1);
ok('Delivered with no owner matched is refused in words', (await attempt('set_insured_name', T.sched, [N.u26, { status: 'delivered' }]))?.includes('pick_an_owner'));
const st2 = await status();
ok('Status: 2027 names now "1 added, 1 still to do"', line(st2, 'insured_names')[0]?.text === '2027 additional insureds: 1 added, 1 still to do.', JSON.stringify(st2.lines.map((l) => l.text)));
await call('set_insured_name', T.sched, U(), N.d27, JSON.stringify({ status: 'requested' }));
ok('Requested stamps the day it was asked', (await val(`select requested_on from fs.insured_names where id=$1`, [N.d27])) !== null);
const added = await call('add_insured_name', T.sched, U(), POL.y27, 'New Owner Fields', O.lions, null);
ok('a new name for 2027 starts To decide', added.name.status === 'to_decide' && added.name.owner.name === 'Test Lions Club');

// ---------- needs ----------
const an = await call('add_need', T.crew, U(), JSON.stringify({ title: 'Confirm the gate', kind: 'access', site_id: SI.lions, fields: [F.l1], due_on: '2026-12-20' }));
ok('Add a need: crew, with a site, a field and a due date (a one-field site is named alone)', an.need.status === 'open' && an.need.where === 'Lions Park'
   && an.need.fields.length === 1 && an.need.source === 'Added in the tool', an.need.where);
ok('Add a need: a title and a kind are needed', (await attempt('add_need', T.crew, [{ kind: 'gear' }]))?.includes('say_what')
   && (await attempt('add_need', T.crew, [{ title: 'x' }]))?.includes('pick_a_kind'));
const w = (tok, id, action, note = null, changes = null) => call('work_need', tok, U(), id, action, note, changes ? JSON.stringify(changes) : null);
ok('Drop needs one line why', (await err(`select fs_api.work_need($1,$2,$3,'drop')`, [T.crew, U(), an.need.id]))?.includes('say_why'));
const doing = await w(T.crew2, an.need.id, 'doing');
ok('Doing: takes it if nobody has', doing.need.status === 'doing' && doing.need.assigned.id === P.crew2);
ok('Assign: only to the crew or a Scheduler', (await err(`select fs_api.work_need($1,$2,$3,'assign',null,$4)`, [T.crew, U(), an.need.id, JSON.stringify({ assigned_to: P.coach })]))?.includes('not_crew'));
await w(T.crew, an.need.id, 'assign', null, { assigned_to: P.sched });
await w(T.crew, an.need.id, 'due', null, { due_on: '2027-01-05' });
await w(T.crew, an.need.id, 'note', 'Called the club, waiting');
const done = await w(T.crew, an.need.id, 'done', 'Code is on file');
ok('Done: closed with its line, history kept, every step logged', done.need.status === 'done' && done.need.closed_note === 'Code is on file'
   && done.need.assigned.id === P.sched && done.need.due_on === '2027-01-05' && done.need.note === 'Called the club, waiting'
   && Number(await val(`select count(*) from fs.need_events where need_id=$1`, [an.need.id])) === 6
   && Number(await val(`select count(*) from fs.log where subject=$1 and action like 'need_%'`, [an.need.id])) === 6);
ok('Done twice is refused in words', (await err(`select fs_api.work_need($1,$2,$3,'done')`, [T.crew, U(), an.need.id]))?.includes('not_open'));
const again = await w(T.crew, an.need.id, 'open_again');
ok('Open again', again.need.status === 'open' && again.need.closed_note === null);
const dropped = await w(T.sched, NE.gear, 'drop', 'Bought one');
ok('Drop with its line', dropped.need.status === 'dropped' && dropped.need.closed_note === 'Bought one');
const edited = await w(T.crew, NE.lights, 'edit', null, { title: 'Confirm the lights at North', fields: [F.ne] });
ok('Edit a need: title and fields, logged', edited.need.title === 'Confirm the lights at North' && edited.need.fields.length === 1
   && Number(await val(`select count(*) from fs.log where subject=$1 and action='need_edit'`, [NE.lights])) === 1);
ok('a need never takes a status by edit', (await err(`select fs_api.work_need($1,$2,$3,'edit',null,$4)`, [T.crew, U(), NE.lights, JSON.stringify({ status: 'done' })]))?.includes('bad_change'));

// ---------- nothing in P1 removes held time ----------
ok('nothing here removed or changed held time', JSON.stringify(await q(`select id, status, start_time, end_time from fs.held order by id`)) === heldBefore);
ok('and no calendar row was written or switched off', Number(await val(`select count(*) from fs.calendar`)) === 0);
ok('no row was deleted from the board tables', Number(await val(`select count(*) from fs.needs`)) === 7 && Number(await val(`select count(*) from fs.insured_names`)) === 6);

// ---------- an owner with a confirmed rule and no certificate at all ----------
const o2 = await owner('Test Second District', 'school_district', true, true);
await site('second-el', 'Second Elementary', 'Second', o2);
ok('Status: an owner whose rule is confirmed and that has no certificate at all: red "not covered."',
   line(await status(), 'insurance').some((l) => l.text === 'Test Second District: not covered.' && l.level === 'red'));
await q(`insert into fs.insurance_certs (owner_id, covers_from, covers_to, delivered_on, entered_by) values ($1,'2027-03-01','2027-12-31','2026-12-01',$2)`, [o2, P.sched]);
ok('Status: with a certificate that starts after the season does: no line while the gap is more than 30 days away',
   !line(await status(), 'insurance').some((l) => l.text.startsWith('Test Second District')));
ok('Status: inside 30 days of that gap: red "not covered from Mon Feb 15."',
   line(await status(T.sched, '2027-01-20 09:00'), 'insurance').some((l) => l.text === 'Test Second District: not covered from Mon Feb 15.'));

// ---------- rights ----------
const fns = ['board_status(text,timestamp)', 'fields_list(text,text,timestamp)', 'owners_board(text,timestamp)', 'needs_list(text,text,timestamp)',
  'edit_field(text,uuid,uuid,jsonb)', 'work_need(text,uuid,uuid,text,text,jsonb)'];
let anonNo = 0, apiYes = 0;
for (const f of fns) {
  if (!(await val(`select has_function_privilege('anon','fs_api.${f}','execute')`))) anonNo++;
  if (await val(`select has_function_privilege('${API_ROLE}','fs_api.${f}','execute')`)) apiYes++;
}
const tables = await one(`select has_table_privilege('${API_ROLE}','fs.needs','select') a, has_table_privilege('${API_ROLE}','fs.insured_names','select') b,
  has_function_privilege('${API_ROLE}','fs.deliver_insured_name(uuid,date,uuid)','execute') c`);
ok('rights: the new calls are the API role\'s only; it reads no new table and runs no fs function directly', anonNo === fns.length && apiYes === fns.length && !tables.a && !tables.b && !tables.c);

// ---------- words on screen ----------
const everyText = JSON.stringify([await status(), await call('fields_list', T.sched, 'all', NOW), await call('owners_board', T.sched, NOW),
  await call('needs_list', T.sched, 'all', NOW), await call('field_board', T.sched, F.ne, NOW), await call('edit_form', T.sched, 'field', F.ne)]);
ok('no em or en dash in anything the board returns', !/[–—]/.test(everyText));
ok('never "BLS" alone, never the old tool names', !/\bBLS\b(?! Little League)/.test(everyText) && !/Field Command|CoachPilot|Field Master/i.test(everyText));

// ---------- the needs list order and where a need is ----------
await call('add_need', T.sched, U(), JSON.stringify({ title: 'Undated insurance need', kind: 'insurance' }));
const insList = (await call('needs_list', T.sched, 'open', NOW)).kinds.find((k) => k.kind === 'insurance').needs.map((n) => n.title);
ok('Needs: a need with no due date sorts after the dated ones', insList[0] === 'Add the district as a 2027 additional insured'
   && insList[insList.length - 1] === 'Undated insurance need', JSON.stringify(insList));
const pondNeed = await call('add_need', T.sched, U(), JSON.stringify({ title: 'Rake the pond infield', kind: 'upkeep', site_id: SI.pond, fields: [F.pond] }));
ok('Need location: a field named "Field" on its own site is left out', pondNeed.need.where === 'Pond Park', pondNeed.need.where);
const westNeed = await call('add_need', T.sched, U(), JSON.stringify({ title: 'Rake West', kind: 'upkeep', site_id: SI.north, fields: [F.nw] }));
ok('Need location: on a site with several fields the field is named', westNeed.need.where === 'North Elementary · West', westNeed.need.where);

// ---------- Status: every 2027 name added ----------
await q(`update fs.insured_names set status = 'approved', approved_on = '2026-12-09', delivered_on = null where policy_id = $1`, [POL.y27]);
const n27 = Number(await val(`select count(*) from fs.insured_names where policy_id = $1`, [POL.y27]));
const allAdded = line(await status(), 'insured_names');
ok('Status: every 2027 name added, none delivered: amber "all N added, none delivered yet."', allAdded.length === 1
   && allAdded[0].text === `2027 additional insureds: all ${n27} added, none delivered yet.` && allAdded[0].level === 'amber', JSON.stringify(allAdded));
ok('Status: the same line is info more than 30 days before the policy starts',
   line(await status(T.sched, '2026-11-15 09:00'), 'insured_names')[0]?.level === 'info');
await call('set_insured_name', T.sched, U(), N.c27, JSON.stringify({ status: 'delivered', delivered_on: '2026-12-12' }));
ok('Status: one delivered: "all N added, 1 delivered."', line(await status(), 'insured_names')[0]?.text === `2027 additional insureds: all ${n27} added, 1 delivered.`);
for (const r of await q(`select id, owner_id from fs.insured_names where policy_id = $1 and status <> 'delivered'`, [POL.y27])) {
  if (r.owner_id) await call('set_insured_name', T.sched, U(), r.id, JSON.stringify({ status: 'delivered', delivered_on: '2026-12-12' }));
  else await q(`update fs.insured_names set status = 'not_needed' where id = $1`, [r.id]);
}
ok('Status: all delivered: the line goes away', line(await status(), 'insured_names').length === 0);

// ---------- owner contacts (fs/db/204): board side only ----------
const ocs = (tok = T.viewer) => call('owner_contacts', tok);
for (const who of ['coach', 'ump', 'stranger']) {
  ok(`Contacts: a ${who} is refused`, (await err(`select fs_api.owner_contacts($1)`, [T[who]]))?.includes('not_allowed'));
}
const nOwners = Number(await val(`select count(*) from fs.owners`));
let oc0 = await ocs();
ok('Contacts: every owner listed, each "needed" while it has none; a viewer reads but cannot change', oc0.owners.length === nOwners
   && oc0.owners.every((o) => o.needed && o.contacts.length === 0) && oc0.needed === nOwners && oc0.can_edit === false);
ok('Contacts: the crew and the Scheduler may change them, the umpire lead may not', (await ocs(T.crew)).can_edit === true
   && (await ocs(T.sched)).can_edit === true && (await ocs(T.umplead)).can_edit === false);
const rqc = U();
const pat = JSON.stringify({ name: 'Pat Facilities', role: 'Facilities scheduling', email: 'pat.facilities@example.org', phone: '555-0100' });
const c1 = await call('add_owner_contact', T.crew, rqc, O.district, pat);
const c1b = await call('add_owner_contact', T.crew, rqc, O.district, pat);
ok('Contacts: the crew adds one; a repeated tap adds once', c1.contact.name === 'Pat Facilities' && JSON.stringify(c1) === JSON.stringify(c1b)
   && Number(await val(`select count(*) from fs.owner_contacts`)) === 1);
const addLog = await one(`select person_id, detail from fs.log where action = 'contact_added' and subject = $1`, [c1.contact.id]);
ok('Contacts: the add is logged with who and what', addLog?.person_id === P.crew && addLog.detail.after.email === 'pat.facilities@example.org');
oc0 = await ocs();
const dist = oc0.owners.find((o) => o.id === O.district);
ok('Contacts: the district shows its contact and is no longer "needed"', dist.contacts.length === 1 && dist.needed === false && oc0.needed === nOwners - 1);
const cTries = [['add_owner_contact', [O.city, { name: 'X' }]], ['edit_owner_contact', [c1.contact.id, { phone: '555-0199' }]]];
for (const who of ['viewer', 'umplead', 'coach', 'stranger']) {
  let refused = 0;
  for (const [fn, args] of cTries) if ((await attempt(fn, T[who], args))?.match(/not_allowed|sign_in/)) refused++;
  ok(`Contacts: a ${who} may not add or change one`, refused === cTries.length, String(refused));
}
ok('Contacts: a contact needs a name', (await attempt('add_owner_contact', T.crew, [O.city, { email: 'a@example.org' }]))?.includes('say_what'));
ok('Contacts: a bad email is refused in plain words', (await attempt('add_owner_contact', T.crew, [O.city, { name: 'Y', email: 'not an email' }]))?.includes('bad_value'));
ok('Contacts: a fact that is not on a contact is refused', (await attempt('edit_owner_contact', T.crew, [c1.contact.id, { owner_id: O.city }]))?.includes('bad_change'));
ok('Contacts: an empty change is refused', (await attempt('edit_owner_contact', T.crew, [c1.contact.id, {}]))?.includes('nothing_to_change'));
const ed = await call('edit_owner_contact', T.sched, U(), c1.contact.id, JSON.stringify({ phone: '555-0199', note: 'Mornings' }));
ok('Contacts: the Scheduler changes one; logged before and after', ed.contact.phone === '555-0199'
   && JSON.stringify(ed.changed.before) === '{"note":null,"phone":"555-0100"}' && ed.changed.after.phone === '555-0199');
await call('edit_owner_contact', T.crew, U(), c1.contact.id, JSON.stringify({ active: false }));
const oc1 = await ocs();
ok('Contacts: "No longer the contact" takes it off the card and keeps the row', oc1.owners.find((o) => o.id === O.district).needed === true
   && Number(await val(`select count(*) from fs.owner_contacts where not active`)) === 1);
await call('edit_owner_contact', T.crew, U(), c1.contact.id, JSON.stringify({ active: true }));
const coachSide = JSON.stringify((await one(`select fs_api.site_page($1,$2,$3) r`, [T.coach, SI.north, NOW])).r);
ok('Contacts: the coach side site page never carries a contact', !coachSide.includes('pat.facilities@example.org') && !coachSide.includes('Pat Facilities'));
const readers = (await q(`select n.nspname || '.' || p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                           where n.nspname in ('fs','fs_api') and p.prosrc ilike '%owner_contacts%' order by 1`)).map((r) => r.f);
ok('Contacts: only the contact calls read the table (no coach side call does)',
   JSON.stringify(readers) === JSON.stringify(['fs.contact_card', 'fs_api.add_owner_contact', 'fs_api.edit_owner_contact', 'fs_api.owner_contacts']), JSON.stringify(readers));
const cr = await one(`select has_table_privilege('${API_ROLE}','fs.owner_contacts','select') t, has_function_privilege('${API_ROLE}','fs_api.owner_contacts(text)','execute') f,
  has_function_privilege('anon','fs_api.owner_contacts(text)','execute') a`);
ok('Contacts: rights: the API role runs the calls, reads no table; anon runs nothing', !cr.t && cr.f && !cr.a);
const contactText = JSON.stringify(await ocs(T.sched));
ok('Contacts: no em or en dash and never "BLS" alone in what the call returns', !/[\u2013\u2014]/.test(contactText) && !/\bBLS\b(?! Little League)/.test(contactText));

rep.done();
