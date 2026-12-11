// Divisions on fields (fs/db/207, owner's decisions of Dec 11): recommended from the sizes every time they are read,
// people's changes stored with who and when and kept through size changes, Back to recommended, a nail down rubber
// and no base pegs each their own category, who may change what (every board member: division fits, a field's facts
// and gear; owners, requests, insurance and contacts as before), every change in the field's history, and the page's
// own model (fields/league/js/fieldviews.js) counting the same as the database.
// Part 1: a made-up league with fields shaped like the preview's cases (a 90 ft only field, a 60 and 90 ft field, a
// 35 and 46 ft rubber games field, nail down, no pegs, sizes not known). Part 2, on the Mac with the ops files only:
// the same cases by name on the real import (Bill Heath, Mountain View 90, Allan Yorke 1 and 4, Gratzer 1), the counts
// per division, and the preview's numbers where the owner's rubber and pegs decisions change them.
import { existsSync, readFileSync } from 'node:fs';
import { freshDb, reporter, API_ROLE, U } from './lib.mjs';

// The page's own module, as the browser loads it (the repo's package is not ES modules, so it comes in as data).
const FV = await import('data:text/javascript;base64,' + Buffer.from(readFileSync(new URL('../../fields/league/js/fieldviews.js', import.meta.url))).toString('base64'));

const rep = reporter('divisions on fields');
const ok = rep.ok;
const layout = process.env.FS_LAYOUT || 'hosted';
const { q, one, val, err } = await freshDb({ layout });
const NOW = '2026-12-13 10:00';
const call = async (fn, tok, ...args) => (await one(`select fs_api.${fn}(${[tok, ...args].map((_, i) => '$' + (i + 1)).join(',')}) r`, [tok, ...args])).r;
const j = (x) => (typeof x === 'object' && x !== null ? JSON.stringify(x) : x);
const write = (fn, tok, ...args) => call(fn, tok, U(), ...args.map(j));
const attempt = (fn, tok, ...args) => { const ps = [tok, U(), ...args.map(j)]; return err(`select fs_api.${fn}(${ps.map((_, i) => '$' + (i + 1)).join(',')})`, ps); };

// ---------- a made-up league ----------
await q(`insert into fs.league values (true,'BLS Little League','BLSLL','America/Los_Angeles','blslittleleague.org','scheduler@blslittleleague.org')`);
const S = await val(`insert into fs.seasons (name, first_day, last_day, status) values ('Spring 2027','2027-02-15','2027-06-26','setup') returning id`);
const DIVS = [['baseball', 'Tee Ball', 60, null], ['baseball', 'Coach Pitch', 60, null], ['baseball', 'AA', 60, 46], ['baseball', 'AAA', 60, 46, 'Minors'],
  ['baseball', 'Majors', 60, 46], ['baseball', '50/70', 70, 50, 'Intermediate'], ['baseball', 'Juniors', 90, 60, null, 6], ['softball', 'Coach Pitch', 60, null],
  ['softball', 'AA', 60, 35], ['softball', 'AAA', 60, 35, 'Minors'], ['softball', 'Majors', 60, 40], ['softball', 'Juniors', 60, 43], ['challenger', 'Challenger', 60, null]];
const D = {};
for (const [i, [sport, name, base, rubber, also, inches]] of DIVS.entries()) {
  D[`${sport[0]}-${name}`] = await val(`insert into fs.divisions (season_id, sport, name, base_feet, rubber_feet, also_called, rubber_inches, sort)
    values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [S, sport, name, base, rubber, also ?? null, inches ?? null, i + 1]);
}
const ID = Object.fromEntries(Object.entries(D).map(([k, v]) => [v, k]));
const P = {}, T = {};
for (const k of ['sched', 'crew', 'viewer', 'umplead', 'coach', 'ump', 'stranger']) {
  P[k] = await val(`insert into fs.people (name, email) values ($1,$2) returning id`, [k[0].toUpperCase() + k.slice(1) + ' Person', k + '@example.org']);
  T[k] = await val(`select fs.new_session($1)`, [P[k]]);
}
await q(`insert into fs.roles (person_id, role) values ($1,'scheduler'),($2,'fields_crew'),($3,'viewer'),($4,'umpire_lead')`, [P.sched, P.crew, P.viewer, P.umplead]);
const team = await val(`insert into fs.teams (season_id, division_id, name) values ($1,$2,'Bears') returning id`, [S, D['b-Majors']]);
await q(`insert into fs.team_coaches (team_id, person_id) values ($1,$2)`, [team, P.coach]);
await q(`insert into fs.umpires (person_id, cleared_on) values ($1,'2027-01-01')`, [P.ump]);
const O = await val(`insert into fs.owners (name, kind) values ('Test City','city') returning id`);
const SI = await val(`insert into fs.sites (key, name, short_name, owner_id) values ('test-park','Test Park','Test',$1) returning id`, [O]);
const OFF = await val(`insert into fs.sites (key, name, short_name, owner_id, active) values ('old-park','Old Park','Old',$1,false) returning id`, [O]);
const field = (key, name, extra = {}) => val(`insert into fs.fields (key, site_id, name, base_feet, rubber_feet, rubber_nail_down, use, active)
  values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [key, extra.site ?? SI, name, extra.base ?? null, extra.rubber ?? null, extra.nail ?? false,
  extra.use ?? 'game_practice', extra.active ?? true]);
const F = {
  ninety: await field('ninety', 'Ninety', { base: '{90}', rubber: '{60}' }),                     // a 90 ft only field (Bill Heath)
  mv: await field('mv', 'Sixty Ninety', { base: '{60,90}', rubber: '{60}' }),                     // 60 and 90 ft pegs (Mountain View 90)
  ay1: await field('ay1', 'One', { base: '{60}', rubber: '{35,46}' }),                            // 35 and 46 ft rubbers (Allan Yorke 1)
  ay4: await field('ay4', 'Four', { base: '{60}', rubber: '{35}' }),                              // Allan Yorke 4
  nail: await field('nail', 'Nail', { base: '{60}', rubber: '{}', nail: true }),                  // nail down, no distance
  nailnull: await field('nailnull', 'Nail Two', { base: '{60}', nail: true }),                    // nail down, rubber column empty
  nailprac: await field('nailprac', 'Nail Practice', { base: '{60}', rubber: '{}', nail: true, use: 'practice' }), // nail down, practice only (Bonney Lake Elementary South)
  naildist: await field('naildist', 'Back', { base: '{60,70,80}', rubber: '{54}', nail: true }), // 54 ft or nail down (Lakeridge Back)
  nail46: await field('nail46', 'Nail Six', { base: '{60}', rubber: '{46}', nail: true }),        // a real distance and nail down
  pegs: await field('pegs', 'Pegs', { base: '{}', rubber: '{35}', use: 'practice' }),            // no base pegs (Lake Jane)
  sizes: await field('sizes', 'Sizes', {}),                                                       // base distance not known (Gratzer 1)
  prac: await field('prac', 'Practice', { base: '{60}', rubber: '{46}', use: 'practice' }),
  gone: await field('gone', 'Gone', { base: '{60}', active: false }),
  oldsite: await field('oldsite', 'Field', { base: '{60}', site: OFF }),
};
const cells = async (f) => Object.fromEntries((await q(`select division_id, fit from fs.fit_cells($1, $2)`, [S, f])).map((r) => [ID[r.division_id], r.fit]));
const only = async (f, want) => { const c = await cells(f); return Object.entries(c).filter(([, v]) => v != null && v !== 'no').map(([k, v]) => `${k}:${v}`).sort().join(' ') === want.split(/ (?=[bsc]-)/).sort().join(' '); };

// ---------- the recommendation ----------
ok('a 90 ft only field: baseball Juniors only, games and practice (the preview\'s Bill Heath)', await only(F.ninety, 'b-Juniors:both'), JSON.stringify(await cells(F.ninety)));
ok('a 60 and 90 ft field: the 60 ft divisions and Juniors; games only where no pitcher or the rubber matches (Mountain View 90)',
  await only(F.mv, 'b-Tee Ball:both b-Coach Pitch:both b-AA:p b-AAA:p b-Majors:p b-Juniors:both s-Coach Pitch:both s-AA:p s-AAA:p s-Majors:p s-Juniors:p c-Challenger:both')
  && (await cells(F.mv))['b-50/70'] === 'no', JSON.stringify(await cells(F.mv)));
ok('35 and 46 ft rubbers: baseball AA to Majors and softball AA, AAA games; softball Majors practice only', await only(F.ay1,
  'b-Tee Ball:both b-Coach Pitch:both b-AA:both b-AAA:both b-Majors:both s-Coach Pitch:both s-AA:both s-AAA:both s-Majors:p s-Juniors:p c-Challenger:both'));
ok('practice only field: every fitting division practice only', await only(F.prac,
  'b-Tee Ball:p b-Coach Pitch:p b-AA:p b-AAA:p b-Majors:p s-Coach Pitch:p s-AA:p s-AAA:p s-Majors:p s-Juniors:p c-Challenger:p'));
ok('nail down, no distance: a division with a pitcher is practice only, one with none plays games (decision 3)', await only(F.nail,
  'b-Tee Ball:both b-Coach Pitch:both b-AA:p b-AAA:p b-Majors:p s-Coach Pitch:both s-AA:p s-AAA:p s-Majors:p s-Juniors:p c-Challenger:both')
  && await only(F.nailnull, 'b-Tee Ball:both b-Coach Pitch:both b-AA:p b-AAA:p b-Majors:p s-Coach Pitch:both s-AA:p s-AAA:p s-Majors:p s-Juniors:p c-Challenger:both'));
ok('nail down with a real distance uses the distance (46 ft: baseball AA to Majors games; 54 ft: no division\'s, so practice)',
  (await cells(F.nail46))['b-AA'] === 'both' && (await cells(F.nail46))['s-AA'] === 'p'
  && (await cells(F.naildist))['b-Majors'] === 'p' && (await cells(F.naildist))['b-50/70'] === 'p' && (await cells(F.naildist))['b-Tee Ball'] === 'both');
ok('no base pegs: nothing recommended, every division set by hand (decision 4)', Object.values(await cells(F.pegs)).every((v) => v === null));
ok('base distance not known: nothing recommended until it is filled in', Object.values(await cells(F.sizes)).every((v) => v === null));
const why = Object.fromEntries((await q(`select f.key, fs.fit_why(f) w from fs.fields f`)).map((r) => [r.key, r.w]));
ok('why: sizes needed, no pegs, nail down games by hand; a nail down field with a distance is not', why.sizes === 'sizes' && why.pegs === 'pegs'
  && why.nail === 'nail' && why.nailnull === 'nail' && why.naildist === null && why.nail46 === null && why.ay1 === null, JSON.stringify(why));
ok('why: a practice only nail down field has no games to set by hand (nothing to say), and plays practice where the base fits',
  why.nailprac === null && await only(F.nailprac, 'b-Tee Ball:p b-Coach Pitch:p b-AA:p b-AAA:p b-Majors:p s-Coach Pitch:p s-AA:p s-AAA:p s-Majors:p s-Juniors:p c-Challenger:p'), JSON.stringify(why));
const blanks = Object.fromEntries((await q(`select f.key, fs.field_blanks(f.id) b from fs.fields f`)).map((r) => [r.key, r.b]));
ok('a nail down rubber is known: never "rubber not known" on To do; no pegs is known: never a base blank',
  !blanks.nail.includes('rubber_feet') && !blanks.nailnull.includes('rubber_feet') && !blanks.pegs.includes('base_feet') && blanks.sizes.includes('base_feet'), JSON.stringify(blanks));
ok('nothing is stored: field_fits is empty after every read', +(await val(`select count(*) from fs.field_fits`)) === 0);

// ---------- the reads ----------
const fv = await call('field_views', T.viewer, NOW);
ok('field_views: the fields in use only (not a field out of use, nor one at a site out of use)', fv.fields.length === 12
  && !fv.fields.some((f) => ['gone', 'oldsite'].includes(f.key)) && fv.sites.length === 1);
ok('field_views: the season and its divisions in the board\'s order, with the other name and the inches', fv.season.name === 'Spring 2027'
  && fv.divisions.map((d) => d.sport[0] + d.name).join() === DIVS.map(([s, n]) => s[0] + n).join()
  && fv.divisions[3].also === 'Minors' && fv.divisions[6].rubber_inches === 6 && fv.divisions[6].rubber_feet === 60, JSON.stringify(fv.divisions.slice(0, 7)));
ok('field_views: each field\'s facts, why, and the recommendation for every division', fv.fields.every((f) => Object.keys(f.rec).length === 13)
  && fv.fields.find((f) => f.key === 'nail').why === 'nail' && fv.fields.find((f) => f.key === 'nail').nail_down === true
  && fv.fields.find((f) => f.key === 'ay1').rec[D['s-Majors']] === 'p' && fv.can_change === true);
const fd0 = await call('field_divisions', T.viewer, F.ay1);
ok('field_divisions: every division with what holds, no choice yet, no change yet', fd0.divisions.length === 13 && fd0.divisions.every((d) => d.mine === null)
  && fd0.divisions.find((d) => d.id === D['s-Majors']).fit === 'p' && fd0.changes.length === 0 && fd0.can_change === true && fd0.why === null && !!fd0.today);
ok('field_divisions: a field that is not there is not found', (await err(`select fs_api.field_divisions($1,$2)`, [T.viewer, U()]))?.includes('not_found'));

// ---------- the page counts what the database says ----------
function agree(fvData, cellRows) {
  const m = FV.model(fvData);
  const bad = [];
  for (const d of m.divisions) {
    const c = FV.divCounts(m.fields, d);
    const rows = cellRows.filter((r) => r.division_id === d.id);
    const games = rows.filter((r) => r.fit === 'g' || r.fit === 'both').length, prac = rows.filter((r) => r.fit === 'p' || r.fit === 'both').length;
    if (c.games !== games || c.practice !== prac) bad.push(`${FV.dname(d)} page ${c.games}/${c.practice} db ${games}/${prac}`);
    for (const f of m.fields) { const r = rows.find((x) => x.field_id === f.id); if ((r?.fit ?? null) !== FV.eff(f, d)) bad.push(`${f.key} ${FV.dname(d)}`); }
  }
  return bad;
}
const liveCells = async () => q(`select c.* from fs.fit_cells($1) c join fs.fields f on f.id = c.field_id join fs.sites s on s.id = f.site_id where f.active and s.active`, [S]);
ok('the page\'s model counts every division as the database does (games, practice), cell by cell', agree(fv, await liveCells()).length === 0, agree(fv, await liveCells()).join('; '));

// ---------- people's changes: a viewer adds a 40 ft rubber, then says No, then Back to recommended ----------
const facts = await write('edit_field', T.viewer, F.ay1, { rubber_feet: [35, 40, 46] });
ok('a viewer fills in a size (a 40 ft rubber on the 35, 46 ft field)', facts.changed.after.rubber_feet.join() === '35,40,46');
ok('the 40 ft rubber brings softball Majors games there by itself, nothing stored', (await cells(F.ay1))['s-Majors'] === 'both'
  && +(await val(`select count(*) from fs.field_fits`)) === 0);
const rq = U();
const no1 = await call('set_fit', T.viewer, rq, F.ay4, D['s-Majors'], 'no');
const no2 = await call('set_fit', T.viewer, rq, F.ay4, D['s-Majors'], 'no');
const row = await one(`select practice, games, set_by, set_at from fs.field_fits where field_id = $1 and division_id = $2`, [F.ay4, D['s-Majors']]);
ok('a person\'s No is stored with who and when', no1.changed === true && no1.fit === 'no' && row.practice === false && row.games === false
  && row.set_by === P.viewer && !!row.set_at, JSON.stringify(row));
ok('a repeated tap returns the first answer and changes nothing twice', JSON.stringify(no2) === JSON.stringify(no1)
  && +(await val(`select count(*) from fs.log where action = 'fit_set'`)) === 1);
const lg = await one(`select person_id, at, detail from fs.log where action = 'fit_set' order by id desc limit 1`);
ok('the change is one log line: who, when, the division, before and after', lg.person_id === P.viewer && !!lg.at && lg.detail.division === D['s-Majors']
  && lg.detail.division_name === 'Softball Majors' && lg.detail.before.fit === 'p' && lg.detail.before.set === false
  && lg.detail.after.fit === 'no' && lg.detail.after.set === true, JSON.stringify(lg.detail));
await write('edit_field', T.umplead, F.ay4, { rubber_feet: [35, 40] });
ok('the sizes change (a 40 ft rubber too): the recommendation follows, the person\'s No stays', (await one(`select rec, mine, fit from fs.fit_cells($1,$2) where division_id = $3`, [S, F.ay4, D['s-Majors']])).rec === 'both'
  && (await cells(F.ay4))['s-Majors'] === 'no');
const back = await write('set_fit', T.umplead, F.ay4, D['s-Majors'], 'rec');
ok('Back to recommended (the umpire lead): the row goes, games and practice again, logged', back.changed === true && back.fit === 'both' && back.mine === null
  && (await cells(F.ay4))['s-Majors'] === 'both' && +(await val(`select count(*) from fs.field_fits`)) === 0
  && (await one(`select detail from fs.log where action = 'fit_set' order by id desc limit 1`)).detail.after.set === false);
await write('set_fit', T.viewer, F.ay4, D['s-Majors'], 'p');
const pickRec = await write('set_fit', T.viewer, F.ay4, D['s-Majors'], 'both');
ok('picking the recommended answer is no choice at all: the row goes (the field keeps following its sizes)', pickRec.mine === null
  && +(await val(`select count(*) from fs.field_fits`)) === 0);
const same = await write('set_fit', T.viewer, F.ay4, D['s-Majors'], 'both');
ok('picking what already holds changes nothing and logs nothing', same.changed === false
  && +(await val(`select count(*) from fs.log where action = 'fit_set'`)) === 4);
ok('a choice word the database does not know is refused', (await attempt('set_fit', T.viewer, F.ay4, D['s-Majors'], 'maybe'))?.includes('bad_value'));
// a division of another season (a page left open over a season change): refused, nothing stored, nothing logged
const S0 = await val(`insert into fs.seasons (name, first_day, last_day, status) values ('Fall 2026','2026-08-15','2026-11-01','archived') returning id`);
const D0 = await val(`insert into fs.divisions (season_id, sport, name, base_feet) values ($1,'baseball','Majors',60) returning id`, [S0]);
const fitsBefore = +(await val(`select count(*) from fs.field_fits`)), logBefore = +(await val(`select count(*) from fs.log where action = 'fit_set'`));
ok('a division of another season is not found: no choice stored, no log line', (await attempt('set_fit', T.viewer, F.ay4, D0, 'no'))?.includes('not_found')
  && +(await val(`select count(*) from fs.field_fits`)) === fitsBefore && +(await val(`select count(*) from fs.log where action = 'fit_set'`)) === logBefore);

// set by hand: no pegs; games by hand: nail down
await write('set_fit', T.viewer, F.pegs, D['b-Tee Ball'], 'p');
await write('set_fit', T.viewer, F.nail, D['s-Majors'], 'both');
ok('no pegs: a person sets a division by hand, stored as a choice', (await cells(F.pegs))['b-Tee Ball'] === 'p' && (await cells(F.pegs))['b-AA'] === null);
ok('nail down: games set by hand for a division with a pitcher', (await cells(F.nail))['s-Majors'] === 'both' && (await cells(F.nail))['b-AA'] === 'p');
const cleared = await write('clear_fits', T.viewer, F.pegs);
ok('Back to recommended for a whole field: every choice there goes, one log line each, and says what it had', cleared.cleared.length === 1
  && cleared.cleared[0].was === 'p' && (await cells(F.pegs))['b-Tee Ball'] === null
  && (await one(`select detail from fs.log where action = 'fit_set' order by id desc limit 1`)).detail.after.fit === null);

// the change list on a field page comes from the stored history
const fd = await call('field_divisions', T.sched, F.ay4);
ok('the field\'s change list: fact and division changes, newest first, each with who and when', fd.changes.length === 5
  && fd.changes[0].action === 'fit_set' && fd.changes[0].by === 'Viewer Person' && !!fd.changes[0].at && !!fd.changes[0].on
  && fd.changes.some((c) => c.action === 'field_edited' && c.by === 'Umplead Person' && c.after.rubber_feet.join() === '35,40')
  && fd.changes[fd.changes.length - 1].division === 'Softball Majors', JSON.stringify(fd.changes.map((c) => [c.action, c.by, c.division])));
const cw = (division, before, after) => FV.changeWords({ action: 'fit_set', division, before, after });
const cwOk = [
  [cw('Softball Majors', { fit: 'p', set: false }, { fit: 'no', set: true }), 'Softball Majors: taken off (was practice only)'],
  [cw('Baseball Tee Ball', { fit: 'no', set: false }, { fit: 'both', set: true }), 'Baseball Tee Ball: now games and practice (was not here)'],
  [cw('Baseball AA', { fit: 'p', set: false }, { fit: 'g', set: true }), 'Baseball AA: now games only (was practice only)'],
  [cw('Baseball Tee Ball', { fit: null, set: false }, { fit: 'p', set: true }), 'Baseball Tee Ball: set to practice only'],
  [cw('Baseball Tee Ball', { fit: null, set: false }, { fit: 'no', set: true }), 'Baseball Tee Ball: set to not here'],
  [cw('Softball Majors', { fit: 'no', set: true }, { fit: 'both', set: false }), 'Softball Majors: back to recommended, games and practice'],
  [cw('Softball Majors', { fit: 'both', set: true }, { fit: 'no', set: false }), 'Softball Majors: back to recommended, not here'],
  [cw('Baseball Tee Ball', { fit: 'p', set: true }, { fit: null, set: false }), 'Baseball Tee Ball: cleared'],
].filter(([got, want]) => got !== want);
ok('the page words each change from the history ("not here" and "not set" have their own words; no pegs clears)',
  FV.changeWords(fd.changes.find((c) => c.action === 'field_edited')) === 'Rubber: 35 ft to 35, 40 ft' && cwOk.length === 0, JSON.stringify(cwOk));
ok('the page still agrees with the database after the changes', agree(await call('field_views', T.crew, NOW), await liveCells()).length === 0);

// a person's choice shows on the reads with who and when
await write('set_fit', T.viewer, F.mv, D['b-AA'], 'g');
const fvAfter = await call('field_views', T.viewer, NOW);
const mvRow = fvAfter.fields.find((f) => f.key === 'mv');
ok('field_views carries a choice with who and when; the recommendation stays beside it', mvRow.mine[D['b-AA']].v === 'g' && mvRow.mine[D['b-AA']].by === 'Viewer Person'
  && !!mvRow.mine[D['b-AA']].at && mvRow.rec[D['b-AA']] === 'p');

// practice booking reads what holds now (no stored row needed; a person's No refuses it)
ok('booking reads the fit that holds now, recommended or chosen', (await val(`select fs.fit_now($1,$2)`, [F.ay1, D['b-Majors']])) === 'both'
  && (await val(`select fs.fit_now($1,$2)`, [F.ninety, D['b-Majors']])) === 'no' && (await val(`select fs.fit_now($1,$2)`, [F.mv, D['b-AA']])) === 'g'
  && /fs\.fit_now\(p_field, d\.id\)/.test(await val(`select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'fs' and p.proname = 'book_one'`)));

// ---------- who may change what (decision 2) ----------
const member = ['use', 'surface', 'base_feet', 'rubber_feet', 'rubber_nail_down', 'bases', 'has_lights', 'lights_confirmed'];
for (const who of ['viewer', 'umplead']) {
  const ff = await call('edit_form', T[who], 'field', F.prac);
  const gf = await call('edit_form', T[who], 'gear', F.prac);
  const sf = await call('edit_form', T[who], 'site', SI);
  ok(`${who}: the field form offers the facts (and nothing else), the gear form the gear, the site form nothing`,
    JSON.stringify([...ff.can_edit].sort()) === JSON.stringify([...member].sort()) && gf.can_edit.includes('state') && gf.can_edit.includes('kept_in')
    && sf.can_edit.length === 0 && !('owner_contact' in sf.record), JSON.stringify(ff.can_edit));
  const okFacts = [];
  okFacts.push(await attempt('edit_field', T[who], F.prac, { base_feet: [60, 70], rubber_feet: [46, 50], rubber_nail_down: true }));
  okFacts.push(await attempt('edit_field', T[who], F.prac, { has_lights: true, lights_confirmed: true, surface: 'turf', use: 'game_practice', bases: 'old' }));
  okFacts.push(await attempt('edit_gear', T[who], F.prac, 'bases', { state: 'yes', kept_in: 'Shed' }));
  okFacts.push(await attempt('set_fit', T[who], F.prac, D['b-AA'], 'no'));
  okFacts.push(await attempt('clear_fits', T[who], F.prac));
  ok(`${who}: may change a field's facts, its gear and its divisions`, okFacts.every((e) => e === null), JSON.stringify(okFacts));
  const refused = [
    await attempt('edit_field', T[who], F.prac, { notes: 'x' }), await attempt('edit_field', T[who], F.prac, { active: false }),
    await attempt('edit_field', T[who], F.prac, { size_confirmed: true }), await attempt('edit_site', T[who], SI, { parking_note: 'x' }),
    await attempt('edit_owner', T[who], O, { notes: 'x' }), await attempt('add_owner_contact', T[who], O, { name: 'X' }),
    await attempt('add_need', T[who], { title: 'x', kind: 'gear' }),
    await err(`select fs_api.add_certificate($1,$2,$3,'2027-01-01','2028-01-01')`, [T[who], U(), O]),
  ];
  ok(`${who}: still may not change notes, use this season, sizes checked, a site, an owner, a contact, a need or insurance`,
    refused.every((e) => e?.includes('not_allowed')), JSON.stringify(refused));
}
for (const who of ['coach', 'ump', 'stranger']) {
  const tries = [await attempt('set_fit', T[who], F.ay1, D['b-AA'], 'no'), await attempt('clear_fits', T[who], F.ay1),
    await attempt('edit_field', T[who], F.ay1, { base_feet: [60] }), await attempt('edit_gear', T[who], F.ay1, 'bases', { state: 'yes' }),
    await err(`select fs_api.field_views($1)`, [T[who]]), await err(`select fs_api.field_divisions($1,$2)`, [T[who], F.ay1])];
  ok(`${who}: refused on every division and fact call`, tries.every((e) => e?.includes('not_allowed')), JSON.stringify(tries));
}
ok('signed out: sign in', (await attempt('set_fit', 'nope', F.ay1, D['b-AA'], 'no'))?.includes('sign_in'));
const me = await call('me', T.viewer), meCoach = await call('me', T.coach);
ok('me: a board member may change field facts ("facts"); a coach may not; edits unchanged', me.facts === true && me.edits === 'none' && meCoach.facts === false);
const logged = await q(`select l.person_id, l.at, l.action from fs.log l where l.action in ('field_edited','gear_edited','fit_set') and l.person_id = $1`, [P.viewer]);
ok('every change a board member made is in the log with who and when', logged.length >= 8 && logged.every((l) => l.person_id === P.viewer && !!l.at));
const rights = await one(`select has_function_privilege('${API_ROLE}','fs_api.set_fit(text,uuid,uuid,uuid,text)','execute') a,
  has_function_privilege('${API_ROLE}','fs_api.field_views(text,timestamp)','execute') b, has_function_privilege('anon','fs_api.set_fit(text,uuid,uuid,uuid,text)','execute') c,
  has_function_privilege('${API_ROLE}','fs.fit_rec(fs.fields,fs.divisions)','execute') d, has_table_privilege('${API_ROLE}','fs.field_fits','select') e`);
ok('rights: the API role runs the new calls, not their helpers, reads no table; anon runs nothing', rights.a && rights.b && !rights.c && !rights.d && !rights.e, JSON.stringify(rights));

// ---------- the table and the words ----------
ok('a division name is one per sport in a season (baseball AA and softball AA), twice in one sport is refused',
  (await err(`insert into fs.divisions (season_id, sport, name) values ($1,'softball','Tee Ball')`, [S])) === null
  && (await err(`insert into fs.divisions (season_id, sport, name) values ($1,'baseball','AA')`, [S]))?.includes('duplicate'));
const words = JSON.stringify([await call('field_views', T.sched, NOW), await call('field_divisions', T.sched, F.ay4)]);
ok('no em or en dash and never "BLS" alone in what the calls return', !/[–—]/.test(words) && !/\bBLS\b(?! Little League)/.test(words));

// ---------- part 2: the real import ----------
const { SOURCES, buildPreviewDb } = await import('../lib/preview.mjs');
if (layout !== 'hosted' || process.env.FS_PG17_HOST || !Object.values(SOURCES).every((p) => existsSync(p))) {
  rep.pending('real import: the preview\'s cases by name and the counts per division', layout !== 'hosted' || process.env.FS_PG17_HOST ? 'runs once, in memory, hosted layout' : 'the ops files are only on the build Mac');
} else {
  const { pg, people } = await buildPreviewDb({ apiRole: API_ROLE });
  const rq2 = async (s, p = []) => (await pg.query(s, p)).rows;
  const tok = (await rq2('select fs.new_session($1) t', [people.viewer.id]))[0].t;
  const rcall = async (fn, ...args) => (await rq2(`select fs_api.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) r`, args.map(j)))[0].r;
  const did = Object.fromEntries((await rq2(`select id, sport, name from fs.divisions`)).map((r) => [`${r.sport[0]}-${r.name}`, r.id]));
  const fid = async (key) => (await rq2(`select id from fs.fields where key = $1`, [key]))[0].id;
  const season = (await rq2(`select fs.current_season() s`))[0].s;
  const at = async (key) => Object.fromEntries((await rq2(`select c.division_id, c.fit from fs.fit_cells($1,$2) c`, [season, await fid(key)]))
    .map((r) => [Object.keys(did).find((k) => did[k] === r.division_id), r.fit]));
  const on = (c, v) => Object.keys(c).filter((k) => c[k] === v).sort().join(' ');
  const live = async () => rq2(`select c.* from fs.fit_cells($1) c join fs.fields f on f.id = c.field_id join fs.sites s on s.id = f.site_id where f.active and s.active`, [season]);
  // the preview's 12/11 counts, less the games the owner's nail down decision takes away (Bonney Lake Elementary
  // North and Lakeridge Back no longer count a nail down rubber as every pitched distance)
  const EXPECT = { 'b-Tee Ball': [22, 26], 'b-Coach Pitch': [22, 26], 'b-AA': [9, 26], 'b-AAA': [9, 26], 'b-Majors': [9, 26], 'b-50/70': [1, 7], 'b-Juniors': [2, 2],
    's-Coach Pitch': [22, 26], 's-AA': [6, 26], 's-AAA': [6, 26], 's-Majors': [1, 26], 's-Juniors': [0, 26], 'c-Challenger': [22, 26] };
  const rows0 = await live();
  const got = Object.fromEntries(Object.entries(did).map(([k, id]) => [k, [rows0.filter((r) => r.division_id === id && ['g', 'both'].includes(r.fit)).length,
    rows0.filter((r) => r.division_id === id && ['p', 'both'].includes(r.fit)).length]]));
  ok('real import: 13 divisions, and games and practice per division as recommended', Object.keys(did).length === 13
    && Object.entries(EXPECT).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));
  const bh = await at('bill-heath-field');
  ok('real import: Bill Heath (90 ft only) gets only baseball Juniors', on(bh, 'both') === 'b-Juniors' && on(bh, 'p') === '', JSON.stringify(bh));
  const mv = await at('mountain-view-middle-school-90-south');
  ok('real import: Mountain View 90 gets the 60 ft divisions plus Juniors, games only where no pitcher (and Juniors)',
    on(mv, 'both') === 'b-Coach Pitch b-Juniors b-Tee Ball c-Challenger s-Coach Pitch' && on(mv, 'p') === 'b-AA b-AAA b-Majors s-AA s-AAA s-Juniors s-Majors'
    && mv['b-50/70'] === 'no', JSON.stringify(mv));
  ok('real import: Bonney Lake Elementary North (nail down, no distance) is practice only for a division with a pitcher; Lakeridge Back uses its 54 ft',
    (await at('bonney-lake-elementary-north'))['s-Majors'] === 'p' && (await at('bonney-lake-elementary-north'))['b-Tee Ball'] === 'both'
    && (await at('lakeridge-middle-school-70-back'))['b-50/70'] === 'p');
  const why2 = Object.fromEntries((await rq2(`select fs.fit_why(f) w, count(*)::int n from fs.fields f join fs.sites s on s.id = f.site_id where f.active and s.active group by 1`)).map((r) => [r.w, r.n]));
  ok('real import: 6 fields need sizes first, 3 have no base pegs (set by hand), 1 nail down games by hand', why2.sizes === 6 && why2.pegs === 3 && why2.nail === 1, JSON.stringify(why2));
  ok('real import: Bonney Lake Elementary South (practice only, nail down) has no games set by hand; North (games) does',
    (await rq2(`select fs.fit_why(f) w from fs.fields f where key = 'bonney-lake-elementary-south'`))[0].w === null
    && (await rq2(`select fs.fit_why(f) w from fs.fields f where key = 'bonney-lake-elementary-north'`))[0].w === 'nail');
  ok('real import: Lake Jane, Sprouts Holler and Cedar View are the no pegs fields', (await rq2(`select string_agg(f.key, ' ' order by f.key) k from fs.fields f where fs.fit_why(f) = 'pegs' and f.active`))[0].k
    === 'cedar-view-park-grass lake-jane-park-lake-jane-estates-hoa sprouts-holler-park-tehaleh-hoa');
  ok('real import: the page\'s model agrees with the database on every cell', agree(await rcall('field_views', tok), rows0).length === 0, agree(await rcall('field_views', tok), rows0).slice(0, 5).join('; '));
  // a 40 ft rubber on Allan Yorke 1 brings softball Majors games
  await rcall('edit_field', tok, U(), await fid('allen-yorke-1'), { rubber_feet: [35, 40, 46] });
  ok('real import: a 40 ft rubber on Allan Yorke 1 brings softball Majors games there', (await at('allen-yorke-1'))['s-Majors'] === 'both');
  // a person's No on Allan Yorke 4 survives a size change; Back to recommended
  await rcall('set_fit', tok, U(), await fid('allen-yorke-4'), did['s-Majors'], 'no');
  await rcall('edit_field', tok, U(), await fid('allen-yorke-4'), { rubber_feet: [35, 40] });
  ok('real import: a person\'s No on Allan Yorke 4 survives a 40 ft rubber', (await at('allen-yorke-4'))['s-Majors'] === 'no');
  await rcall('set_fit', tok, U(), await fid('allen-yorke-4'), did['s-Majors'], 'rec');
  ok('real import: Back to recommended: games and practice', (await at('allen-yorke-4'))['s-Majors'] === 'both');
  // sizes needed first: Gratzer 1 gets 60 ft bases
  await rcall('edit_field', tok, U(), await fid('gratzer-park-1'), { base_feet: [60] });
  const gz = await at('gratzer-park-1');
  ok('real import: Gratzer 1 with 60 ft bases: games where no pitcher, practice where the rubber is not known', gz['b-Tee Ball'] === 'both' && gz['s-Majors'] === 'p');
  const after = await live();
  ok('real import: the page still agrees after the changes', agree(await rcall('field_views', tok), after).length === 0);
  await pg.close();
}

rep.done();
