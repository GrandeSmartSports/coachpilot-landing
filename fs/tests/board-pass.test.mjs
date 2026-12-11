// The board pass (fs/db/205, with 206): the Overview, the Fields tab, To do, the league's policies, a site's open
// problems and the day each certificate was entered. Who may read them, what they return, that To do is worked out
// from the records (it empties as facts are filled in; the gate and the restrooms are optional and never on it), that
// every screen counts open problems the same way, and that reading changes nothing. A made-up league; no real name,
// address or number.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { freshDb, reporter, API_ROLE, U } from './lib.mjs';
import { DB_DIR } from '../lib/runner.mjs';

const rep = reporter('board pass');
const ok = rep.ok;
const { q, one, val, err } = await freshDb({ layout: process.env.FS_LAYOUT || 'hosted' });
const NOW = '2026-12-13 10:00';

// ---------- a made-up league ----------
await q(`insert into fs.league values (true,'BLS Little League','BLSLL','America/Los_Angeles','blslittleleague.org','scheduler@blslittleleague.org')`);
const S = await val(`insert into fs.seasons (name, first_day, last_day, status) values ('Spring 2027','2027-02-15','2027-06-26','setup') returning id`);
const D = await val(`insert into fs.divisions (season_id, name, sport) values ($1,'Majors','baseball') returning id`, [S]);
const P = {}, T = {};
for (const k of ['sched', 'crew', 'viewer', 'umplead', 'coach', 'ump', 'stranger']) {
  P[k] = await val(`insert into fs.people (name, email) values ($1,$2) returning id`, [k[0].toUpperCase() + k.slice(1) + ' Person', k + '@example.org']);
  T[k] = await val(`select fs.new_session($1)`, [P[k]]);
}
await q(`insert into fs.roles (person_id, role) values ($1,'scheduler'),($2,'fields_crew'),($3,'viewer'),($4,'umpire_lead')`, [P.sched, P.crew, P.viewer, P.umplead]);
const team = await val(`insert into fs.teams (season_id, division_id, name) values ($1,$2,'Bears') returning id`, [S, D]);
await q(`insert into fs.team_coaches (team_id, person_id) values ($1,$2)`, [team, P.coach]);
await q(`insert into fs.umpires (person_id, cleared_on) values ($1,'2027-01-01')`, [P.ump]);
const owner = (name, kind) => val(`insert into fs.owners (name, kind) values ($1,$2) returning id`, [name, kind]);
const O = { district: await owner('Test School District', 'school_district'), city: await owner('Test City', 'city') };
const site = (key, name, short, o, extra = {}) => val(
  `insert into fs.sites (key, name, short_name, owner_id, active, address, access_note, parking_note, restrooms, storage_note, address_confirmed)
   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
  [key, name, short, o, extra.active ?? true, extra.address ?? null, extra.access ?? null, extra.parking ?? null, extra.restrooms ?? null, extra.storage ?? null,
   extra.checked ?? false]);
const SI = {
  north: await site('north-el', 'North Elementary', 'North', O.district,
    { address: '1 Test Way', checked: true, access: 'Gate by the north lot', parking: 'North lot', restrooms: 'In the gym', storage: 'Job box' }),
  river: await site('river-park', 'River Park', 'River', O.city, { storage: 'City shed' }),
  old: await site('old-el', 'Old Elementary', 'Old', O.district, { active: false }),
  empty: await site('empty-park', 'Empty Park', 'Empty', O.city),            // active, but no field in use
};
const field = (key, s, name, extra = {}) => val(
  `insert into fs.fields (key, site_id, name, base_feet, rubber_feet, rubber_nail_down, use, surface, has_lights, lights_confirmed, bases, active)
   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
  [key, s, name, extra.base ?? null, extra.rubber ?? null, extra.nail ?? false, extra.use ?? 'game_practice', extra.surface ?? 'grass_dirt',
   extra.lights ?? false, extra.lightsKnown ?? false, extra.bases ?? 'unknown', extra.active ?? true]);
const F = {
  ne: await field('north-east', SI.north, 'East', { base: '{60}', rubber: '{46}', lightsKnown: true, bases: 'new_double_first' }),
  nw: await field('north-west', SI.north, 'West', { base: '{60,70}', rubber: '{}', nail: true, use: 'practice', lightsKnown: true, bases: 'old' }),
  r1: await field('river-1', SI.river, '1', { base: '{60}', rubber: '{35,46}', lights: true, surface: 'turf', bases: 'new_double_first' }),
  r2: await field('river-2', SI.river, '2', { base: '{}', rubber: '{35}', use: 'practice', surface: 'grass' }),
  r3: await field('river-3', SI.river, '3', {}),
  off: await field('river-off', SI.river, 'Old 4', { active: false }),
  old: await field('old-field', SI.old, 'Field', {}),
  emptyOff: await field('empty-off', SI.empty, 'Field', { active: false }),
};
// gear known on the North fields and River 1; nothing known on River 2 and 3
for (const f of [F.ne, F.nw, F.r1]) await q(`insert into fs.field_gear (field_id, item, state) values ($1,'bases','yes')`, [f]);
await q(`insert into fs.field_gear (field_id, item, state) values ($1,'chalk','unknown')`, [F.r2]);
await q(`insert into fs.insurance_policies (key, year, policy_ref, covers_from, covers_to, status, source) values
  ('p26',2026,'TEST-2026-1','2026-01-01','2027-01-01','approved','Data Center, made up, read Dec 1'),
  ('p27',2027,'TEST-2027-1','2027-01-01','2028-01-01','approved','Data Center, made up, read Dec 9')`);

const call = async (fn, tok, ...args) => (await one(`select fs_api.${fn}(${[tok, ...args].map((_, i) => '$' + (i + 1)).join(',')}) r`, [tok, ...args])).r;
const READS = [['league_overview', [NOW]], ['fields_page', [NOW]], ['todo_list', []], ['league_policies', []],
  ['site_problems', [SI.river, NOW]], ['cert_dates', []]];

// ---------- who may read ----------
for (const who of ['coach', 'ump', 'stranger']) {
  let refused = 0;
  for (const [fn, args] of READS) if ((await err(`select fs_api.${fn}(${['$1', ...args.map((_, i) => '$' + (i + 2))].join(',')})`, [T[who], ...args]))?.includes('not_allowed')) refused++;
  ok(`${who} is refused on every new read (${READS.length})`, refused === READS.length, String(refused));
}
ok('signed out: sign in', (await err(`select fs_api.todo_list('nope')`))?.includes('sign_in'));
for (const who of ['sched', 'crew', 'viewer', 'umplead']) {
  let read = 0;
  for (const [fn, args] of READS) if ((await err(`select fs_api.${fn}(${['$1', ...args.map((_, i) => '$' + (i + 2))].join(',')})`, [T[who], ...args])) === null) read++;
  ok(`${who} reads every new read (${READS.length})`, read === READS.length, String(read));
}
ok('Edit shows for the Scheduler and the crew, not a viewer or the umpire lead',
  (await call('todo_list', T.crew)).can_edit === true && (await call('todo_list', T.sched)).can_edit === true
  && (await call('todo_list', T.viewer)).can_edit === false && (await call('league_overview', T.umplead, NOW)).can_edit === false
  && (await call('fields_page', T.crew, NOW)).can_edit === true);
const rights = await one(`select has_function_privilege('${API_ROLE}','fs_api.league_overview(text,timestamp)','execute') a,
  has_function_privilege('${API_ROLE}','fs_api.todo_list(text)','execute') b, has_function_privilege('anon','fs_api.todo_list(text)','execute') c,
  has_function_privilege('${API_ROLE}','fs.todo_count()','execute') d`);
ok('rights: the API role runs the new calls, not their helpers; anon runs nothing', rights.a && rights.b && !rights.c && !rights.d, JSON.stringify(rights));

// ---------- Overview ----------
let ov = await call('league_overview', T.viewer, NOW);
ok('Overview: the season and its first and last day', ov.season?.name === 'Spring 2027' && ov.season.first_day === '2027-02-15' && ov.season.last_day === '2027-06-26');
ok('Overview: fields and sites in use (inactive fields and sites left out)', ov.fields === 5 && ov.sites === 2, `${ov.fields} ${ov.sites}`);
ok('Overview: nothing closed, no problem: both lists empty (the page then shows neither)', ov.closed.length === 0 && ov.problems.length === 0);
ok('Overview: base distances by field', JSON.stringify(ov.picture.bases) === JSON.stringify([{ feet: 60, fields: 3 }, { feet: 70, fields: 1 }]), JSON.stringify(ov.picture.bases));
ok('Overview: rubbers, nail down, no base pegs, lights, turf, games and practice', ov.picture.rubber === 3 && JSON.stringify(ov.picture.rubber_feet) === '[35,46]'
  && ov.picture.nail_down === 1 && ov.picture.no_pegs === 1 && ov.picture.multi_bases === 1 && ov.picture.lights === 1 && ov.picture.turf === 1
  && ov.picture.games === 3 && ov.picture.practice === 2, JSON.stringify(ov.picture));
ok('Overview: the sites in use, with owner and field count', JSON.stringify(ov.site_rows.map((r) => [r.name, r.owner.name, r.fields]))
  === JSON.stringify([['North Elementary', 'Test School District', 2], ['River Park', 'Test City', 3]]), JSON.stringify(ov.site_rows));
ok('Overview: each site row carries its key (the page finds its aerial picture by it)', JSON.stringify(ov.site_rows.map((r) => r.key))
  === '["north-el","river-park"]', JSON.stringify(ov.site_rows));
ok('Overview: To do counts as the list shows it: sites with a blank getting-in fact, fields with a blank of their own, every blank once',
  ov.todo.fields === 2 && ov.todo.sites === 1 && ov.todo.items === 2 + 3 + 5, JSON.stringify(ov.todo));

// a closure and a report, made the way the board makes them
const closed = await call('close_field', T.crew, U(), F.r1, 'Standing water by second base', null, null, null, 'problem', false, NOW);
const rep1 = await call('report_problem', T.crew, U(), 'equipment', F.r3, null, 'Backstop net torn', null, NOW);
const rep2 = await call('report_problem', T.crew, U(), 'supplies', null, SI.river, 'Out of chalk', null, NOW);
ov = await call('league_overview', T.viewer, NOW);
ok('Overview: "Closed now" lists the field, its reason and until when', ov.closed.length === 1 && ov.closed[0].field === F.r1 && ov.closed[0].name === 'River 1'
  && ov.closed[0].reason === 'Standing water by second base' && ov.closed[0].to_day === null && ov.closed[0].why === 'problem', JSON.stringify(ov.closed));
const filedOn = await val(`select max(made_at at time zone 'America/Los_Angeles')::date::text from fs.issues`);
ok('Overview: open problems, newest first, each with where it is, what the reporter wrote and the day (league time)', ov.problems.length === 2
  && ov.problems.map((p) => p.where).join() === 'River Park,River 3' && ov.problems.every((p) => p.since === filedOn)
  && ov.problems[1].details === 'Backstop net torn' && ov.problems[1].kind === 'equipment' && ov.problems[0].details === 'Out of chalk', JSON.stringify(ov.problems));
// a report filed at 5:30 PM Pacific on Dec 11 is 01:30 on Dec 12 in UTC: it is still Dec 11 on the board
await q(`update fs.issues set made_at = '2026-12-12 01:30:00+00' where id = $1`, [rep2.issue]);
ok('Problems: the day filed is the league\'s day, not the UTC day (5:30 PM reads that day)',
  (await call('league_overview', T.viewer, NOW)).problems.find((p) => p.where === 'River Park').since === '2026-12-11');
// one definition: a gear request at the same site is not a field problem on any screen
await q(`insert into fs.issues (category, site_id, subject, reported_by, reported_as) values ('gear', $1, 'Need new bases', $2, 'fields_crew')`, [SI.river, P.crew]);
const sp = await call('site_problems', T.crew, SI.river, NOW);
const ovp = (await call('league_overview', T.viewer, NOW)).problems;
const fpr = (await call('fields_page', T.viewer, NOW)).sites.find((s) => s.id === SI.river);
ok('Problems: the site page reads the same open problems as Overview, in the same words, and no gear request',
  JSON.stringify(sp.problems) === JSON.stringify(ovp) && sp.problems.length === 2 && !JSON.stringify(sp).includes('Need new bases')
  && fpr.problems === 1 && sp.today === '2026-12-13', JSON.stringify(sp));
ok('Problems: a site with none reads an empty list; a site that is not there is not found',
  (await call('site_problems', T.viewer, SI.north, NOW)).problems.length === 0
  && (await err(`select fs_api.site_problems($1, $2)`, [T.viewer, U()]))?.includes('not_found'));
ok('Overview: closed only while the order runs (a minute before it, nothing)', (await call('league_overview', T.viewer, '2026-12-13 09:59')).closed.length === 0);
await call('work_issue', T.crew, U(), rep1.issue, 'fixed', 'Net fixed');
ok('Overview: a resolved report leaves the list', (await call('league_overview', T.viewer, NOW)).problems.length === 1);

// ---------- Fields ----------
const fp = await call('fields_page', T.viewer, NOW);
const fc = (id) => fp.sites.flatMap((s) => s.fields).find((f) => f.id === id);
ok('Fields: every site, in use or not, in order', fp.sites.map((s) => s.short_name).join() === 'Empty,North,Old,River', fp.sites.map((s) => s.short_name).join());
ok('Fields: a field not in use, or on a site not in use, says so', fc(F.off).active === false && fc(F.old).active === false && fc(F.ne).active === true);
ok('Fields: short facts lines, nothing about checks', fc(F.ne).facts === '60 ft bases · rubber 46 · grass and dirt'
  && fc(F.nw).facts === 'practice only · 60, 70 ft bases · nail down rubber · grass and dirt'
  && fc(F.r1).facts === '60 ft bases · rubber 35, 46 · lights · turf'
  && fc(F.r2).facts === 'practice only · no base pegs · rubber 35 · grass' && fc(F.r3).facts === 'grass and dirt',
  JSON.stringify([fc(F.ne).facts, fc(F.nw).facts, fc(F.r1).facts, fc(F.r2).facts, fc(F.r3).facts]));
ok('Fields: the board-set status only: River 1 closed, River 3 open problem resolved, a site-wide report on the site',
  fc(F.r1).closed?.reason === 'Standing water by second base' && fc(F.r3).problems === 0 && fc(F.ne).closed === null
  && fp.sites.find((s) => s.id === SI.river).problems === 1, JSON.stringify(fc(F.r1).closed));
const fpText = JSON.stringify(fp);
ok('Fields: no warning, missing list, needs count or insurance anywhere in it', !/warnings|missing|"needs"|insurance|not_agreed/.test(fpText));

// ---------- To do ----------
const td = await call('todo_list', T.crew);
const ts = (id) => td.sites.find((s) => s.id === id);
ok('To do: only sites in use with something blank (North is complete, Old and Empty are not in use)',
  td.sites.map((s) => s.name).join() === 'River Park', td.sites.map((s) => s.name).join());
ok("To do: River Park's blank getting-in facts, in order; never the gate and lot or the restrooms (they may never be known)",
  JSON.stringify(ts(SI.river).blanks) === '["address","parking"]', JSON.stringify(ts(SI.river).blanks));
const tf = (id) => ts(SI.river).fields.find((f) => f.id === id);
ok('To do: each field with its blanks; a field not in use is left out',
  JSON.stringify(tf(F.r2).blanks) === '["bases","lights","gear"]' && JSON.stringify(tf(F.r3).blanks) === '["base_feet","rubber_feet","bases","lights","gear"]'
  && !tf(F.r1) && !tf(F.off), JSON.stringify(ts(SI.river).fields));
ok('To do: counts', td.counts.fields === 2 && td.counts.sites === 1 && td.counts.items === 2 + 3 + 5, JSON.stringify(td.counts));
ok('To do: the stored needs are not part of it', !JSON.stringify(td).includes('need'));

// filling facts in empties it: no stored status, nothing to clear by hand. An address nobody has checked stays on as
// one to check, counted once, as Season setup's "Missing facts" counts it. A checked address and parking are enough:
// the gate and the restrooms stay blank and the site still leaves To do.
await call('edit_site', T.crew, U(), SI.river, JSON.stringify({ address: '2 Test Way', parking_note: 'Street' }));
const tdC = await call('todo_list', T.crew);
const missingLine = (await call('board_status', T.crew, NOW)).lines.find((l) => l.key === 'missing')?.text || '';
ok('To do: an address on file that nobody has checked is listed to check, once',
  JSON.stringify(tdC.sites.find((x) => x.id === SI.river).blanks) === '["address_check"]' && tdC.counts.items === 1 + 3 + 5, JSON.stringify(tdC.counts));
ok('To do counts addresses as Season setup does, for the sites in use (Season setup also counts Empty Park, active with no field in use)',
  /Missing facts: 2 addresses/.test(missingLine) && tdC.sites.filter((x) => x.blanks.some((b) => b === 'address' || b === 'address_check')).length === 1, missingLine);
await call('edit_site', T.crew, U(), SI.river, JSON.stringify({ address_confirmed: true }));
ok('To do: a site with only its gate and restrooms blank is not on it', (await call('todo_list', T.crew)).sites.find((x) => x.id === SI.river).blanks.length === 0
  && (await one(`select access_note, restrooms from fs.sites where id = $1`, [SI.river])).access_note === null);
await call('edit_site', T.crew, U(), SI.river, JSON.stringify({ access_note: 'Main gate', restrooms: 'None' }));
await call('edit_field', T.crew, U(), F.r2, JSON.stringify({ bases: 'none', lights_confirmed: true }));
await call('edit_gear', T.crew, U(), F.r2, 'chalk', JSON.stringify({ state: 'no' }));
const td2 = await call('todo_list', T.crew);
ok('To do: filling a site and a field in takes them off at once', td2.sites.length === 1 && td2.sites[0].blanks.length === 0
  && td2.sites[0].fields.map((f) => f.id).join() === F.r3 && td2.counts.fields === 1 && td2.counts.items === 5, JSON.stringify(td2));
await call('edit_field', T.crew, U(), F.r3, JSON.stringify({ base_feet: [60], rubber_feet: [46], bases: 'old', has_lights: true }));
await call('edit_gear', T.crew, U(), F.r3, 'bases', JSON.stringify({ state: 'shared', kept_in: 'City shed' }));
const td3 = await call('todo_list', T.viewer);
ok('To do: empty when every field and site in use is filled in', td3.sites.length === 0 && td3.counts.fields === 0 && td3.counts.items === 0, JSON.stringify(td3));
ok('Overview: To do agrees', JSON.stringify((await call('league_overview', T.viewer, NOW)).todo) === JSON.stringify(td3.counts));
await q(`update fs.fields set active = true where id = $1`, [F.off]);
ok('To do: a field brought back into use shows its blanks again', (await call('todo_list', T.viewer)).counts.fields === 1);
await q(`update fs.fields set active = false where id = $1`, [F.off]);
// the pitching rubber: blank only when no distance and no nail down rubber, as the field page reads it
await q(`update fs.fields set rubber_feet = null, rubber_nail_down = true where id = $1`, [F.r3]);
ok('To do: no distance but "nail down rubber" ticked is not blank (the field page shows "Nail down")',
  (await call('todo_list', T.viewer)).counts.items === 0 && (await call('fields_page', T.viewer, NOW)).sites.flatMap((s) => s.fields).find((f) => f.id === F.r3).facts.includes('nail down rubber'));
await q(`update fs.fields set rubber_nail_down = false where id = $1`, [F.r3]);
const tdR = await call('todo_list', T.viewer);
ok('To do: no distance and no nail down rubber is blank', JSON.stringify(tdR.sites[0]?.fields[0]?.blanks) === '["rubber_feet"]', JSON.stringify(tdR));
await q(`update fs.fields set rubber_feet = '{46}' where id = $1`, [F.r3]);

// ---------- policies ----------
const lp = await call('league_policies', T.viewer);
ok('Policies: newest first, period and where each was read', lp.policies.map((p) => p.year).join() === '2027,2026'
  && lp.policies[0].covers_from === '2027-01-01' && lp.policies[0].covers_to === '2028-01-01' && lp.policies[0].source === 'Data Center, made up, read Dec 9');

// ---------- certificates: the day each was entered ----------
await q(`insert into fs.insurance_certs (owner_id, covers_from, covers_to, entered_by, entered_at) values ($1,'2027-01-01','2028-01-01',$2,'2026-12-12 01:30:00+00')`, [O.city, P.sched]);
const cdt = await call('cert_dates', T.viewer);
ok('Certificates: a certificate not delivered yet carries the day it was entered, in league time', cdt.certs.length === 1
  && cdt.certs[0].owner === O.city && cdt.certs[0].entered_on === '2026-12-11', JSON.stringify(cdt));

// ---------- reading changes nothing ----------
const logN = Number(await val(`select count(*) from fs.log`));
for (const [fn, args] of READS) await call(fn, T.sched, ...args);
ok('Reading the new calls writes nothing (no log line, no row)', Number(await val(`select count(*) from fs.log`)) === logN);
const rows = async () => JSON.stringify(await q(`select (select count(*) from fs.calendar) c, (select count(*) from fs.issues) i,
  (select count(*) from fs.needs) n, (select count(*) from fs.outbox) o, (select max(made_at) from fs.issues) m`));
const r0 = await rows();
for (const [fn, args] of READS) await call(fn, T.crew, ...args);
ok('Reading the new calls adds or changes no row', (await rows()) === r0);
const sql205 = readFileSync(join(DB_DIR, '205_board_pass.sql'), 'utf8').replace(/--.*$/gm, '');
ok('The board pass file adds, changes or drops no table and writes no row (no create, alter or drop table; no insert, update or delete)',
  sql205.length > 0 && !/\b(create|alter|drop)\s+table\b|\binsert\s+into\b|\bupdate\s+fs\.|\bdelete\s+from\b|\btruncate\b/i.test(sql205));
ok('The board pass file only adds functions', (sql205.match(/^create\s+\w+/gim) || []).every((c) => /^create\s+function$/i.test(c)));
const sql206 = readFileSync(join(DB_DIR, '206_getting_in.sql'), 'utf8').replace(/--.*$/gm, '');
ok('206 adds, changes or drops no table and writes no row; it only replaces two functions (To do blanks, the Overview)',
  !/\b(create|alter|drop)\s+table\b|\binsert\s+into\b|\bupdate\s+fs\.|\bdelete\s+from\b|\btruncate\b/i.test(sql206)
  && JSON.stringify((sql206.match(/^create\s+or\s+replace\s+function\s+[\w.]+/gim) || []).map((c) => c.split(/\s+/).pop()))
     === '["fs.site_blanks","fs_api.league_overview"]' && (sql206.match(/^create\s+\w+/gim) || []).length === 2);
const rights206 = await one(`select has_function_privilege('${API_ROLE}','fs_api.league_overview(text,timestamp)','execute') a,
  has_function_privilege('anon','fs_api.league_overview(text,timestamp)','execute') b, has_function_privilege('${API_ROLE}','fs.site_blanks(uuid)','execute') c`);
ok('206: the API role still runs the Overview, not the helper; anon runs neither', rights206.a && !rights206.b && !rights206.c, JSON.stringify(rights206));

// ---------- words ----------
const all = JSON.stringify([await call('league_overview', T.sched, NOW), await call('fields_page', T.sched, NOW), await call('todo_list', T.sched), lp,
  await call('site_problems', T.sched, SI.river, NOW), await call('cert_dates', T.sched)]);
ok('No em or en dash and never "BLS" alone in what the new calls return', !/[–—]/.test(all) && !/\bBLS\b(?! Little League)/.test(all));
rep.done();
