// The fields import (scripts/fs-import-fields.mjs, fs/lib/import-fields.mjs).
// Part 1 runs anywhere: a made-up league in the real files' shape (fs/tests/fixtures/import), no real name or number.
// Part 2 runs only on the Mac that holds the real files in ~/Workspace/ops (pending elsewhere): the counts and the
// design section 7 corrections, read from the import map's "checks", so no league data is written in this repo.
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { freshDb, reporter, U } from './lib.mjs';
import { pgliteDriver } from '../lib/runner.mjs';
import { loadSources, buildModel, planImport, applyImport, formatList, countSignature, approvedMatches, cleanText, OPS_SOURCES } from '../lib/import-fields.mjs';

const rep = reporter('import');
const ok = rep.ok;
const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, 'fixtures', 'import');
const SCRIPT = join(here, '..', '..', 'scripts', 'fs-import-fields.mjs');
const AS_OF = '2026-12-13 10:00';
const dashes = /[\u2013\u2014]/;
const blsAlone = /\bBLS\b(?! Little League)/;
const oldNames = /Field Command|CoachPilot|Field Master/i;

const work = mkdtempSync(join(tmpdir(), 'fs-import-'));
cpSync(FIX, work, { recursive: true });
const fx = (extra = {}) => ({
  master: join(work, 'master.json'), requests: join(work, 'requests.csv'), occurrences: join(work, 'occurrences.csv'),
  insurance: join(work, 'insurance.json'), map: join(work, 'map.json'), contacts: join(work, 'contacts.json'),
  locations: join(work, 'locations.json'), divisions: join(work, 'divisions.json'), ...extra,
});
const totals = (r) => Object.values(r.counts()).reduce((a, x) => ({ add: a.add + x.add, fill: a.fill + x.fill }), { add: 0, fill: 0 });

// Every text column the import writes, for the copy rules.
async function importedText(q) {
  const rows = await q(`
    select name as t from fs.owners union all select how_to_book from fs.owners union all select notes from fs.owners
    union all select name from fs.sites union all select short_name from fs.sites union all select storage_note from fs.sites
    union all select owner_contact from fs.sites union all select address from fs.sites union all select parking_note from fs.sites
    union all select name from fs.fields union all select park from fs.fields
    union all select notes from fs.fields union all select kept_in from fs.field_gear
    union all select title from fs.permits union all select covers from fs.permits union all select note from fs.permits
    union all select next_step from fs.permits union all select said from fs.owner_rules
    union all select title from fs.needs union all select note from fs.needs union all select source from fs.needs
    union all select note from fs.need_events union all select note from fs.insured_names
    union all select note from fs.insurance_policies union all select source from fs.insurance_policies
    union all select item from fs.supplies union all select place from fs.supplies
    union all select name from fs.owner_contacts union all select role from fs.owner_contacts
    union all select note from fs.owner_contacts union all select source from fs.owner_contacts`);
  return rows.map((r) => r.t).filter((t) => t != null);
}

async function session(q, val, email, role) {
  const p = await val(`insert into fs.people (name, email) values ($1, $2) returning id`, [email.split('@')[0], email]);
  if (role) await q(`insert into fs.roles (person_id, role) values ($1, $2)`, [p, role]);
  return val(`select fs.new_session($1)`, [p]);
}

// ---------- part 1: the made-up league ----------
{
  ok('text clean-up: "BLS" alone, "BLS LL", em and en dashes', cleanText('BLS LL asked \u2014 BLS said; BLS Little League \u2013 ok')
    === 'BLSLL asked, BLSLL said; BLS Little League, ok');

  const src = loadSources(fx());
  const model = buildModel(src);
  const { pg, q, one, val } = await freshDb();
  const db = pgliteDriver(pg);

  // Dry run: reads only.
  const dry = await planImport(db, model);
  const c = dry.counts();
  ok('dry run: 4 owners, 6 sites, 8 fields to add', c.owners.add === 4 && c.sites.add === 6 && c.fields.add === 8, JSON.stringify(c));
  ok('dry run: 4 district requests and 4 from the map', c.permits.add === 8, JSON.stringify(c.permits));
  const after = await one(`select (select count(*) from fs.league) l, (select count(*) from fs.owners) o, (select count(*) from fs.fields) f,
                                  (select count(*) from fs.needs) n, (select count(*) from fs.people) p`);
  ok('dry run wrote nothing', [after.l, after.o, after.f, after.n, after.p].every((x) => Number(x) === 0), JSON.stringify(after));
  const list = formatList(model, dry, { made: 'test' });
  ok('the list names every owner, site and field', model.owners.every((o) => list.includes(o.name))
    && model.sites.every((s) => list.includes(s.name)) && list.includes('[sheet row 13: LIONS PARK #1]'));
  ok('the list shows the To confirm request for each non-district owner', ['City request for River Park', 'Pond Park use', 'Lions Park contract']
    .every((t) => new RegExp(`\\+ ${t} \\(.*\\): To confirm`).test(list)));
  ok('the list shows 2026 names as history and 2027 as none added', /Additional insureds 2026 \(4\), history/.test(list)
    && /Additional insureds 2027 \(4\), none added yet: each To decide/.test(list));
  ok('the list shows needs with their fields', /\+ No storage or field gear on site\n\s+Where: Old Field, Pond Field\./.test(list), list.slice(list.indexOf('NEEDS')));
  ok('the list has no em or en dash and no "BLS" alone', !dashes.test(list) && !blsAlone.test(list));
  ok('the list ends with the count signature', list.trim().endsWith(countSignature(dry)));
  ok('the list shows each owner\'s contacts, and "Contact needed" where there are none', /OWNER CONTACTS \(4;/.test(list)
    && /\+ Pat Builder, Facilities scheduling, pat\.builder@example\.org/.test(list) && /Pond HOA: Contact needed/.test(list)
    && /Test Lions Club: Contact needed/.test(list), list.slice(list.indexOf('OWNER CONTACTS'), list.indexOf('SUPPLIES')));
  ok('a contacts group that matches no owner is a conflict, not imported', model.conflicts.some((x) => /Owner contacts for "Nobody We Know" match no owner/.test(x)));

  // Site locations: address (confirmed only at high confidence), map pin (confirmed only when the picture was checked),
  // parking (high or medium only), listed in the dry run.
  const sitesList = list.slice(list.indexOf('SITES AND FIELDS'), list.indexOf('REQUESTS ('));
  ok('locations: the list shows each address, confirmed only at high confidence', /River Park .*\n\s+Address: 1 River Road, Testville, WA 99999 \(confirmed\)/.test(sitesList)
    && /North Elementary .*\n\s+Address: 2 North Street, Testville, WA 99999 \(to confirm\)/.test(sitesList), sitesList.slice(0, 600));
  ok('locations: the list shows each map pin, checked only when the picture was', /Map pin: 45\.1, -120\.2 \(checked on the picture\)/.test(sitesList)
    && /Map pin: 45\.3, -120\.4 \(not checked\)/.test(sitesList));
  ok('locations: the list shows the parking lines (high and medium), dashes cleaned', /Parking: Gravel lot by the river, off River Road\./.test(sitesList)
    && /Parking: School lot, east side\./.test(sitesList) && !/Maybe the street/.test(list));
  ok('locations: a site in use with no record says "none in the file"', /Lions Park .*\n\s+Address: none in the file\n\s+Map pin: none in the file/.test(sitesList));
  ok('locations: the summary line in words', /Site locations: 4 addresses \(3 confirmed, 1 to confirm\), 4 map pins \(3 checked on the picture\), 3 parking lines\./.test(list));
  ok('locations: a record for a site not in the map, a low confidence parking line and a site with no record are conflicts',
    model.conflicts.some((x) => /names site "nowhere-park", which is not in the import map/.test(x))
    && model.conflicts.some((x) => /Hill Elementary: the parking line is low confidence; left out\./.test(x))
    && model.conflicts.some((x) => /Lions Park is in use but has no record in the site locations file/.test(x)), JSON.stringify(model.conflicts));
  {
    // The locations are in the signature: a list made without them is not the list a live write would do.
    const bare = buildModel(loadSources(fx({ locations: null })));
    const repBare = await planImport(db, bare);
    const listBare = formatList(bare, repBare, { made: 'test' });
    ok('signature: a list made without the locations signs differently', countSignature(repBare) !== countSignature(dry)
      && /Site locations: 0 addresses/.test(listBare));
    ok('approved list: the list the owner read is accepted; one made without the locations is refused',
      approvedMatches(list, dry).ok && !approvedMatches(listBare, dry).ok && approvedMatches(listBare, dry).now === countSignature(dry)
      && !approvedMatches('no signature here', dry).ok);
  }
  {
    // Same counts, different rows: the signature differs, so a live write refuses a list the owner did not read.
    const other = structuredClone(model);
    other.names = other.names.map((x) => (x.year === 2027 ? { ...x, status: 'approved' } : x));
    const repOther = await planImport(db, other);
    const counts = (s) => s.replace(/ rows=.*$/, '');
    ok('signature: same counts with other rows signs differently', counts(countSignature(repOther)) === counts(countSignature(dry))
      && countSignature(repOther) !== countSignature(dry) && / rows=[0-9a-f]{16}$/.test(countSignature(dry)));
  }

  // The season's divisions (Dec 11): listed in the dry run with their sizes, in the signature.
  ok('divisions: the dry run lists each division with its sizes, under the season', c.divisions.add === 4
    && /DIVISIONS \(4, Spring 2027,/.test(list) && /\+ Baseball AAA \(Minors\): 60 ft bases, 46 ft rubber\./.test(list)
    && /\+ Baseball Tee Ball: 60 ft bases, no pitcher\./.test(list) && /\+ Baseball Juniors: 90 ft bases, 60 ft 6 in rubber\./.test(list)
    && /\+ Softball AAA \(Minors\): 60 ft bases, 35 ft rubber\./.test(list)
    && /4 divisions for Spring 2027 \(3 baseball, 1 softball\)/.test(list), list.slice(list.indexOf('DIVISIONS'), list.indexOf('OWNERS (')));
  {
    const noDiv = buildModel(loadSources(fx({ divisions: null })));
    const repNo = await planImport(db, noDiv);
    ok('divisions: a list made without the divisions file signs differently and lists none', countSignature(repNo) !== countSignature(dry)
      && !/DIVISIONS \(/.test(formatList(noDiv, repNo, { made: 'test' })) && /divisions=0\+0/.test(countSignature(repNo)));
    const bad = (edit) => {
      const d = JSON.parse(readFileSync(fx().divisions, 'utf8'));
      edit(d);
      writeFileSync(join(work, 'divisions-bad.json'), JSON.stringify(d));
      try { buildModel(loadSources(fx({ divisions: join(work, 'divisions-bad.json') }))); return null; } catch (e) { return e.message; }
    };
    ok('divisions: a file for another season, a division twice or one with no base distance is refused',
      /the file is for "Fall 2027"/.test(bad((d) => { d.season = 'Fall 2027'; }) || '')
      && /listed twice/.test(bad((d) => { d.divisions.push({ ...d.divisions[0] }); }) || '')
      && /no base distance/.test(bad((d) => { d.divisions[0].base_feet = null; }) || ''));
  }

  // Write.
  const wrote = await applyImport(db, model);
  ok('the write did exactly what the dry run listed', countSignature(wrote) === countSignature(dry));
  const dv = await q(`select d.sport, d.name, d.also_called, d.base_feet, d.rubber_feet, d.rubber_inches, d.sort, s.name season
    from fs.divisions d join fs.seasons s on s.id = d.season_id order by d.sort`);
  ok('divisions written for the season, with sizes, the other name and their order', JSON.stringify(dv.map((d) => [d.sport, d.name, d.also_called, d.base_feet, d.rubber_feet, d.rubber_inches, d.sort, d.season]))
    === JSON.stringify([['baseball', 'Tee Ball', null, 60, null, null, 1, 'Spring 2027'], ['baseball', 'AAA', 'Minors', 60, 46, null, 2, 'Spring 2027'],
      ['baseball', 'Juniors', null, 90, 60, 6, 3, 'Spring 2027'], ['softball', 'AAA', 'Minors', 60, 35, null, 4, 'Spring 2027']]), JSON.stringify(dv));
  ok('divisions: nothing about fits is imported (no row in field_fits)', +(await val(`select count(*) from fs.field_fits`)) === 0);
  const n = await one(`select (select count(*) from fs.owners) owners, (select count(*) from fs.sites) sites,
      (select count(*) from fs.sites where active) sites_active, (select count(*) from fs.fields) fields,
      (select count(*) from fs.fields where active) fields_active, (select count(*) from fs.held) held,
      (select count(*) from fs.seasons) seasons, (select count(*) from fs.league) league`);
  ok('4 owners, 6 sites (5 active), 8 fields (7 active), 1 season, the league row',
    +n.owners === 4 && +n.sites === 6 && +n.sites_active === 5 && +n.fields === 8 && +n.fields_active === 7 && +n.seasons === 1 && +n.league === 1, JSON.stringify(n));
  ok('never touches held time', +n.held === 0);
  const siteLoc = async (key) => one(`select address, address_confirmed, lat::float8 lat, lng::float8 lng, pin_confirmed, parking_note from fs.sites where key = $1`, [key]);
  const L = { river: await siteLoc('river-park'), north: await siteLoc('north-elementary'), hill: await siteLoc('hill-elementary'), lions: await siteLoc('lions-park') };
  ok('locations written: high confidence address confirmed, picture checked pin confirmed, parking line',
    L.river.address === '1 River Road, Testville, WA 99999' && L.river.address_confirmed === true && L.river.lat === 45.1 && L.river.lng === -120.2
    && L.river.pin_confirmed === true && L.river.parking_note === 'Gravel lot by the river, off River Road.', JSON.stringify(L.river));
  ok('locations written: a medium confidence address is not confirmed; a medium parking line is kept',
    L.north.address_confirmed === false && L.north.pin_confirmed === true && L.north.parking_note === 'School lot, east side.', JSON.stringify(L.north));
  ok('locations written: a pin whose picture was not checked is not confirmed; a low confidence parking line is left out',
    L.hill.address_confirmed === true && L.hill.lat === 45.3 && L.hill.pin_confirmed === false && L.hill.parking_note === null, JSON.stringify(L.hill));
  ok('locations written: a site with no record stays empty', L.lions.address === null && L.lions.lat === null && !L.lions.address_confirmed
    && !L.lions.pin_confirmed && L.lions.parking_note === null, JSON.stringify(L.lions));

  const P = Object.fromEntries((await q(`select key, to_jsonb(p) j from fs.permits p`)).map((r) => [r.key, r.j]));
  ok('district statuses: Pending invoice is Agreed, building approval is Asked, Canceled is Cancelled',
    P['district-100001'].status === 'approved' && P['district-100003'].status === 'asked' && P['district-100004'].status === 'cancelled');
  ok('every request names its owner, never a default', Object.values(P).every((p) => p.owner_id && p.owner)
    && P['district-100001'].owner === 'district' && P['city-river'].owner === 'city' && P['pond-hoa'].owner === 'other');
  ok('a To confirm request for every non-district owner', +(await val(`select count(*) from fs.owners o where o.name <> 'Test School District'
      and not exists (select 1 from fs.permits p where p.owner_id = o.id and p.status = 'to_confirm')`)) === 0);
  ok('request title drops the league prefix', P['district-100001'].title === 'NE Weekday Practice', P['district-100001'].title);
  ok('covers line from the dates export', P['district-100001'].covers === 'Mon to Fri 5:00 to 8:00 PM, 5 dates, Feb 15 to Feb 19 (1 cancelled)', P['district-100001'].covers);
  ok('covers line with an exception time', P['district-100002'].covers === 'Sat 9:00 AM to 6:00 PM (2:00 to 6:00 PM on 1 date), 2 dates, Feb 20 to Feb 27', P['district-100002'].covers);
  ok('covers line on three weekdays', P['district-100003'].covers === 'Mon, Wed, Fri 6:00 to 8:00 PM, 3 dates, Feb 15 to Feb 19', P['district-100003'].covers);
  ok('covers line for a cancelled request', /2 dates, all cancelled/.test(P['district-100004'].covers), P['district-100004'].covers);
  ok('status dates: last approval, asked on, cancelled on', P['district-100001'].status_on === '2026-11-02'
    && P['district-100003'].status_on === '2026-11-12' && P['district-100004'].status_on === '2026-11-11');
  ok('"BLS" alone in a note becomes BLSLL', P['district-100001'].note === 'BLSLL asked for both fields on 10/30.', P['district-100001'].note);
  ok('the events request is Agreed with its dates', P['city-river-2-events'].status === 'approved' && P['city-river-2-events'].covers === 'Sat Jan 30: Winter Warm Up. Times to enter.', P['city-river-2-events'].covers);
  ok('the Lions-like request keeps its next step', P['lions-club'].next_step === 'Contract not settled');
  const links = async (key) => (await q(`select f.key from fs.permit_fields pf join fs.fields f on f.id = pf.field_id
                                          join fs.permits p on p.id = pf.permit_id where p.key = $1 order by f.key`, [key])).map((r) => r.key);
  ok('one district request covers both of its fields', JSON.stringify(await links('district-100001')) === '["north-east","north-west"]');
  ok('the cancelled request keeps its field', JSON.stringify(await links('district-100004')) === '["old-field"]');

  const F = Object.fromEntries((await q(`select key, to_jsonb(f) j from fs.fields f`)).map((r) => [r.key, r.j]));
  ok('"?" sizes are unknown (empty), never none', F['hill-turf'].rubber_feet === null && F['hill-turf'].bases === 'unknown'
    && F['old-field'].base_feet === null && F['old-field'].rubber_feet === null);
  ok('"No" and N/A sizes are none', JSON.stringify(F['pond-field'].base_feet) === '[]' && F['pond-field'].bases === 'none'
    && JSON.stringify(F['river-2-turf'].rubber_feet) === '[]');
  ok('nail down rubber with no distance', JSON.stringify(F['north-west'].rubber_feet) === '[]' && F['north-west'].rubber_nail_down === true);
  ok('lights: field walk confirms; another source does not', F['river-1'].has_lights === false && F['river-1'].lights_confirmed === true
    && F['hill-turf'].has_lights === true && F['hill-turf'].lights_confirmed === false);
  ok('inactive from the map; park from the site', F['old-field'].active === false && F['river-1'].park === 'River');
  ok('every size not confirmed', Object.values(F).every((f) => f.size_confirmed === false));
  ok('use, surface and the district name', F['north-west'].use === 'practice' && F['river-2-turf'].surface === 'turf'
    && F['north-east'].owner_name === 'Field NE E' && F['old-field'].owner_name === null);
  ok('a stale note is left out, the map\'s own note first', F['river-2-turf'].notes === 'Bases in the River shed.\nTurf, lights', F['river-2-turf'].notes);
  ok('skip_notes drops a note the map already says', F['north-west'].notes === 'Chalk shared from East.', F['north-west'].notes);

  const G = Object.fromEntries((await q(`select f.key || ' ' || g.item k, to_jsonb(g) j from fs.field_gear g join fs.fields f on f.id = g.field_id`)).map((r) => [r.k, r.j]));
  ok('N/A makes no gear row', !G['river-2-turf drag'] && !G['hill-turf chalk']);
  ok('a shed is where the kit is kept', G['river-1 drag'].kept_in === 'River shed' && G['lions-1 drag'].kept_in === 'Storage room');
  ok('bags are yes with a count; job boxes count', G['lions-1 chalk'].qty === 2 && G['north-east job_box'].qty === 2 && G['north-east chalk'].kept_in === 'Job box 2');
  ok('the map\'s gear corrections', G['north-west chalk'].state === 'shared' && G['north-west chalk'].kept_in === 'Job box 2, East field'
    && G['river-2-turf bases'].kept_in === 'River shed' && G['pond-field job_box'].state === 'no');

  const CT = Object.fromEntries((await q(`select c.key, to_jsonb(c) j, o.name owner from fs.owner_contacts c join fs.owners o on o.id = c.owner_id`)).map((r) => [r.key, { ...r.j, owner: r.owner }]));
  ok('owner contacts: 4 rows, each on its owner, with a stable key', Object.keys(CT).length === 4
    && CT['contact-district-pat-builder']?.owner === 'Test School District' && CT['contact-city-robin-parks']?.phone === '555-0111', JSON.stringify(Object.keys(CT)));
  ok('owner contacts: hours go in the note; dash and "BLS" cleaned in a role', CT['contact-district-fields-desk']?.note === 'Hours: Mon to Fri 8 to 4'
    && CT['contact-district-fields-desk']?.role === 'Shared district mailbox, BLSLL requests', JSON.stringify(CT['contact-district-fields-desk']));
  ok('owner contacts: the booking system is one line', CT['contact-district-testbook']?.role === 'Booking system' && CT['contact-district-testbook']?.note === 'https://book.example.org');
  ok('owner contacts: the group source is kept; none made by a person', CT['contact-district-pat-builder']?.source === 'Test district booking page'
    && CT['contact-city-robin-parks']?.source === 'Owner contacts list, Dec 9' && Object.values(CT).every((x) => x.made_by === null && x.active));

  const site = await one(`select owner_contact from fs.sites where key = 'north-elementary'`);
  ok('the approving users are the crew-only fix-it contact', site.owner_contact === 'Approvers in the district system: Pat Builder, Sam Scheduler (Dec 6 export)', site.owner_contact);

  const pol = await q(`select year, policy_ref, covers_from::text f, covers_to::text t, status from fs.insurance_policies order by year`);
  ok('two league policies from the map, checked against the read', pol.length === 2 && pol[1].policy_ref === 'TEST-2027-1' && pol[1].f === '2027-01-01');
  const cert = await one(`select c.covers_to::text t, c.delivered_on::text d, p.email from fs.insurance_certs c join fs.people p on p.id = c.entered_by`);
  ok('the district certificate, entered by the Scheduler mailbox', cert.t === '2027-01-01' && cert.d === '2025-10-23' && cert.email === 'scheduler@example.org');
  const names = await q(`select p.year, n.legal_name, n.status, n.owner_id is not null has_owner, n.cert_id is not null has_cert
                           from fs.insured_names n join fs.insurance_policies p on p.id = n.policy_id order by 1, 2`);
  ok('2026 names: history from the read (2025 left out)', names.filter((x) => x.year === 2026).length === 4 && !names.some((x) => x.year === 2025));
  ok('2026: the district name is Delivered with its certificate', names.some((x) => x.year === 2026 && x.status === 'delivered' && x.has_cert));
  ok('2026: a name with no field stays unmatched', names.some((x) => x.year === 2026 && x.legal_name === 'Far Away Training Center' && !x.has_owner));
  ok('2027: every name To decide, none added', names.filter((x) => x.year === 2027).length === 4 && names.filter((x) => x.year === 2027).every((x) => x.status === 'to_decide'));
  ok('owner rules, each with a key', +(await val(`select count(*) from fs.owner_rules where key is not null`)) === 3);
  ok('an en dash in a rule becomes a comma', (await val(`select said from fs.owner_rules where key = 'district-starts'`)) === 'Weeknights from 5:00, middle schools 5:30.');
  ok('supplies', +(await val(`select qty from fs.supplies where item = 'Base sets' and place = 'River shed'`)) === 8);

  const N = Object.fromEntries((await q(`select n.title, to_jsonb(n) j, (select array_agg(f.key order by f.key) from fs.need_fields nf join fs.fields f on f.id = nf.field_id where nf.need_id = n.id) fs
                                          from fs.needs n`)).map((r) => [r.title, { ...r.j, fields: r.fs || [] }]));
  ok('one need per item with every field it covers', JSON.stringify(N['No storage or field gear on site'].fields) === '["old-field","pond-field"]'
    && N['No storage or field gear on site'].owner_id === null);
  ok('a need on one owner and site keeps both, and its open request', N['Settle who files the Test City request'].owner_id !== null
    && N['Settle who files the Test City request'].site_id !== null && N['Settle who files the Test City request'].permit_id === P['city-river'].id);
  ok('a field fact need does not sit on a request', N['Bases, pitching rubber distance unknown (sheet shows ?)'].permit_id === null);
  ok('a due date from the map', N['File the Test City spring request (Jan 1 to 31 only)'].due_on === '2027-01-31');
  ok('the league item that restates the certificate is folded, the other kept', !Object.keys(N).some((t) => /certificate on file/.test(t))
    && N['District cancel rule in writing (up to 3 days to cancel)']?.kind === 'decision');
  ok('the insurance needs, due Thu Dec 31', N['Add the school district as a 2027 additional insured'].due_on === '2026-12-31');
  ok('"BLS" and the em dash cleaned in a need', !!N['BLSLL judged it unusable, what it takes to open it is open']);
  ok('every need open, made by the import, with an "added" line', Object.values(N).every((x) => x.status === 'open' && x.made_by === null)
    && +(await val(`select count(*) from fs.need_events where what = 'added' and person_id is null`)) === Object.keys(N).length);
  const total = Object.keys(N).length;
  ok('needs: 8 field items, 1 league item, 2 from the map', total === 11, String(total));

  const text = await importedText(q);
  ok('no em or en dash in anything the import wrote', !text.some((t) => dashes.test(t)), JSON.stringify(text.filter((t) => dashes.test(t))));
  ok('no "BLS" alone in anything the import wrote', !text.some((t) => blsAlone.test(t)), JSON.stringify(text.filter((t) => blsAlone.test(t))));
  ok('no old tool name in anything the import wrote', !text.some((t) => oldNames.test(t)));
  ok('one log line, as setup', +(await val(`select count(*) from fs.log where via = 'setup' and action = 'fields_imported' and person_id is null`)) === 1);

  // The Status board reads the import as the plan says.
  const sched = await session(q, val, 'sched@example.org', 'scheduler');
  const st = (await val(`select fs_api.board_status($1, $2::timestamp)`, [sched, AS_OF])).lines.map((l) => `${l.level} ${l.text}`);
  const want = [
    'red Test School District: certificate runs out Fri Jan 1.',
    'red 2027 additional insureds: none added. 4 were named for 2026. $52 each.',
    'info League policy 2027: approved, Jan 1 2027 to Jan 1 2028 (TEST-2027-1).',
    'amber River Park: Test City, To confirm. Requests Jan 1 to 31 (opens in 19 days). Nothing after Thu May 27.',
    'amber Lions Park: Test Lions Club, To confirm. Contract not settled.',
    'info District requests: 2 Agreed, 1 Asked (Hill), 1 Cancelled (Old).',
    'amber Not agreed yet: 5 of 7 active fields.',
    'info Needs: 11 open.',
  ];
  for (const w of want) ok(`Status: ${w.replace(/^\w+ /, '')}`, st.includes(w), JSON.stringify(st));

  // A second run adds nothing.
  const again = await planImport(db, model);
  ok('a second run adds nothing and fills nothing', totals(again).add === 0 && totals(again).fill === 0, JSON.stringify(again.counts()));
  const before = await val(`select count(*) from fs.log`);
  await applyImport(db, model);
  ok('a second write changes nothing (not even a log line)', +(await val(`select count(*) from fs.log`)) === +before);

  // A crew edit in the tool is never undone by a re-run.
  const crew = await session(q, val, 'crew@example.org', 'fields_crew');
  await val(`select fs_api.edit_field($1, $2, (select id from fs.fields where key = 'river-1'), $3::jsonb)`, [crew, U(), '{"base_feet":[60,70],"notes":"Checked by the crew"}']);
  await val(`select fs_api.edit_gear($1, $2, (select id from fs.fields where key = 'lions-1'), 'chalk', '{"qty":5}'::jsonb)`, [crew, U()]);
  const sched2 = await planImport(db, model);
  ok('the dry run shows the crew values as kept, not changed', sched2.t('fields').kept.some((k) => k.label === 'river-1' && k.cols.base_feet)
    && totals(sched2).fill === 0 && totals(sched2).add === 0);
  await applyImport(db, model);
  const r1 = await one(`select base_feet, notes from fs.fields where key = 'river-1'`);
  ok('a field edited in the tool keeps its value on a re-run', JSON.stringify(r1.base_feet) === '[60,70]' && r1.notes === 'Checked by the crew');
  ok('gear edited in the tool keeps its count', +(await val(`select g.qty from fs.field_gear g join fs.fields f on f.id = g.field_id where f.key = 'lions-1' and g.item = 'chalk'`)) === 5);
  await val(`select fs_api.edit_owner_contact($1, $2, (select id from fs.owner_contacts where key = 'contact-city-robin-parks'), $3::jsonb)`,
    [crew, U(), '{"phone":"555-0199","note":"Call mornings"}']);
  await val(`select fs_api.edit_owner_contact($1, $2, (select id from fs.owner_contacts where key = 'contact-district-pat-builder'), '{"active":false}'::jsonb)`, [crew, U()]);
  await applyImport(db, model);
  const rp = await one(`select phone, note from fs.owner_contacts where key = 'contact-city-robin-parks'`);
  ok('a contact edited in the tool keeps its values on a re-run; a retired one stays retired', rp.phone === '555-0199' && rp.note === 'Call mornings'
    && (await val(`select active from fs.owner_contacts where key = 'contact-district-pat-builder'`)) === false);
  // Locations fill blanks only: a crew edit, a pin set at the field and an unchecked address stay; a blank fills again.
  await val(`select fs_api.edit_site($1, $2, (select id from fs.sites where key = 'river-park'), $3::jsonb)`,
    [crew, U(), '{"address":"9 Crew Road, Testville, WA 99999","address_confirmed":false,"parking_note":"Street, by the crew"}']);
  await q(`update fs.sites set address = null, address_confirmed = false, lat = null, lng = null, pin_confirmed = false, parking_note = null where key = 'hill-elementary'`);
  await q(`update fs.sites set lat = 45.45, lng = -120.55, pin_confirmed = true where key = 'pond-park'`);
  const locPlan = await planImport(db, model);
  const sf = locPlan.t('sites').fill, sk = locPlan.t('sites').kept;
  ok('locations re-run: the dry run fills only the emptied site (address, its "confirmed", the pin) and lists the rest as kept',
    sf.length === 1 && sf[0].label === 'Hill Elementary' && JSON.stringify(Object.keys(sf[0].cols).sort()) === '["address","address_confirmed","lat","lng"]'
    && sk.some((k) => k.label === 'River Park' && k.cols.address && k.cols.parking_note) && sk.some((k) => k.label === 'Pond Park' && k.cols.pin)
    && totals(locPlan).add === 0, JSON.stringify([sf, sk]));
  await applyImport(db, model);
  const R = { river: await siteLoc('river-park'), hill: await siteLoc('hill-elementary'), pond: await siteLoc('pond-park') };
  ok('locations re-run: a value edited in the tool is never overwritten (address, unchecked "confirmed", parking)',
    R.river.address === '9 Crew Road, Testville, WA 99999' && R.river.address_confirmed === false && R.river.parking_note === 'Street, by the crew', JSON.stringify(R.river));
  ok('locations re-run: a pin set at the field stays', R.pond.lat === 45.45 && R.pond.lng === -120.55 && R.pond.pin_confirmed === true, JSON.stringify(R.pond));
  ok('locations re-run: an emptied site fills again, confirmed only as the file says', R.hill.address === '3 Hill Avenue, Testville, WA 99999'
    && R.hill.address_confirmed === true && R.hill.lat === 45.3 && R.hill.pin_confirmed === false && R.hill.parking_note === null, JSON.stringify(R.hill));
  const locAgain = await planImport(db, model);
  ok('locations re-run: then a run fills nothing', locAgain.t('sites').fill.length === 0 && totals(locAgain).fill === 0 && totals(locAgain).add === 0);

  // Divisions fill blanks only: a rubber set in the tool stays; an emptied base distance fills again.
  await q(`update fs.divisions set rubber_feet = 40 where sport = 'softball' and name = 'AAA'`);
  await q(`update fs.divisions set base_feet = null, also_called = null where sport = 'baseball' and name = 'AAA'`);
  const dvPlan = await planImport(db, model);
  ok('divisions re-run: the dry run fills only the emptied columns and keeps the tool\'s rubber', dvPlan.t('divisions').fill.length === 1
    && dvPlan.t('divisions').fill[0].label === 'Baseball AAA (Minors)' && dvPlan.t('divisions').kept.length === 1 && JSON.stringify(dvPlan.t('divisions').fill[0].cols) === '{"base_feet":60,"also_called":"Minors"}'
    && dvPlan.t('divisions').add.length === 0, JSON.stringify(dvPlan.t('divisions')));
  await applyImport(db, model);
  ok('divisions re-run: written that way', (await val(`select rubber_feet from fs.divisions where sport = 'softball' and name = 'AAA'`)) === 40
    && (await val(`select base_feet from fs.divisions where sport = 'baseball' and name = 'AAA'`)) === 60
    && (await val(`select also_called from fs.divisions where sport = 'baseball' and name = 'AAA'`)) === 'Minors');

  ok('a request status changed in the tool stays', await (async () => {
    await q(`update fs.permits set status = 'approved' where key = 'pond-hoa'`);
    await applyImport(db, model);
    return (await val(`select status from fs.permits where key = 'pond-hoa'`)) === 'approved';
  })());

  // Empty columns fill; "unknown" counts as empty.
  await q(`update fs.fields set notes = null, bases = 'unknown' where key = 'lions-1'`);
  await q(`update fs.field_gear set state = 'unknown', kept_in = null where item = 'drag' and field_id = (select id from fs.fields where key = 'river-1')`);
  const fill = await planImport(db, model);
  ok('an emptied column and an unknown gear row would be filled', fill.t('fields').fill.length === 1 && fill.t('field_gear').fill.length === 1 && totals(fill).add === 0);
  await applyImport(db, model);
  const l1 = await one(`select bases, notes from fs.fields where key = 'lions-1'`);
  ok('filled back from the file', l1.bases === 'new_double_first' && l1.notes === null
    && (await val(`select kept_in from fs.field_gear g join fs.fields f on f.id = g.field_id where f.key = 'river-1' and g.item = 'drag'`)) === 'River shed');

  // Never deletes: rows gone from the sources stay in the tool.
  const mm = JSON.parse(readFileSync(fx().map, 'utf8'));
  mm.supplies = [];
  mm.needs = mm.needs.slice(1);
  const ms = JSON.parse(readFileSync(fx().master, 'utf8'));
  ms.fields.find((f) => f.id === 'pond-field').needs = [];
  writeFileSync(join(work, 'map-less.json'), JSON.stringify(mm));
  writeFileSync(join(work, 'master-less.json'), JSON.stringify(ms));
  const less = buildModel(loadSources(fx({ map: join(work, 'map-less.json'), master: join(work, 'master-less.json') })));
  const cBefore = await one(`select (select count(*) from fs.needs) n, (select count(*) from fs.supplies) s, (select count(*) from fs.need_fields) nf`);
  await applyImport(db, less);
  const cAfter = await one(`select (select count(*) from fs.needs) n, (select count(*) from fs.supplies) s, (select count(*) from fs.need_fields) nf`);
  ok('rows gone from the sources stay in the tool (never deletes)', JSON.stringify(cBefore) === JSON.stringify(cAfter), `${JSON.stringify(cBefore)} ${JSON.stringify(cAfter)}`);
  const engine = readFileSync(join(here, '..', 'lib', 'import-fields.mjs'), 'utf8');
  ok('the import has no delete or truncate anywhere', !/\b(delete\s+from|truncate)\b/i.test(engine) && !/insert into fs\.held/i.test(engine));

  // A later Data Center run next to the read is never missed silently; given on purpose, it is imported.
  cpSync(join(FIX, 'later-add-run.json'), join(work, 'dc-add-insureds-test.json'));
  const t0 = Date.now() / 1000;
  utimesSync(join(work, 'insurance.json'), t0 - 60, t0 - 60);
  utimesSync(join(work, 'dc-add-insureds-test.json'), t0, t0);
  const warned = buildModel(loadSources(fx()));
  ok('a later add run is flagged in the conflicts', warned.conflicts.some((x) => /later Data Center run .* shows 2 names approved for 2027 \(skipped: Pond Park\)/.test(x)), JSON.stringify(warned.conflicts));
  const withAfter = buildModel(loadSources(fx({ insuranceAfter: join(work, 'dc-add-insureds-test.json') })));
  const n27 = withAfter.names.filter((x) => x.year === 2027);
  ok('with --insurance-after: 2 Approved for 2027, the rest To decide', n27.filter((x) => x.status === 'approved').length === 2
    && n27.filter((x) => x.status === 'to_decide').length === 2 && !withAfter.conflicts.some((x) => /later Data Center run/.test(x)));
  {
    const f2 = await freshDb();
    await applyImport(pgliteDriver(f2.pg), withAfter);
    const s2 = await session(f2.q, f2.val, 'sched@example.org', 'scheduler');
    const lines = (await f2.val(`select fs_api.board_status($1, $2::timestamp)`, [s2, AS_OF])).lines.map((l) => l.text);
    ok('Status then reads "2 added, 2 still to do"', lines.includes('2027 additional insureds: 2 added, 2 still to do.'), JSON.stringify(lines));
    await f2.pg.close();
  }
  rmSync(join(work, 'dc-add-insureds-test.json'));

  // The command line: a dry run with the in-memory proof; live refuses without the dated OK and the URL.
  const args = ['--master', fx().master, '--requests', fx().requests, '--occurrences', fx().occurrences, '--insurance', fx().insurance, '--map', fx().map,
    '--contacts', fx().contacts, '--insurance-after', 'none', '--divisions', fx().divisions, '--locations', fx().locations];
  const out = join(work, 'dry-run.txt');
  const cli = spawnSync(process.execPath, [SCRIPT, ...args, '--preview', '--out', out], { encoding: 'utf8', env: { ...process.env, FS_DB_URL: '' } });
  ok('CLI dry run: exit 0, saved, nothing written, second run adds nothing', cli.status === 0 && existsSync(out)
    && /DRY RUN\. Nothing was written\./.test(cli.stdout) && /A second run on top adds 0 rows and fills 0 columns\./.test(cli.stdout), cli.stderr + cli.stdout.slice(-400));
  ok('CLI dry run shows the Status preview', /STATUS BOARD PREVIEW/.test(cli.stdout) && /red\s+Test School District: certificate runs out Fri Jan 1\./.test(cli.stdout));
  const w = spawnSync(process.execPath, [SCRIPT, ...args, '--write'], { encoding: 'utf8', env: { ...process.env, FS_DB_URL: '' } });
  ok('CLI: --write is the same as --apply (here: the in-memory database)', w.status === 0 && /IN MEMORY CHECK/.test(w.stdout) && /the same list as above: yes/.test(w.stdout), w.stderr);
  ok('CLI: the list names the contacts file it read', /owner contacts\s+.*contacts\.json \(4 owner groups\)/.test(cli.stdout));
  ok('CLI: the list names the site locations file it read and lists the addresses', /site locations\s+.*locations\.json \(5 sites, made 2026-12-11\)/.test(cli.stdout)
    && /Address: 1 River Road, Testville, WA 99999 \(confirmed\)/.test(cli.stdout));
  const noLoc = spawnSync(process.execPath, [SCRIPT, ...args.slice(0, -2), '--locations', 'none'], { encoding: 'utf8', env: { ...process.env, FS_DB_URL: '' } });
  ok('CLI: --locations none leaves them out', noLoc.status === 0 && !/site locations\s/.test(noLoc.stdout) && /Address: none in the file/.test(noLoc.stdout));
  ok('CLI: the list names the divisions file it read, and the in-memory check counts each division\'s recommended fields',
    /divisions\s+.*divisions\.json \(4 divisions for Spring 2027, made 2026-12-11\)/.test(cli.stdout)
    && /DIVISIONS ON FIELDS/.test(cli.stdout) && /Baseball Tee Ball\s+games\s+\d+, practice only\s+\d+/.test(cli.stdout), cli.stdout.slice(cli.stdout.indexOf('DIVISIONS ON')).slice(0, 600));
  const noDivCli = spawnSync(process.execPath, [SCRIPT, ...args.slice(0, -4), '--divisions', 'none', '--locations', fx().locations], { encoding: 'utf8', env: { ...process.env, FS_DB_URL: '' } });
  ok('CLI: --divisions none leaves them out', noDivCli.status === 0 && !/^DIVISIONS \(/m.test(noDivCli.stdout) && /divisions=0\+0/.test(noDivCli.stdout), noDivCli.stderr);
  const live1 = spawnSync(process.execPath, [SCRIPT, ...args, '--target', 'live'], { encoding: 'utf8', env: { ...process.env, FS_DB_URL: '' } });
  ok('CLI live refuses without the dated OK', live1.status === 3 && /refused/.test(live1.stdout));
  const today = new Date().toISOString().slice(0, 10);
  const live2 = spawnSync(process.execPath, [SCRIPT, ...args, '--target', 'live', '--ok', `Test ${today}`], { encoding: 'utf8', env: { ...process.env, FS_DB_URL: '' } });
  ok('CLI live refuses without FS_DB_URL', live2.status === 3 && /FS_DB_URL/.test(live2.stdout));

  await pg.close();
}

// ---------- part 2: the real files, on this Mac only ----------
{
  const real = OPS_SOURCES;
  if (!Object.values(real).every((p) => existsSync(p))) {
    rep.pending('real files: counts, corrections, re-run, crew edit kept, Status lines', 'the league files are only on the build Mac');
  } else {
    const model = buildModel(loadSources(real));
    const K = model.checks;
    const { pg, q, one, val } = await freshDb();
    const db = pgliteDriver(pg);
    const dry = await planImport(db, model);
    const wrote = await applyImport(db, model);
    const n = await one(`select (select count(*) from fs.owners) owners, (select count(*) from fs.sites) sites,
        (select count(*) from fs.sites where active) sites_active, (select count(*) from fs.fields) fields,
        (select count(*) from fs.fields where active) fields_active, (select count(*) from fs.seasons) seasons,
        (select count(*) from fs.owner_rules) rules, (select count(*) from fs.insurance_certs) certs,
        (select count(*) from fs.insurance_policies) policies, (select count(*) from fs.supplies) supplies,
        (select count(*) from fs.held) held`);
    ok('real files: 1 season, owners, sites and fields as the map\'s checks', +n.seasons === 1 && +n.owners === K.owners && +n.sites === K.sites
      && +n.sites_active === K.sites_active && +n.fields === K.fields && +n.fields_active === K.fields_active, JSON.stringify(n));
    ok('real files: rules, certificate, policies, supplies', +n.rules === K.rules && +n.certs === K.certificates && +n.policies === K.policies && +n.supplies === K.supplies);
    ok('real files: no held time', +n.held === 0);
    const d = Object.fromEntries((await q(`select status, count(*)::int n from fs.permits where owner = 'district' and request_ref is not null group by status`)).map((r) => [r.status, r.n]));
    ok('real files: district requests by status', d.approved === K.district_requests.approved && d.asked === K.district_requests.asked
      && d.cancelled === K.district_requests.cancelled, JSON.stringify(d));
    ok('real files: To confirm requests', +(await val(`select count(*) from fs.permits where status = 'to_confirm'`)) === K.to_confirm_permits);
    ok('real files: every non-district owner has a To confirm request', +(await val(`select count(*) from fs.owners o
        where not o.insurance_rule_confirmed and not exists (select 1 from fs.permits p where p.owner_id = o.id and p.status = 'to_confirm')`)) === 0);
    const season = await val(`select id from fs.seasons`);
    const agreed = await one(`select count(*) filter (where not fs.not_agreed(f.id, $1)) a, count(*) filter (where fs.not_agreed(f.id, $1)) b
                                from fs.fields f join fs.sites s on s.id = f.site_id where f.active and s.active`, [season]);
    ok('real files: active fields Agreed and not agreed yet', +agreed.a === K.agreed_active_fields && +agreed.b === K.not_agreed_active_fields, JSON.stringify(agreed));
    const nm = await q(`select p.year, count(*)::int n, count(*) filter (where n.status in ('requested','approved','delivered'))::int added
                          from fs.insured_names n join fs.insurance_policies p on p.id = n.policy_id group by p.year`);
    const y = (yr) => nm.find((r) => r.year === yr) || { n: 0, added: 0 };
    ok('real files: 2026 names as history, 2027 as the newest Data Center run', y(2026).n === K.names_2026 && y(2027).n === K.names_2027 && y(2027).added === K.names_2027_added, JSON.stringify(nm));
    const ct = await one(`select (select count(*) from fs.owner_contacts) n, (select count(*) from fs.owners o where not exists (select 1 from fs.owner_contacts c where c.owner_id = o.id)) needed`);
    ok('real files: owner contacts, and owners with "Contact needed"', +ct.n === K.owner_contacts && +ct.needed === K.owners_contact_needed, JSON.stringify(ct));
    const loc = await one(`select count(*) filter (where address is not null) a, count(*) filter (where address_confirmed) ac,
        count(*) filter (where lat is not null) p, count(*) filter (where pin_confirmed) pc, count(*) filter (where parking_note is not null) pk,
        count(*) filter (where active and (address is null or lat is null or parking_note is null)) missing from fs.sites`);
    ok('real files: site locations as the map\'s checks (addresses, confirmed, pins, checked pins, parking), every site in use has all three',
      +loc.a === K.locations.addresses && +loc.ac === K.locations.addresses_confirmed && +loc.p === K.locations.pins
      && +loc.pc === K.locations.pins_confirmed && +loc.pk === K.locations.parking_lines && +loc.missing === 0, JSON.stringify(loc));
    for (const [key, want] of Object.entries(K.fields_by_key)) {
      const f = await one(`select to_jsonb(f) j, si.key site, o.name owner from fs.fields f join fs.sites si on si.id = f.site_id
                             join fs.owners o on o.id = si.owner_id where f.key = $1`, [key]);
      const bad = Object.entries(want).filter(([k, v]) => JSON.stringify(k === 'site' ? f?.site : k === 'owner' ? f?.owner : f?.j[k]) !== JSON.stringify(v));
      ok(`real files: correction on field ${Object.keys(K.fields_by_key).indexOf(key) + 1} of ${Object.keys(K.fields_by_key).length}`, f && bad.length === 0, JSON.stringify(bad));
    }
    for (const [key, name] of Object.entries(K.site_names)) ok('real files: a site spelling correction', (await val(`select name from fs.sites where key = $1`, [key])) === name);
    for (const [key, fields] of Object.entries(K.permit_fields)) {
      const got = (await q(`select f.key from fs.permit_fields pf join fs.fields f on f.id = pf.field_id join fs.permits p on p.id = pf.permit_id
                             where p.key = $1 order by f.key`, [key])).map((r) => r.key);
      ok('real files: one district request on both of its diamonds', JSON.stringify(got) === JSON.stringify([...fields].sort()), JSON.stringify(got));
    }
    for (const [key, part] of Object.entries(K.covers_includes)) {
      ok('real files: a weeknight start kept in the covers line', String(await val(`select covers from fs.permits where key = $1`, [key])).includes(part));
    }
    const sched = await session(q, val, 'sched@example.org', 'scheduler');
    const st = (await val(`select fs_api.board_status($1, $2::timestamp)`, [sched, AS_OF])).lines.map((l) => l.text);
    K.status_includes.forEach((line, i) => ok(`real files: Status line ${i + 1} of ${K.status_includes.length} as the plan reads`, st.includes(line), JSON.stringify(st)));
    const text = await importedText(q);
    ok('real files: no em or en dash, no "BLS" alone, no old tool name in anything written',
      !text.some((t) => dashes.test(t) || blsAlone.test(t) || oldNames.test(t)), JSON.stringify(text.filter((t) => dashes.test(t) || blsAlone.test(t) || oldNames.test(t))));
    const dfile = JSON.parse(readFileSync(real.divisions, 'utf8')).divisions;
    const ddb = await q(`select d.sport, d.name, d.base_feet, d.rubber_feet from fs.divisions d order by d.sort`);
    ok('real files: the season\'s divisions as the divisions file lists them, with their sizes', ddb.length === dfile.length
      && dfile.every((x, i) => ddb[i].sport === x.sport && ddb[i].name === x.name && ddb[i].base_feet === x.base_feet && ddb[i].rubber_feet === x.rubber_feet), JSON.stringify(ddb));
    const again = await planImport(db, model);
    ok('real files: a second run adds nothing and fills nothing', totals(again).add === 0 && totals(again).fill === 0);
    const crew = await session(q, val, 'crew@example.org', 'fields_crew');
    const fid = await val(`select id from fs.fields where active order by key limit 1`);
    await val(`select fs_api.edit_field($1, $2, $3, '{"has_lights":true,"lights_confirmed":true}'::jsonb)`, [crew, U(), fid]);
    await applyImport(db, model);
    const lit = await one(`select has_lights, lights_confirmed from fs.fields where id = $1`, [fid]);
    ok('real files: a field edited in the tool keeps its value on a re-run', lit.has_lights === true && lit.lights_confirmed === true);
    ok('real files: the dry run listed exactly what was written', totals(dry).add > 0 && countSignature(dry) === countSignature(wrote));
    await pg.close();
  }
}

rmSync(work, { recursive: true, force: true });
rep.done();
