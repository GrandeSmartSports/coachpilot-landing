// The fields import: one master file, the district's request and date exports, the Little League Data Center
// insurance read, the site locations file, the season's divisions file and an import map (design section 7 as data)
// become owners, sites (with their address, map pin and parking line), fields, gear, the season's divisions (with their
// field sizes), requests, owner rules, certificates, policies, additional insureds, supplies and needs.
//
// Rules (design section 7, preseason plan P1 task 13):
// - Every row matches on a stable key, so a second run adds nothing.
// - It only adds rows it has never seen and fills columns that are still empty ("unknown" counts as empty).
//   It never overwrites a value edited in the tool and never deletes. It never touches held time.
// - A dry run reads only; the list it prints is exactly what a write would do.
// - League data never lives in this repo: every source, the map included, is read by path from ~/Workspace/ops.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, basename } from 'node:path';
import { homedir } from 'node:os';

// ---------- reading the sources ----------

export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((r) => !(r.length === 1 && r[0] === ''));
  return body.map((r) => {
    const o = {};
    head.forEach((h, i) => { if (h !== '' && !(h in o)) o[h] = r[i] ?? ''; });
    return o;
  });
}

// '2/15/2027 5:00:00 PM' -> { day: '2027-02-15', h: 17, m: 0 }
export function parseStamp(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM))?/i.exec(String(s || '').trim());
  if (!m) return null;
  const day = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  if (!m[4]) return { day };
  let h = +m[4] % 12;
  if (/pm/i.test(m[6])) h += 12;
  return { day, h, m: +m[5] };
}

// The Data Center read: policies and additional insureds, from the page's lines.
export function parseInsuranceRead(json) {
  const lines = (json.steps || []).find((s) => s.k === 'insurance-lines')?.v;
  if (!Array.isArray(lines)) throw new Error('insurance read: no insurance-lines step');
  const out = { at: json.at || null, policies: [], names: [] };
  let section = null;
  for (const raw of lines) {
    const line = String(raw);
    if (/^Liability Insurance/.test(line)) { section = 'liability'; continue; }
    if (/^Additional Insureds/.test(line)) { section = 'names'; continue; }
    if (/^Accident Insurance/.test(line)) { section = null; continue; }
    const cells = line.split('\t').map((c) => c.trim());
    const from = parseStamp(cells[0]), until = parseStamp(cells[1]);
    if (!from || !until) continue;
    if (section === 'liability') {
      out.policies.push({ year: +from.day.slice(0, 4), covers_from: from.day, covers_to: until.day,
                          provider: cells[2], coverage: cells[3], status: (cells[4] || '').toLowerCase() });
    } else if (section === 'names') {
      out.names.push({ year: +from.day.slice(0, 4), covers_from: from.day, covers_to: until.day, legal_name: cells[2],
                       status: (cells[3] || '').toLowerCase(), requested_on: parseStamp(cells[4])?.day || null,
                       decided_on: parseStamp(cells[5])?.day || null });
    }
  }
  return out;
}

// A later "add additional insureds" run: the rows it read back for the new year after adding.
export function parseInsuranceAddRun(json) {
  const runs = Array.isArray(json.runs) ? json.runs : [];
  const run = [...runs].reverse().find((r) => r.mode === 'add');
  if (!run) return null;
  const fin = [...(run.steps || [])].reverse().find((s) => /^insurance-(final|after)/.test(s.k))?.v;
  if (!fin || !Array.isArray(fin.rows2027)) return null;
  return {
    at: run.at || null,
    names: fin.rows2027.map((r) => ({
      year: +(parseStamp(r.from)?.day || '0').slice(0, 4), covers_from: parseStamp(r.from)?.day, covers_to: parseStamp(r.until)?.day,
      legal_name: r.name, status: String(r.status || '').toLowerCase(), requested_on: parseStamp(r.requested)?.day || null,
      decided_on: parseStamp(r.decided)?.day || null })),
    skipped: (run.results || []).filter((x) => x.result === 'skipped').map((x) => x.name),
  };
}

// The league's files, read by path from ~/Workspace/ops (never this repo). One list for the script, the preview and the
// tests. insuranceAfter is the Data Center "add additional insureds" run of Dec 9 (all 13 names Approved for 2027):
// the newest insurance fact, so a go-live run cannot fall back to the 8:53 AM read by leaving a flag off.
const OPS = join(homedir(), 'Workspace', 'ops');
export const OPS_SOURCES = {
  master: join(OPS, 'bls-fields/master-plan-2026-12/fields-master.json'),
  requests: join(OPS, 'bls-fmx/recheck-2026-12-06/live-export-requests-from-2027-01-01.csv'),
  occurrences: join(OPS, 'bls-fmx/recheck-2026-12-06/live-export-occurrences-2027-01-01-to-2027-07-31.csv'),
  insurance: join(OPS, 'bls-volunteers/datacenter/dc-insurance-2026-12-09.json'),
  insuranceAfter: join(OPS, 'bls-volunteers/datacenter/dc-add-insureds-2026-12-09.json'),
  contacts: join(OPS, 'bls-fields/owner-contacts.json'),
  // Each site's address, map pin and parking line, researched and checked against an aerial picture (Dec 11).
  locations: join(OPS, 'bls-fields/site-views-2026-12-11/site-locations.json'),
  // The season's divisions as families see them, with Little League's field sizes (Dec 11). Which divisions fit which
  // field is worked out from these and each field's sizes when the board reads it; nothing about fits is imported.
  divisions: join(OPS, 'bls-fields/divisions-2027.json'),
  map: join(OPS, 'bls-field-command/plan-2026-12-05/preseason-import-map.json'),
};

export function loadSources(paths) {
  const need = (k) => {
    if (!paths[k]) throw new Error(`no path for ${k}`);
    if (!existsSync(paths[k])) throw new Error(`${k}: not found at ${paths[k]}`);
    return readFileSync(paths[k], 'utf8');
  };
  const src = {
    paths,
    master: JSON.parse(need('master')),
    requests: parseCsv(need('requests')),
    occurrences: parseCsv(need('occurrences')),
    insurance: parseInsuranceRead(JSON.parse(need('insurance'))),
    map: JSON.parse(need('map')),
    insuranceAfter: null,
    laterReads: [],
    contacts: null,
    locations: null,
    divisions: null,
  };
  if (paths.insuranceAfter) src.insuranceAfter = parseInsuranceAddRun(JSON.parse(need('insuranceAfter')));
  if (paths.contacts) src.contacts = JSON.parse(need('contacts'));
  if (paths.locations) src.locations = JSON.parse(need('locations'));
  if (paths.divisions) src.divisions = JSON.parse(need('divisions'));
  // Any later "add" run next to the read, so a newer state of the Data Center is never missed silently.
  const dir = dirname(paths.insurance);
  const readTime = statSync(paths.insurance).mtimeMs;
  for (const f of readdirSync(dir)) {
    if (!/^dc-add-insureds-.*\.json$/.test(f)) continue;
    const p = join(dir, f);
    if (p === paths.insuranceAfter || statSync(p).mtimeMs <= readTime) continue;
    try {
      const r = parseInsuranceAddRun(JSON.parse(readFileSync(p, 'utf8')));
      if (r && r.names.length) src.laterReads.push({ path: p, ...r });
    } catch { /* not a run file */ }
  }
  return src;
}

// ---------- words ----------

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dowOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const dayWords = (day) => `${DOW[dowOf(day)]} ${MON[+day.slice(5, 7) - 1]} ${+day.slice(8, 10)}`;
const monDay = (day) => `${MON[+day.slice(5, 7) - 1]} ${+day.slice(8, 10)}`;
const spanWords = (a, b) => (a === b ? monDay(a) : `${monDay(a)} to ${monDay(b)}`);
const clock = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
const half = (h) => (h < 12 ? 'AM' : 'PM');
const timeWords = (s, e) => (half(s.h) === half(e.h)
  ? `${clock(s.h, s.m)} to ${clock(e.h, e.m)} ${half(e.h)}`
  : `${clock(s.h, s.m)} ${half(s.h)} to ${clock(e.h, e.m)} ${half(e.h)}`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function daysWords(set) {
  const d = [...set].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const key = d.join(',');
  if (key === '1,2,3,4,5') return 'Mon to Fri';
  if (key === '6,0') return 'Sat and Sun';
  return d.map((x) => DOW[x]).join(', ');
}

// Screen text: no em or en dash, never "BLS" alone, the design's spelling corrections.
export function cleanText(s, fixes = []) {
  if (s == null) return s;
  let t = String(s);
  for (const [from, to] of fixes) t = t.split(from).join(to);
  t = t.replace(/\s*[\u2013\u2014]\s*/g, ', ');
  t = t.replace(/\bBLS LL\b/g, 'BLSLL');
  t = t.replace(/\bBLS\b(?! Little League)/g, 'BLSLL');
  return t.replace(/[ \t]{2,}/g, ' ').trim();
}

export const slug = (s) => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const shortHash = (s) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 10);

// ---------- the model: what the import wants in the database ----------

// One site's location columns from its record in the site locations file (or all empty when there is none).
export function siteLocation(r, clean = (x) => x) {
  const out = { address: null, address_confirmed: false, lat: null, lng: null, pin_confirmed: false, parking_note: null };
  if (!r) return out;
  const address = clean(String(r.address || '').trim()) || null;
  const lat = Number(r.lat), lng = Number(r.lng);
  const pin = r.lat != null && r.lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!pin && (r.lat != null || r.lng != null)) throw new Error(`locations: site ${r.key} has a pin out of range`);
  return {
    address, address_confirmed: !!address && r.address_confidence === 'high',
    lat: pin ? lat : null, lng: pin ? lng : null, pin_confirmed: pin && r.picture_verified === true,
    parking_note: ['high', 'medium'].includes(r.parking_confidence) ? clean(String(r.parking || '').trim()) || null : null,
  };
}

export function buildModel(src) {
  const { master, map } = src;
  const fx = map.text_fixes || [];
  const clean = (s) => (s == null || s === '' ? null : cleanText(s, fx));
  const conflicts = [];
  const corrections = [];
  const say = (s) => conflicts.push(cleanText(s, fx));

  const owners = map.owners.map((o, i) => ({ ...o, notes: clean(o.notes), how_to_book: clean(o.how_to_book), sort: i }));
  const ownerByRef = new Map(owners.map((o) => [o.ref, o]));
  const own = (ref, what) => {
    if (ref == null) return null;
    if (!ownerByRef.has(ref)) throw new Error(`map: ${what} names owner "${ref}", not in owners`);
    return ref;
  };

  const sites = map.sites.map((s, i) => ({
    key: s.key, name: clean(s.name), short_name: clean(s.short_name), owner: own(s.owner, `site ${s.key}`),
    active: s.active !== false, storage_note: clean(s.storage_note), owner_contact: null, sort: i + 1, approvers: new Set(),
    ...siteLocation(null),
  }));
  const siteByKey = new Map(sites.map((s) => [s.key, s]));

  // Site locations: the address (confirmed only at high confidence), the map pin (confirmed only when the picture was
  // checked) and the parking line (high or medium confidence only), by site key.
  if (src.locations) {
    const seen = new Set();
    for (const r of src.locations.sites || []) {
      const s = siteByKey.get(r.key);
      if (!s) { say(`The site locations file names site "${r.key}", which is not in the import map: not imported.`); continue; }
      if (seen.has(r.key)) throw new Error(`locations: site ${r.key} is listed twice`);
      seen.add(r.key);
      Object.assign(s, siteLocation(r, clean));
      if (r.parking && !s.parking_note) say(`${s.name}: the parking line is ${r.parking_confidence || 'of unknown'} confidence; left out.`);
    }
    for (const s of sites) if (s.active && !seen.has(s.key)) say(`${s.name} is in use but has no record in the site locations file: address, pin and parking left empty.`);
  }

  // Requests from the district, by number: the export is the record, the master file's copy is checked against it.
  const csvById = new Map(src.requests.map((r) => [String(r.ID).trim(), r]));
  const occById = new Map();
  for (const o of src.occurrences) {
    const id = String(o.Name || '').split(' - ')[0].trim();
    if (!occById.has(id)) occById.set(id, []);
    occById.get(id).push(o);
  }

  // Fields, in sheet order.
  const fields = [];
  const gear = [];
  const masterById = new Map();
  const districtReq = new Map();                     // request number -> { json, fields: [] }
  const mappedIds = new Set(Object.keys(map.fields));
  const sheetFields = [...master.fields].sort((a, b) => a.sheet_row - b.sheet_row);
  for (const f of sheetFields) {
    masterById.set(f.id, f);
    const m = map.fields[f.id];
    if (!m) { say(`Field "${f.name}" (${f.id}) is in the master file but not in the import map: not imported.`); continue; }
    mappedIds.delete(f.id);
    const site = siteByKey.get(m.site);
    if (!site) throw new Error(`map: field ${f.id} names site "${m.site}", not in sites`);
    const feet = (x) => (x?.state === 'unknown' ? null : x?.state === 'listed' ? [...x.feet] : []);
    const b = f.bases || {};
    const bases = b.condition === 'unknown' ? 'unknown' : b.condition === 'none' ? 'none'
      : b.condition === 'new' && b.double_first ? 'new_double_first'
      : b.condition === 'old' && b.double_first ? 'old_double_first'
      : b.condition === 'old' ? 'old' : 'unknown';
    if (b.condition === 'new' && !b.double_first) say(`${f.name}: bases "${b.sheet}" fit no choice; imported as unknown.`);
    const lightSrc = f.lights?.source || [];
    const hasLights = f.lights?.value === 'Yes';
    const lightsConfirmed = !!f.lights && lightSrc.includes('walk');
    const reqs = f.reservation_spring_2027?.requests || [];
    const resources = [...new Set(reqs.map((r) => r.this_field_is).filter(Boolean))];
    const ownerName = m.owner_name !== undefined ? m.owner_name
      : resources.length === 1 && !/\+/.test(resources[0]) ? resources[0] : null;
    // The master file's notes, minus stale ones and those the map's own note already says (skip_notes).
    const skip = m.skip_notes || [];
    const jsonNotes = (f.notes || []).filter((n) => !(typeof n === 'object' && n.stale))
      .map((n) => (typeof n === 'string' ? n : n.text)).filter((t) => !skip.some((k) => t.includes(k)));
    const notes = [m.note, ...jsonNotes].map(clean).filter(Boolean);
    const field = {
      key: f.id, site: site.key, name: clean(m.name), sheet_name: f.name, owner_name: ownerName,
      use: f.use === 'Practice' ? 'practice' : 'game_practice', surface: m.surface || 'grass_dirt',
      base_feet: feet(f.base_distances), rubber_feet: feet(f.rubber_distances),
      rubber_nail_down: !!f.rubber_distances?.nail_down, bases,
      has_lights: hasLights, lights_confirmed: lightsConfirmed,
      notes: [...new Set(notes)].join('\n') || null, sort: fields.filter((x) => x.site === site.key).length + 1,
      active: m.active !== false && site.active,
      owner: site.owner, row: f.sheet_row,
    };
    fields.push(field);
    if (m.correction) corrections.push(clean(m.correction));

    // Gear: the sheet's Drag, Chalker, Chalk and Dig out tool columns, then Storage as the job box row.
    const place = map.storage_places?.[f.storage] || null;
    const add = (item, row) => gear.push({ field: f.id, item, state: row.state, qty: row.qty ?? null, kept_in: clean(row.kept_in) ?? null });
    const mine = {};
    for (const item of ['drag', 'chalker', 'chalk', 'dig_out_tool']) {
      const v = String(f.equipment?.[item] ?? '').trim();
      let row = null;
      if (/^yes$/i.test(v)) row = { state: 'yes' };
      else if (/^no$/i.test(v)) row = { state: 'no' };
      else if (/^shared$/i.test(v)) row = { state: 'shared' };
      else if (/^(\d+)\s*bags?$/i.test(v)) row = { state: 'yes', qty: +/^(\d+)/.exec(v)[1] };
      else if (/^n\/a$/i.test(v) || v === '') row = null;
      else { say(`${f.name}: ${item} "${v}" is not a known value; imported as not known.`); row = { state: 'unknown' }; }
      if (row && place && row.state !== 'no') row.kept_in = place;
      if (row) mine[item] = row;
    }
    const st = String(f.storage || '').trim();
    const box = /^job box(?:\s*\((\d+)\))?$/i.exec(st);
    if (box) mine.job_box = { state: 'yes', qty: box[1] ? +box[1] : 1 };
    else if (/^no$/i.test(st)) mine.job_box = { state: 'no' };
    else if (!place && st) say(`${f.name}: storage "${st}" is not a known place; no job box row.`);
    for (const [item, row] of Object.entries(m.gear || {})) {
      if (row === null) delete mine[item]; else mine[item] = { ...(mine[item] || {}), ...row };
    }
    for (const [item, row] of Object.entries(mine)) add(item, row);

    // District requests on this field.
    for (const r of reqs) {
      if (!/^\d+$/.test(String(r.id))) continue;
      if (!districtReq.has(r.id)) districtReq.set(r.id, { json: r, fields: [] });
      districtReq.get(r.id).fields.push(f.id);
    }
  }
  for (const id of mappedIds) say(`The import map names field ${id}, which is not in the master file.`);

  // Permits: the district's requests, then the map's (a To confirm request for every other owner, the events).
  const permits = [];
  const districtRef = map.district_owner;
  const stat = map.district_status;
  const usedCsv = new Set();
  for (const [id, { json: r, fields: fkeys }] of [...districtReq.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const csv = csvById.get(id);
    usedCsv.add(id);
    if (!csv) say(`District request ${id} is in the master file but not in the requests export.`);
    const rawStatus = csv?.Status?.trim() || r.status;
    const status = stat[rawStatus];
    if (!status) throw new Error(`district request ${id}: status "${rawStatus}" is not in the map's district_status`);
    if (csv && r.status !== csv.Status.trim()) say(`District request ${id}: master file says "${r.status}", the export says "${csv.Status.trim()}". The export wins.`);
    const occ = occById.get(id) || [];
    const live = occ.filter((o) => o.Status.trim() !== 'Canceled');
    const gone = occ.filter((o) => o.Status.trim() === 'Canceled');
    if (live.length !== r.dates_active || gone.length !== r.dates_canceled) {
      say(`District request ${id}: the master file counts ${r.dates_active} dates and ${r.dates_canceled} cancelled, the dates export has ${live.length} and ${gone.length}. The export wins.`);
    }
    const csvRes = String(csv?.Resources || '').split('\n').map((x) => x.trim()).filter(Boolean).sort();
    const jsonRes = [...(r.resources_on_request || [])].sort();
    if (csv && csvRes.join('|') !== jsonRes.join('|')) say(`District request ${id}: resources differ (export ${csvRes.join(', ')}; master file ${jsonRes.join(', ')}).`);
    const approvers = String(csv?.['Approving user'] || '').split('\n').map((x) => x.trim()).filter(Boolean);
    for (const fk of fkeys) {
      const fld = fields.find((x) => x.key === fk);
      if (fld) for (const a of approvers) siteByKey.get(fld.site).approvers.add(a);
    }
    const stamps = (col) => String(csv?.[col] || '').split('\n').map((x) => parseStamp(x)?.day).filter(Boolean);
    const statusOn = status === 'approved' ? stamps('Approval time').sort().pop() || null
      : status === 'asked' ? stamps('Requested on').sort().pop() || null
      : map.permit_status_on?.[id] || stamps('Last edited').sort().pop() || null;
    const prefix = map.district_title_prefix || '';
    const title = clean(String(r.name || csv?.Name || id).replace(/^\d+\s*-\s*/, '').replace(prefix, ''));
    permits.push({
      key: `district-${id}`, owner: districtRef, owner_kind: ownerByRef.get(districtRef).permit_owner, request_ref: id,
      title, covers: coversWords(live, gone), status, raw_status: rawStatus, status_on: statusOn, next_step: null,
      note: (r.notes || []).map(clean).filter(Boolean).join(' ') || null, fields: fkeys, district: true,
    });
  }
  for (const id of csvById.keys()) if (!usedCsv.has(id)) say(`District request ${id} is in the export but on no field in the master file: not imported.`);
  for (const p of map.permits) {
    let covers = clean(p.covers) || null;
    if (p.covers_from_events) {
      const ev = masterById.get(p.covers_from_events)?.reservation_spring_2027?.confirmed_dates || [];
      covers = ev.length
        ? clean(ev.map((e) => `${dayWords(e.date)}: ${String(e.event).replace(/\s*\((Mon|Tue|Wed|Thu|Fri|Sat|Sun)\)\s*$/, '')}`).join('; ') + '. Times to enter.')
        : null;
    }
    for (const fk of p.fields) if (!fields.some((x) => x.key === fk)) throw new Error(`map: permit ${p.key} names field ${fk}, not imported`);
    permits.push({
      key: p.key, owner: own(p.owner, `permit ${p.key}`), owner_kind: ownerByRef.get(p.owner).permit_owner, request_ref: null,
      title: clean(p.title), covers, status: p.status, status_on: p.status_on || null, next_step: clean(p.next_step) || null,
      note: clean(p.note), fields: [...p.fields], district: false,
    });
  }
  // Every owner but the district has a To confirm (or later) request, so nothing is left to a default.
  for (const o of owners) {
    if (o.ref === districtRef) continue;
    if (!permits.some((p) => p.owner === o.ref)) say(`Owner ${o.name} has no request in the map: add a To confirm request for it.`);
  }

  for (const s of sites) {
    if (s.approvers.size) s.owner_contact = clean(`Approvers in the district system: ${[...s.approvers].join(', ')} (Dec 6 export)`);
    delete s.approvers;
  }

  const rules = map.rules.map((r) => ({ ...r, owner: own(r.owner, `rule ${r.key}`), said: clean(r.said),
                                        site: r.site || null, dows: r.dows || null, at_time: r.at_time || null,
                                        from_day: r.from_day || null, to_day: r.to_day || null, days: r.days ?? null }));

  // Insurance: the policies and the certificate from the map, checked against the read; the names from the read.
  const ins = map.insurance;
  const read = src.insurance;
  const policies = ins.policies.map((p) => ({ ...p, fee_cents_per_name: p.fee_cents_per_name ?? ins.fee_cents_per_name ?? 5200 }));
  for (const p of policies) {
    const r = read.policies.find((x) => x.year === p.year);
    if (!r) say(`League policy ${p.year} is not in the Data Center read.`);
    else if (r.covers_from !== p.covers_from || r.covers_to !== p.covers_to || r.status !== p.status) {
      say(`League policy ${p.year}: the map says ${p.covers_from} to ${p.covers_to} ${p.status}, the read says ${r.covers_from} to ${r.covers_to} ${r.status}.`);
    }
  }
  const certs = ins.certificates.map((c) => ({ ...c, owner: own(c.owner, `certificate ${c.key}`) }));
  const nameMap = ins.names || {};
  const names = [];
  const years = [...new Set(policies.map((p) => p.year))].sort();
  const firstYear = years[0];
  const readNames = (y) => read.names.filter((n) => n.year === y);
  const nameRow = (year, n, status, extra = {}) => {
    const m = nameMap[n.legal_name];
    if (!m) say(`Additional insured "${n.legal_name}" (${year}) is not in the import map: imported with no owner.`);
    return {
      key: `insured-${year}-${slug(n.legal_name)}`, year, policy: policies.find((p) => p.year === year).key,
      legal_name: n.legal_name, owner: own(m?.owner ?? null, `insured name ${n.legal_name}`), site: m?.site ?? null,
      status, requested_on: n.requested_on || null, approved_on: status === 'approved' || status === 'delivered' ? n.decided_on || null : null,
      delivered_on: null, cert: null, note: null, ...extra,
    };
  };
  const readStatus = (s) => (s === 'approved' ? 'approved' : s === 'rejected' ? 'rejected' : 'requested');
  for (const year of years) {
    let rows = readNames(year);
    let from = 'read';
    if (src.insuranceAfter && src.insuranceAfter.names.some((n) => n.year === year)) {
      rows = src.insuranceAfter.names.filter((n) => n.year === year);
      from = 'after';
    }
    if (year === firstYear || rows.length) {
      for (const n of rows) {
        const m = nameMap[n.legal_name];
        const certKey = year === firstYear ? m?.delivered_2026 : null;
        if (certKey) {
          const c = certs.find((x) => x.key === certKey);
          names.push(nameRow(year, n, 'delivered', { delivered_on: c.delivered_on, cert: certKey,
            note: 'Delivered: the copy on file in the district system.' }));
        } else names.push(nameRow(year, n, readStatus(n.status)));
      }
    }
    if (year !== firstYear) {
      // Names the league had last year and has not added this year: To decide (13 for 2027 on Dec 9).
      const prev = names.filter((n) => n.year === year - 1);
      for (const p of prev) {
        if (names.some((n) => n.year === year && n.legal_name === p.legal_name)) continue;
        names.push({ ...nameRow(year, { legal_name: p.legal_name }, 'to_decide'), requested_on: null, approved_on: null,
                     note: `Named for ${year - 1}; not added for ${year} yet.` });
      }
      if (from === 'read' && rows.length === 0 && ins.facts_2027_names !== 'none_added' && year === 2027) {
        say('The map does not say whether any 2027 names were added; the read shows none.');
      }
    }
  }
  for (const later of src.laterReads || []) {
    const added = later.names.filter((n) => n.status === 'approved');
    if (!added.length) continue;
    const imported = names.filter((n) => n.year === added[0].year && ['requested', 'approved', 'delivered'].includes(n.status)).length;
    if (imported < added.length) {
      const when = later.at ? new Date(later.at).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit' }).replace(/,/g, '') + ' Pacific' : 'date not on file';
      say(`A later Data Center run (${basename(later.path)}, ${when}) shows ${added.length} names approved for ${added[0].year}`
        + (later.skipped.length ? ` (skipped: ${later.skipped.join(', ')})` : '')
        + `. This list follows the read given (${imported} added). Re-run with --insurance-after ${later.path.replace(homedir(), '~')} to import them.`);
    }
  }

  const supplies = (map.supplies || []).map((s) => ({ ...s, item: clean(s.item), place: clean(s.place), low_at: s.low_at ?? 0 }));

  // Owner contacts (the board's Contacts section): people at each owner, plus its booking system as one line.
  // Board side only. A group may cover two owners ("Orting": the Lions and the City of Orting); each gets its own row.
  const contacts = [];
  if (src.contacts) {
    const groupOwners = map.contacts_owners || {};
    for (const g of src.contacts.owners || []) {
      const refs = groupOwners[g.owner];
      if (!refs) { say(`Owner contacts for "${g.owner}" match no owner in the import map: not imported.`); continue; }
      const rows = (g.contacts || []).map((c) => ({
        name: c.name, role: c.role, email: c.email, phone: c.phone,
        note: [c.note, c.hours ? `Hours: ${c.hours}` : null].filter(Boolean).join('. ') || null,
      }));
      if (g.system) {
        const m = /^([^:]{1,60}):\s*(.+)$/.exec(String(g.system));
        rows.push({ name: m ? m[1] : 'Booking system', role: 'Booking system', note: m ? m[2] : g.system });
      }
      for (const ref of refs) {
        own(ref, `contacts "${g.owner}"`);
        rows.forEach((c, i) => contacts.push({
          key: `contact-${slug(ref)}-${slug(c.name)}`, owner: ref, name: clean(c.name), role: clean(c.role) ?? null,
          email: c.email ? String(c.email).trim() : null, phone: clean(c.phone) ?? null, note: clean(c.note) ?? null,
          source: clean(g.source) || 'Owner contacts list, Dec 9', sort: i + 1,
        }));
      }
    }
  }

  // Needs: the master file's field needs, one per item with every field it covers; the league items; the map's own.
  const source = map.source_label || 'Fields master plan';
  const groups = new Map();
  for (const f of sheetFields) {
    if (!fields.some((x) => x.key === f.id)) continue;
    for (const n of f.needs || []) {
      const title = clean(n.item);
      if (!groups.has(title)) groups.set(title, { title, type: n.type, fields: [], raw: n.item });
      const g = groups.get(title);
      if (g.type !== n.type) say(`Need "${title}" has two types (${g.type}, ${n.type}); kept ${g.type}.`);
      if (!g.fields.includes(f.id)) g.fields.push(f.id);
    }
  }
  const needs = [];
  const fieldOf = (k) => fields.find((x) => x.key === k);
  for (const g of groups.values()) {
    const kind = map.need_kinds[g.type];
    if (!kind) throw new Error(`map: need type "${g.type}" has no kind`);
    const ownersOf = [...new Set(g.fields.map((k) => fieldOf(k).owner))];
    const sitesOf = [...new Set(g.fields.map((k) => fieldOf(k).site))];
    // A paperwork, access or decision need sits on the one open request that covers all its fields, if there is one.
    const onPermits = ['paperwork', 'access', 'decision'].includes(kind)
      ? permits.filter((p) => ['to_confirm', 'asked'].includes(p.status) && g.fields.every((k) => p.fields.includes(k))) : [];
    needs.push({
      key: `fm-${shortHash(g.title)}`, title: g.title, kind, owner: ownersOf.length === 1 ? ownersOf[0] : null,
      site: sitesOf.length === 1 ? sitesOf[0] : null, permit: onPermits.length === 1 ? onPermits[0].key : null,
      due_on: map.need_due?.[g.raw] || map.need_due?.[g.title] || null, note: null, source, fields: g.fields,
    });
  }
  const items = master.program_items || [];
  const needTitle = (key) => clean((map.needs || []).find((n) => n.key === key)?.title || key);
  (map.program_items || []).forEach((pm, i) => {
    const item = items[i];
    if (!item) { say(`The map names league item ${i + 1}, which is not in the master file.`); return; }
    if (pm.fold) { corrections.push(`League item folded into the need "${needTitle(pm.fold)}": ${clean(item.item)}`); return; }
    const title = clean(pm.title || item.item);
    needs.push({
      key: `fm-league-${shortHash(clean(item.item))}`, title, kind: pm.kind || map.need_kinds[item.type], owner: own(pm.owner ?? null, 'league item'),
      site: pm.site || null, permit: null, due_on: pm.due_on || null, note: null, source, fields: pm.fields || [],
    });
  });
  if (items.length !== (map.program_items || []).length) say(`The master file has ${items.length} league items; the map covers ${(map.program_items || []).length}.`);
  for (const n of map.needs || []) {
    needs.push({ key: n.key, title: clean(n.title), kind: n.kind, owner: own(n.owner ?? null, `need ${n.key}`), site: n.site || null,
                 permit: n.permit || null, due_on: n.due_on || null, note: clean(n.note) || null,
                 source: clean(n.source) || source, fields: n.fields || [] });
  }
  for (const n of needs) {
    if (n.title.length > 300) throw new Error(`need ${n.key}: title over 300 characters`);
    if (n.site && !siteByKey.has(n.site)) throw new Error(`need ${n.key}: site ${n.site} not in sites`);
  }

  // The season's divisions (sport and name as families see them, base and rubber distances, the other name). One per
  // sport and name; the file must be for the season this import makes.
  let divisions = null;
  if (src.divisions) {
    const dv = src.divisions;
    if (dv.season !== map.season.name) throw new Error(`divisions: the file is for "${dv.season}", the import makes "${map.season.name}"`);
    const feet = (v, what) => {
      if (v === null || v === undefined) return null;
      if (!Number.isInteger(v) || v < 20 || v > 120) throw new Error(`divisions: ${what} is not a distance in feet`);
      return v;
    };
    const seen = new Set();
    divisions = (dv.divisions || []).map((d, i) => {
      if (!['baseball', 'softball', 'challenger'].includes(d.sport)) throw new Error(`divisions: row ${i + 1} has no sport we know`);
      const name = clean(String(d.name || '').trim());
      if (!name) throw new Error(`divisions: row ${i + 1} has no name`);
      const k = `${d.sport} ${name}`.toLowerCase();
      if (seen.has(k)) throw new Error(`divisions: ${d.sport} ${name} is listed twice`);
      seen.add(k);
      if (d.base_feet == null) throw new Error(`divisions: ${d.sport} ${name} has no base distance`);
      const inches = d.rubber_inches ?? null;
      if (inches !== null && (!Number.isInteger(inches) || inches < 1 || inches > 11 || d.rubber_feet == null)) throw new Error(`divisions: ${d.sport} ${name} has rubber inches that do not fit`);
      return { sport: d.sport, name, also_called: clean(d.also) || null, base_feet: feet(d.base_feet, `${d.sport} ${name} base`),
               rubber_feet: feet(d.rubber_feet, `${d.sport} ${name} rubber`), rubber_inches: inches, sort: i + 1 };
    });
    if (!divisions.length) throw new Error('divisions: the file lists no division');
  }

  return {
    built: master.built, league: map.league, season: map.season, person: map.entered_by, divisions,
    owners, sites, fields, gear, permits, rules, policies, certs, names, supplies, needs, contacts: src.contacts ? contacts : null,
    conflicts, corrections, unknowns: (map.unknowns || []).map(clean), notImported: (map.not_imported || []).map(clean),
    checks: map.checks || null,
  };
}

// 'Mon to Fri 5:00 to 8:00 PM, 95 dates, Feb 15 to Jun 25'
export function coversWords(live, gone) {
  const describe = (rows) => {
    const days = new Set(), times = new Map(), dates = [];
    for (const o of rows) {
      const s = parseStamp(o['Event starts']), e = parseStamp(o['Event ends']);
      if (!s?.day || s.h === undefined || !e) continue;
      dates.push(s.day);
      days.add(dowOf(s.day));
      const t = timeWords(s, e);
      times.set(t, (times.get(t) || 0) + 1);
    }
    dates.sort();
    const ts = [...times.entries()].sort((a, b) => b[1] - a[1]);
    const main = ts[0] ? ts[0][0] : '';
    const other = ts.slice(1).map(([t, n]) => `${t} on ${plural(n, 'date', 'dates')}`).join(', ');
    return { days: daysWords(days), main, other, n: dates.length, first: dates[0], last: dates[dates.length - 1] };
  };
  if (live.length) {
    const d = describe(live);
    return `${d.days} ${d.main}${d.other ? ` (${d.other})` : ''}, ${plural(d.n, 'date', 'dates')}, ${spanWords(d.first, d.last)}`
      + (gone.length ? ` (${gone.length} cancelled)` : '');
  }
  if (gone.length) {
    const d = describe(gone);
    return `${d.days} ${d.main}, ${plural(d.n, 'date', 'dates')}, all cancelled, ${spanWords(d.first, d.last)}`;
  }
  return null;
}

// ---------- the sync: one walk that a dry run and a write share ----------

const EMPTY_ENUMS = { bases: 'unknown', state: 'unknown' };
const isEmpty = (col, v) => v === null || v === undefined || v === '' || (EMPTY_ENUMS[col] !== undefined && v === EMPTY_ENUMS[col]);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const lit = (v) => (Array.isArray(v) ? `{${v.join(',')}}` : v);

class Report {
  constructor() { this.tables = new Map(); }
  t(name) {
    if (!this.tables.has(name)) this.tables.set(name, { add: [], fill: [], same: 0, kept: [] });
    return this.tables.get(name);
  }
  add(name, entry) { this.t(name).add.push(entry); }
  fill(name, entry) { this.t(name).fill.push(entry); }
  same(name) { this.t(name).same++; }
  kept(name, entry) { this.t(name).kept.push(entry); }
  counts() {
    const out = {};
    for (const [k, v] of this.tables) out[k] = { add: v.add.length, fill: v.fill.length, same: v.same, kept: v.kept.length };
    return out;
  }
  get changes() {
    let n = 0;
    for (const v of this.tables.values()) n += v.add.length + v.fill.length;
    return n;
  }
}

export async function syncImport(db, model, { write = false } = {}) {
  const rep = new Report();
  const id = { owner: new Map(), site: new Map(), field: new Map(), permit: new Map(), policy: new Map(), cert: new Map(), need: new Map() };
  const isNew = (v) => typeof v === 'string' && v.startsWith('new:');
  const one = async (sql, p = []) => (await db.rows(sql, p))[0]?.r ?? null;
  const insert = async (table, row, returning = 'id') => {
    const cols = Object.keys(row);
    const sql = `insert into ${table} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`
      + (returning ? ` returning ${returning}` : '');
    const r = await db.rows(sql, cols.map((c) => lit(row[c])));
    return returning ? r[0][returning] : null;
  };
  const update = async (table, where, whereVals, changes) => {
    const cols = Object.keys(changes);
    const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
    const w = where.replace(/\$(\d+)/g, (_, n) => `$${+n + cols.length}`);
    await db.rows(`update ${table} set ${sets} where ${w}`, [...cols.map((c) => lit(changes[c])), ...whereVals]);
  };

  // Compare an existing row with what the import wants: fill empty columns, keep (and report) the tool's values.
  const settle = async (table, label, existing, want, { fill = [], compare = [], where, whereVals, extra = {} }) => {
    const fills = { ...extra }, kept = [];
    for (const c of fill) {
      if (want[c] === undefined || isEmpty(c, want[c])) continue;
      if (isEmpty(c, existing[c])) fills[c] = want[c];
      else if (!same(existing[c], want[c])) kept.push(c);
    }
    for (const c of compare) {
      if (want[c] === undefined || fill.includes(c)) continue;
      if (!same(existing[c], want[c])) kept.push(c);
    }
    if (Object.keys(fills).length) {
      rep.fill(table, { label, cols: fills });
      if (write) await update(`fs.${table}`, where, whereVals, fills);
    } else rep.same(table);
    if (kept.length) rep.kept(table, { label, cols: Object.fromEntries(kept.map((c) => [c, { tool: existing[c], file: want[c] }])) });
  };

  // league (one row)
  {
    const lg = model.league;
    const ex = await one('select to_jsonb(l) as r from fs.league l');
    if (!ex) {
      rep.add('league', { label: lg.name, detail: `short name ${lg.short_name}, mail from ${lg.mail_from}` });
      if (write) await insert('fs.league', { one: true, name: lg.name, short_name: lg.short_name, tz: lg.tz, mail_domain: lg.mail_domain, mail_from: lg.mail_from }, null);
    } else await settle('league', lg.name, ex, lg, { compare: ['name', 'short_name', 'mail_from'] });
  }
  // season
  let seasonId;
  {
    const s = model.season;
    const ex = await one('select to_jsonb(s) as r from fs.seasons s where name = $1', [s.name]);
    if (!ex) {
      rep.add('seasons', { label: s.name, detail: `${dayWords(s.first_day)} to ${dayWords(s.last_day)}, ${s.status === 'setup' ? 'in setup' : s.status}` });
      seasonId = write ? await insert('fs.seasons', { name: s.name, first_day: s.first_day, last_day: s.last_day, status: s.status }) : `new:${s.name}`;
    } else {
      seasonId = ex.id;
      await settle('seasons', s.name, ex, s, { compare: ['first_day', 'last_day'] });
    }
  }
  // the season's divisions, by sport and name: sizes and the other name fill only while empty (no pitcher is an empty
  // rubber distance, so a rubber set in the tool stays)
  for (const d of model.divisions || []) {
    const ex = isNew(seasonId) ? null
      : await one('select to_jsonb(d) as r from fs.divisions d where season_id = $1 and sport = $2 and name = $3', [seasonId, d.sport, d.name]);
    const row = { season_id: seasonId, sport: d.sport, name: d.name, sort: d.sort, base_feet: d.base_feet, rubber_feet: d.rubber_feet,
                  rubber_inches: d.rubber_inches, also_called: d.also_called };
    const label = divisionLabel(d);
    if (!ex) {
      rep.add('divisions', { label, d });
      if (write) await insert('fs.divisions', row);
    } else {
      await settle('divisions', label, ex, row, { fill: ['base_feet', 'rubber_feet', 'rubber_inches', 'also_called'],
        where: 'id = $1', whereVals: [ex.id] });
    }
  }
  // the person who enters the certificate (the league's Scheduler mailbox)
  let personId;
  {
    const p = model.person;
    const ex = await one('select to_jsonb(p) as r from fs.people p where email = $1', [p.email]);
    if (!ex) {
      rep.add('people', { label: p.name, detail: `${p.email} (records who entered the certificate; no role is given here)` });
      personId = write ? await insert('fs.people', { name: p.name, email: p.email }) : `new:${p.email}`;
    } else { personId = ex.id; rep.same('people'); }
  }
  // owners, by name
  for (const o of model.owners) {
    const ex = await one('select to_jsonb(o) as r from fs.owners o where name = $1', [o.name]);
    const row = { name: o.name, kind: o.kind, sheet_group: o.sheet_group, confirmed: o.confirmed, how_to_book: o.how_to_book,
                  needs_insurance: o.needs_insurance, insurance_rule_confirmed: o.insurance_rule_confirmed, notes: o.notes };
    if (!ex) {
      rep.add('owners', { label: o.name, o });
      id.owner.set(o.ref, write ? await insert('fs.owners', row) : `new:${o.ref}`);
    } else {
      id.owner.set(o.ref, ex.id);
      await settle('owners', o.name, ex, row, { fill: ['sheet_group', 'how_to_book', 'notes'],
        compare: ['kind', 'confirmed', 'needs_insurance', 'insurance_rule_confirmed'], where: 'id = $1', whereVals: [ex.id] });
    }
  }
  // sites, by key. The address fills only while the site has none, its "confirmed" with it; the pin (lat, lng and its
  // "confirmed") only while the site has no pin; a value on file, or a pin set at the field, is never overwritten.
  for (const s of model.sites) {
    const ex = await one('select to_jsonb(s) as r from fs.sites s where key = $1', [s.key]);
    const ownerId = id.owner.get(s.owner);
    const row = { key: s.key, name: s.name, short_name: s.short_name, owner_id: ownerId, storage_note: s.storage_note,
                  owner_contact: s.owner_contact, sort: s.sort, active: s.active, address: s.address,
                  address_confirmed: s.address_confirmed, lat: s.lat, lng: s.lng, pin_confirmed: s.pin_confirmed, parking_note: s.parking_note };
    if (!ex) {
      rep.add('sites', { label: s.name, s });
      id.site.set(s.key, write ? await insert('fs.sites', row) : `new:${s.key}`);
    } else {
      id.site.set(s.key, ex.id);
      const extra = {};
      if (isEmpty('address', ex.address) && s.address && s.address_confirmed && !ex.address_confirmed) extra.address_confirmed = true;
      if (ex.lat == null && ex.lng == null && s.lat != null) {
        extra.lat = s.lat; extra.lng = s.lng;
        if (s.pin_confirmed && !ex.pin_confirmed) extra.pin_confirmed = true;
      } else if (s.lat != null && (Number(ex.lat) !== s.lat || Number(ex.lng) !== s.lng)) {
        rep.kept('sites', { label: s.name, cols: { pin: { tool: [Number(ex.lat), Number(ex.lng)], file: [s.lat, s.lng] } } });
      }
      await settle('sites', s.name, ex, row, { fill: ['storage_note', 'owner_contact', 'address', 'parking_note'],
        compare: isNew(ownerId) ? ['name', 'short_name', 'active'] : ['name', 'short_name', 'owner_id', 'active'], where: 'id = $1', whereVals: [ex.id], extra });
    }
  }
  // fields, by key
  for (const f of model.fields) {
    const ex = await one('select to_jsonb(f) as r from fs.fields f where key = $1', [f.key]);
    const siteId = id.site.get(f.site);
    const row = { key: f.key, site_id: siteId, name: f.name, sheet_name: f.sheet_name, owner_name: f.owner_name, use: f.use,
                  surface: f.surface, base_feet: f.base_feet, rubber_feet: f.rubber_feet, rubber_nail_down: f.rubber_nail_down,
                  bases: f.bases, has_lights: f.has_lights, lights_confirmed: f.lights_confirmed, notes: f.notes, sort: f.sort,
                  active: f.active };
    if (!ex) {
      rep.add('fields', { label: f.key, f });
      id.field.set(f.key, write ? await insert('fs.fields', row) : `new:${f.key}`);
    } else {
      id.field.set(f.key, ex.id);
      // Lights are "empty" only while nobody has said: no lights and not confirmed. The nail down flag goes with an
      // empty rubber size.
      const extra = {};
      if (!ex.has_lights && !ex.lights_confirmed && (f.has_lights || f.lights_confirmed)) {
        extra.has_lights = f.has_lights; extra.lights_confirmed = f.lights_confirmed;
      }
      if (ex.rubber_feet === null && f.rubber_feet !== null && f.rubber_nail_down && !ex.rubber_nail_down) extra.rubber_nail_down = true;
      await settle('fields', f.key, ex, row, { fill: ['sheet_name', 'owner_name', 'base_feet', 'rubber_feet', 'bases', 'notes'],
        compare: ['name', 'use', 'surface', 'active'], where: 'id = $1', whereVals: [ex.id], extra });
    }
  }
  // gear, by field and item
  for (const g of model.gear) {
    const fid = id.field.get(g.field);
    const ex = isNew(fid) ? null : await one('select to_jsonb(g) as r from fs.field_gear g where field_id = $1 and item = $2', [fid, g.item]);
    const row = { field_id: fid, item: g.item, state: g.state, qty: g.qty, kept_in: g.kept_in };
    if (!ex) {
      rep.add('field_gear', { label: `${g.field} ${g.item}`, g });
      if (write) await insert('fs.field_gear', row, null);
    } else if (ex.state === 'unknown' && g.state !== 'unknown') {
      const fills = { state: g.state, qty: g.qty, kept_in: g.kept_in };
      rep.fill('field_gear', { label: `${g.field} ${g.item}`, cols: fills });
      if (write) await update('fs.field_gear', 'field_id = $1 and item = $2', [fid, g.item], fills);
    } else {
      rep.same('field_gear');
      if (!same(ex.state, g.state) || !same(ex.qty, g.qty) || !same(ex.kept_in, g.kept_in)) {
        rep.kept('field_gear', { label: `${g.field} ${g.item}`, cols: { gear: { tool: [ex.state, ex.qty, ex.kept_in], file: [g.state, g.qty, g.kept_in] } } });
      }
    }
  }
  // permits, by key (a district request also by its number)
  for (const p of model.permits) {
    const ownerId = id.owner.get(p.owner);
    let ex = await one('select to_jsonb(p) as r from fs.permits p where key = $1', [p.key]);
    if (!ex && p.request_ref && !isNew(ownerId)) {
      ex = await one('select to_jsonb(p) as r from fs.permits p where owner_id = $1 and request_ref = $2', [ownerId, p.request_ref]);
    }
    const row = { season_id: seasonId, owner: p.owner_kind, owner_id: ownerId, key: p.key, request_ref: p.request_ref, title: p.title,
                  covers: p.covers, status: p.status, status_on: p.status_on, next_step: p.next_step, note: p.note };
    let pid;
    if (!ex) {
      rep.add('permits', { label: p.key, p });
      pid = write ? await insert('fs.permits', row) : `new:${p.key}`;
    } else {
      pid = ex.id;
      await settle('permits', p.key, ex, row, { fill: ['key', 'title', 'covers', 'status_on', 'next_step', 'note'],
        compare: ['status'], where: 'id = $1', whereVals: [ex.id] });
    }
    id.permit.set(p.key, pid);
    // its fields: all of them for a new request, or when the request has none yet; never replaced
    const have = isNew(pid) ? [] : (await db.rows('select field_id from fs.permit_fields where permit_id = $1', [pid])).map((r) => r.field_id);
    const want = p.fields.map((k) => id.field.get(k));
    if (have.length === 0) {
      for (const [i, fid] of want.entries()) {
        rep.add('permit_fields', { label: `${p.key} ${p.fields[i]}` });
        if (write) await insert('fs.permit_fields', { permit_id: pid, field_id: fid }, null);
      }
    } else {
      rep.same('permit_fields');
      const a = [...have].sort(), b = want.filter((x) => !isNew(x)).sort();
      if (!same(a, b) || b.length !== want.length) rep.kept('permit_fields', { label: p.key, cols: { fields: { tool: have.length, file: want.length } } });
    }
  }
  // owner rules, by key
  for (const r of model.rules) {
    const ex = await one('select to_jsonb(r) as r from fs.owner_rules r where key = $1', [r.key]);
    const siteId = r.site ? id.site.get(r.site) : null;
    const row = { key: r.key, owner_id: id.owner.get(r.owner), site_id: siteId, rule: r.rule, dows: r.dows, at_time: r.at_time,
                  from_day: r.from_day, to_day: r.to_day, days: r.days, said: r.said };
    if (!ex) {
      rep.add('owner_rules', { label: r.key, r });
      if (write) await insert('fs.owner_rules', row);
    } else await settle('owner_rules', r.key, ex, row, { compare: ['rule', 'from_day', 'to_day', 'said'] });
  }
  // league policies, by key or year
  for (const p of model.policies) {
    let ex = await one('select to_jsonb(p) as r from fs.insurance_policies p where key = $1', [p.key]);
    if (!ex) ex = await one('select to_jsonb(p) as r from fs.insurance_policies p where year = $1', [p.year]);
    const row = { key: p.key, year: p.year, policy_ref: p.policy_ref, covers_from: p.covers_from, covers_to: p.covers_to,
                  status: p.status, fee_cents_per_name: p.fee_cents_per_name, source: p.source, note: p.note };
    if (!ex) {
      rep.add('insurance_policies', { label: p.key, p });
      id.policy.set(p.key, write ? await insert('fs.insurance_policies', row) : `new:${p.key}`);
    } else {
      id.policy.set(p.key, ex.id);
      await settle('insurance_policies', p.key, ex, row, { fill: ['key', 'policy_ref', 'source', 'note'],
        compare: ['covers_from', 'covers_to', 'status', 'fee_cents_per_name'], where: 'id = $1', whereVals: [ex.id] });
    }
  }
  // certificates, by key
  for (const c of model.certs) {
    const ex = await one('select to_jsonb(c) as r from fs.insurance_certs c where key = $1', [c.key]);
    const row = { key: c.key, owner_id: id.owner.get(c.owner), covers_from: c.covers_from, covers_to: c.covers_to,
                  delivered_on: c.delivered_on, entered_by: personId };
    if (!ex) {
      rep.add('insurance_certs', { label: c.key, c });
      id.cert.set(c.key, write ? await insert('fs.insurance_certs', row) : `new:${c.key}`);
    } else {
      id.cert.set(c.key, ex.id);
      await settle('insurance_certs', c.key, ex, row, { compare: ['covers_from', 'covers_to', 'delivered_on'] });
    }
  }
  // additional insureds, by key or (policy, legal name)
  for (const n of model.names) {
    const pol = id.policy.get(n.policy);
    let ex = await one('select to_jsonb(n) as r from fs.insured_names n where key = $1', [n.key]);
    if (!ex && !isNew(pol)) ex = await one('select to_jsonb(n) as r from fs.insured_names n where policy_id = $1 and legal_name = $2', [pol, n.legal_name]);
    const row = { key: n.key, policy_id: pol, legal_name: n.legal_name, owner_id: n.owner ? id.owner.get(n.owner) : null,
                  site_id: n.site ? id.site.get(n.site) : null, status: n.status, requested_on: n.requested_on,
                  approved_on: n.approved_on, delivered_on: n.delivered_on, cert_id: n.cert ? id.cert.get(n.cert) : null, note: n.note };
    if (!ex) {
      rep.add('insured_names', { label: n.key, n });
      if (write) await insert('fs.insured_names', row);
    } else {
      await settle('insured_names', n.key, ex, row, { fill: ['key', 'owner_id', 'site_id', 'requested_on', 'approved_on', 'note'],
        compare: ['status'], where: 'id = $1', whereVals: [ex.id] });
    }
  }
  // owner contacts, by key (fs/db/204): only adds and fills; a contact edited or retired in the tool stays as it is
  for (const c of model.contacts || []) {
    const ex = await one('select to_jsonb(c) as r from fs.owner_contacts c where key = $1', [c.key]);
    const row = { key: c.key, owner_id: id.owner.get(c.owner), name: c.name, role: c.role, email: c.email, phone: c.phone,
                  note: c.note, source: c.source, sort: c.sort };
    if (!ex) {
      rep.add('owner_contacts', { label: c.key, c });
      if (write) await insert('fs.owner_contacts', row);
    } else {
      await settle('owner_contacts', c.key, ex, row, { fill: ['role', 'email', 'phone', 'note', 'source'], compare: ['name'],
        where: 'id = $1', whereVals: [ex.id] });
    }
  }
  // supplies, by item and place
  for (const s of model.supplies) {
    const ex = await one('select to_jsonb(s) as r from fs.supplies s where item = $1 and place = $2', [s.item, s.place]);
    const row = { item: s.item, site_id: s.site ? id.site.get(s.site) : null, place: s.place, qty: s.qty, low_at: s.low_at };
    if (!ex) {
      rep.add('supplies', { label: `${s.item} ${s.place}`, s });
      if (write) await insert('fs.supplies', row);
    } else await settle('supplies', `${s.item} ${s.place}`, ex, row, { compare: ['qty'] });
  }
  // needs, by key, with their fields and an "added" line under each new one
  for (const n of model.needs) {
    const ex = await one('select to_jsonb(n) as r from fs.needs n where key = $1', [n.key]);
    const row = { key: n.key, title: n.title, kind: n.kind, owner_id: n.owner ? id.owner.get(n.owner) : null,
                  site_id: n.site ? id.site.get(n.site) : null, permit_id: n.permit ? id.permit.get(n.permit) : null,
                  status: 'open', due_on: n.due_on, note: n.note, source: n.source };
    let nid;
    if (!ex) {
      rep.add('needs', { label: n.key, n });
      if (write) {
        nid = await insert('fs.needs', row);
        await insert('fs.need_events', { need_id: nid, what: 'added', status: 'open', note: `Imported: ${n.source}` }, null);
      } else nid = `new:${n.key}`;
      rep.add('need_events', { label: n.key });
    } else {
      nid = ex.id;
      await settle('needs', n.key, ex, row, { fill: ['owner_id', 'site_id', 'permit_id', 'due_on', 'note', 'source'],
        compare: ['title', 'kind'], where: 'id = $1', whereVals: [ex.id] });
    }
    id.need.set(n.key, nid);
    const have = isNew(nid) ? [] : (await db.rows('select field_id from fs.need_fields where need_id = $1', [nid])).map((r) => r.field_id);
    if (have.length === 0) {
      for (const k of n.fields) {
        rep.add('need_fields', { label: `${n.key} ${k}` });
        if (write) await insert('fs.need_fields', { need_id: nid, field_id: id.field.get(k) }, null);
      }
    } else rep.same('need_fields');
  }

  if (write && rep.changes > 0) {
    await insert('fs.log', { via: 'setup', action: 'fields_imported', subject: `fields master ${model.built}`,
                             detail: JSON.stringify(rep.counts()) }, null);
  }
  return rep;
}

// Dry run: reads only. Write: one transaction; the same walk, so it does exactly what the dry run listed.
export async function planImport(driver, model) {
  return syncImport(driver, model, { write: false });
}

export async function applyImport(driver, model) {
  let rep;
  await driver.begin(async (tx) => { rep = await syncImport(tx, model, { write: true }); });
  return rep;
}

// ---------- the printed list ----------

const KIND_WORD = { school_district: 'school district', city: 'city', hoa: 'HOA', school: 'school', club: 'club', other: 'other' };
const PERMIT_WORD = { to_confirm: 'To confirm', asked: 'Asked', approved: 'Agreed', denied: 'Denied', cancelled: 'Cancelled', what_if: 'What-if' };
const PERMIT_ORDER = ['approved', 'asked', 'to_confirm', 'denied', 'cancelled', 'what_if'];
const NAME_WORD = { to_decide: 'To decide', add: 'Add', requested: 'Requested', approved: 'Approved', delivered: 'Delivered', rejected: 'Rejected', not_needed: 'Not needed' };
const NEED_KIND = { insurance: 'Insurance', paperwork: 'Paperwork', access: 'Access', gear: 'Gear', field_facts: 'Field facts', decision: 'Decisions', project: 'Projects', upkeep: 'Upkeep' };
const GEAR_WORD = { drag: 'Drag', chalker: 'Chalker', chalk: 'Chalk', dig_out_tool: 'Dig out tool', bases: 'Bases', pitching_rubber: 'Pitching rubber', home_plate: 'Home plate', job_box: 'Job box' };
const GEAR_ORDER = ['bases', 'pitching_rubber', 'home_plate', 'drag', 'chalker', 'chalk', 'dig_out_tool', 'job_box'];
const TABLES = [
  ['league', 'League row'], ['seasons', 'Season'], ['divisions', 'Divisions'], ['people', 'People'], ['owners', 'Owners'], ['sites', 'Sites'],
  ['fields', 'Fields'], ['field_gear', 'Gear rows'], ['permits', 'Requests'], ['permit_fields', 'Request fields'],
  ['owner_rules', 'Owner rules'], ['insurance_policies', 'League policies'], ['insurance_certs', 'Certificates'],
  ['insured_names', 'Additional insureds'], ['owner_contacts', 'Owner contacts'], ['supplies', 'Supplies'], ['needs', 'Needs'],
  ['need_fields', 'Need fields'], ['need_events', 'Need history lines'],
];
const dateWords = (d) => (d ? `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)} ${d.slice(0, 4)}` : '');
const SPORT_WORD = { baseball: 'Baseball', softball: 'Softball', challenger: 'Challenger' };
// 'Baseball AAA (Minors)', 'Challenger'
export const divisionLabel = (d) => `${d.sport === 'challenger' ? '' : `${SPORT_WORD[d.sport]} `}${d.name}${d.also_called ? ` (${d.also_called})` : ''}`;
// '60 ft bases, 46 ft rubber'; '90 ft bases, 60 ft 6 in rubber'; '60 ft bases, no pitcher'
export const divisionSizes = (d) => `${d.base_feet} ft bases, ${d.rubber_feet == null ? 'no pitcher' : `${d.rubber_feet} ft${d.rubber_inches ? ` ${d.rubber_inches} in` : ''} rubber`}`;

export function factsWords(f) {
  const base = f.base_feet === null ? 'base size unknown' : f.base_feet.length === 0 ? 'no base pegs' : `${f.base_feet.join(', ')} ft bases`;
  const rubber = f.rubber_feet === null ? 'rubber unknown'
    : f.rubber_feet.length === 0 ? (f.rubber_nail_down ? 'nail down rubber' : 'no rubber')
    : `rubber ${f.rubber_feet.join(', ')}${f.rubber_nail_down ? ' or nail down' : ''}`;
  const bases = { new_double_first: 'new bases, double 1st', old_double_first: 'old bases, double 1st', old: 'old bases', none: 'no bases', unknown: 'bases unknown' }[f.bases];
  const lights = f.has_lights ? (f.lights_confirmed ? 'lights (field walk)' : 'lights (not confirmed)')
    : f.lights_confirmed ? 'no lights (field walk)' : 'lights unknown';
  const surface = { grass_dirt: 'grass and dirt', turf: 'turf', grass: 'grass' }[f.surface];
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  return [f.use === 'practice' ? 'Practice only' : 'Games and practice', `${base}, ${rubber} (not confirmed)`, bases, lights, surface].map(cap).join('. ');
}

const gearWords = (g) => `${GEAR_WORD[g.item]}: ${[
  { yes: g.qty === null && !g.kept_in ? 'yes' : null, no: 'no', shared: 'shared', unknown: 'not known' }[g.state],
  g.qty !== null ? (g.item === 'chalk' ? plural(g.qty, 'bag', 'bags') : String(g.qty)) : null,
  g.kept_in].filter(Boolean).join(', ')}`;

// The counts, then a hash of every row the run would add or fill: two lists with the same counts but different rows
// (13 names To decide against 13 Approved) sign differently, so a live write refuses a list the owner did not read.
export function rowsHash(rep) {
  const h = createHash('sha256');
  for (const [t] of TABLES) {
    const x = rep.tables.get(t) || { add: [], fill: [] };
    h.update(`${t}\n${JSON.stringify(x.add)}\n${JSON.stringify(x.fill)}\n`, 'utf8');
  }
  return h.digest('hex').slice(0, 16);
}

export function countSignature(rep) {
  const c = rep.counts();
  return TABLES.map(([t]) => `${t}=${c[t]?.add ?? 0}+${c[t]?.fill ?? 0}`).join(' ') + ` rows=${rowsHash(rep)}`;
}

// A live write goes ahead only when the list the owner read (its saved text) carries this run's signature.
export function approvedMatches(listText, rep) {
  const m = /COUNT SIGNATURE[^:]*: (.*)$/m.exec(String(listText || ''));
  const approved = m ? m[1].trim() : null;
  const now = countSignature(rep);
  return { ok: approved === now, approved, now };
}

export function formatList(model, rep, meta = {}) {
  const L = [];
  const c = rep.counts();
  const T = (t) => rep.t(t);
  const added = (t) => new Set(T(t).add.map((e) => e.label));
  const owner = (ref) => model.owners.find((o) => o.ref === ref);
  const site = (key) => model.sites.find((s) => s.key === key);
  const field = (key) => model.fields.find((f) => f.key === key);
  const fieldName = (key) => { const f = field(key); return f ? `${site(f.site).short_name} ${f.name}` : key; };
  const mark = (set, label) => (set.has(label) ? '+' : '=');
  const pad = (s, n) => String(s).padEnd(n);
  const num = (s) => String(s).padStart(6);

  L.push(meta.write ? 'FIELDS IMPORT: WRITTEN' : 'FIELDS IMPORT: DRY RUN. Nothing was written.');
  if (meta.made) L.push(`Made ${meta.made}.`);
  if (meta.target) L.push(`Target: ${meta.target}.`);
  L.push('Marks: + would add, ~ would fill an empty column, = already there (left as is).');
  L.push('Rules: matched on stable keys; only adds rows and fills empty columns; never overwrites a value edited in the tool; never deletes; never touches held time.');
  if (meta.sources) {
    L.push('', 'SOURCES');
    for (const [k, v] of Object.entries(meta.sources)) L.push(`  ${pad(k, 22)} ${v}`);
  }

  L.push('', 'COUNTS', `  ${pad('', 26)}${num('add')}${num('fill')}${num('there')}${num('kept')}`);
  for (const [t, label] of TABLES) {
    const x = c[t] || { add: 0, fill: 0, same: 0, kept: 0 };
    L.push(`  ${pad(label, 26)}${num(x.add)}${num(x.fill)}${num(x.same)}${num(x.kept)}`);
  }
  const fa = model.fields.filter((f) => f.active).length;
  const sa = model.sites.filter((s) => s.active).length;
  const dist = model.permits.filter((p) => p.district);
  const byStatus = (list) => PERMIT_ORDER.map((s) => [s, list.filter((p) => p.status === s).length]).filter(([, n]) => n)
    .map(([s, n]) => `${n} ${PERMIT_WORD[s]}`).join(', ');
  const others = model.permits.filter((p) => !p.district);
  const yearNames = (y) => model.names.filter((n) => n.year === y);
  const openNeeds = model.needs.length;
  L.push('', 'IN WORDS');
  L.push(`  1 season: ${model.season.name}, ${dayWords(model.season.first_day)} to ${dayWords(model.season.last_day)} (stand-ins), in setup.`);
  if (model.divisions) {
    const n = (s) => model.divisions.filter((d) => d.sport === s).length;
    L.push(`  ${plural(model.divisions.length, 'division', 'divisions')} for ${model.season.name} (${n('baseball')} baseball, ${n('softball')} softball${n('challenger') ? `, ${n('challenger')} Challenger` : ''}), each with its base and rubber distances; which fit each field is worked out from the sizes, not imported.`);
  }
  L.push(`  ${model.owners.length} owners. ${model.sites.length} sites (${sa} active). ${model.fields.length} fields (${fa} active).`);
  {
    const on = model.sites.filter((s) => s.address);
    L.push(`  Site locations: ${plural(on.length, 'address', 'addresses')} (${on.filter((s) => s.address_confirmed).length} confirmed, `
      + `${on.filter((s) => !s.address_confirmed).length} to confirm), ${plural(model.sites.filter((s) => s.lat != null).length, 'map pin', 'map pins')} `
      + `(${model.sites.filter((s) => s.pin_confirmed).length} checked on the picture), ${plural(model.sites.filter((s) => s.parking_note).length, 'parking line', 'parking lines')}.`);
  }
  const tc = others.filter((p) => p.status === 'to_confirm');
  const tcDistrict = tc.filter((p) => p.owner_kind === 'district').length;
  const rest = others.filter((p) => p.status !== 'to_confirm');
  L.push(`  ${dist.length} district requests: ${byStatus(dist)}. ${tc.length} To confirm requests: ${tc.length - tcDistrict} for the ${plural(new Set(tc.filter((p) => p.owner_kind !== 'district').map((p) => p.owner)).size, 'owner', 'owners')} other than the district`
    + (tcDistrict ? `, ${tcDistrict} for district ${tcDistrict === 1 ? 'field' : 'fields'} with no request` : '') + '.'
    + (rest.length ? ` ${rest.length} other: ${rest.map((p) => `${p.title} (${PERMIT_WORD[p.status]})`).join(', ')}.` : ''));
  L.push(`  ${plural(model.rules.length, 'owner rule', 'owner rules')}. ${plural(model.certs.length, 'certificate', 'certificates')}. ${plural(model.policies.length, 'league policy', 'league policies')}.`);
  for (const y of [...new Set(model.names.map((n) => n.year))].sort()) {
    const ys = yearNames(y);
    const st = Object.entries(ys.reduce((a, n) => ({ ...a, [n.status]: (a[n.status] || 0) + 1 }), {})).map(([s, n]) => `${n} ${NAME_WORD[s]}`).join(', ');
    const addedN = ys.filter((n) => ['requested', 'approved', 'delivered'].includes(n.status)).length;
    L.push(`  ${y} additional insureds: ${ys.length} (${st})${y === Math.max(...model.names.map((n) => n.year)) ? `; ${addedN === 0 ? 'none added yet' : `${addedN} added`}` : ', history'}.`);
  }
  const contactless = model.owners.filter((o) => !(model.contacts || []).some((x) => x.owner === o.ref));
  if (model.contacts) L.push(`  ${plural(model.contacts.length, 'owner contact', 'owner contacts')} for ${plural(model.owners.length - contactless.length, 'owner', 'owners')}; "Contact needed" on ${contactless.length}.`);
  L.push(`  ${model.supplies.length} supply counts. ${openNeeds} open needs: ${Object.entries(NEED_KIND).map(([k, w]) => [w, model.needs.filter((n) => n.kind === k).length]).filter(([, n]) => n).map(([w, n]) => `${w} ${n}`).join(', ')}.`);

  L.push('', 'CONFLICTS AND UNKNOWNS');
  if (!model.conflicts.length) L.push('  Sources agree: every district request matches the exports (status, dates, fields).');
  for (const x of model.conflicts) L.push(`  ! ${x}`);
  for (const x of model.unknowns) L.push(`  ? ${x}`);

  L.push('', 'CORRECTIONS APPLIED (design section 7)');
  for (const x of model.corrections) L.push(`  * ${x}`);

  const fillLines = (t) => {
    for (const e of T(t).fill) L.push(`  ~ ${e.label}: fill ${Object.entries(e.cols).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join('; ')}`);
    for (const e of T(t).kept) L.push(`  = ${e.label}: kept as the tool has it (${Object.entries(e.cols).map(([k, v]) => `${k}: tool ${JSON.stringify(v.tool)}, file ${JSON.stringify(v.file)}`).join('; ')})`);
  };

  if (model.divisions) {
    const dAdd = added('divisions');
    L.push('', `DIVISIONS (${model.divisions.length}, ${model.season.name}, as families see them; sizes from Little League's field specifications)`);
    for (const d of model.divisions) L.push(`  ${mark(dAdd, divisionLabel(d))} ${divisionLabel(d)}: ${divisionSizes(d)}.`);
    fillLines('divisions');
  }

  const oAdd = added('owners');
  L.push('', `OWNERS (${model.owners.length})`);
  for (const o of model.owners) {
    const kw = KIND_WORD[o.kind];
    L.push(`  ${mark(oAdd, o.name)} ${o.name}. ${kw[0].toUpperCase() + kw.slice(1)}, ${o.confirmed ? 'confirmed' : 'owner to confirm'}. How to book: ${o.how_to_book || 'not known'}. `
      + `Certificate: ${!o.needs_insurance ? 'not needed' : o.insurance_rule_confirmed ? 'needed (confirmed)' : 'needed (a stand-in, warns amber)'}. Request owner: ${o.permit_owner}.`);
    if (o.notes) L.push(`      ${o.notes}`);
  }
  fillLines('owners');

  const sAdd = added('sites'), fAdd = added('fields'), gAdd = added('field_gear');
  L.push('', `SITES AND FIELDS (${model.sites.length} sites, ${sa} active; ${model.fields.length} fields, ${fa} active)`);
  for (const s of model.sites) {
    L.push(`  ${mark(sAdd, s.name)} ${s.name} (on cards: ${s.short_name}). Owner: ${owner(s.owner).name}. ${s.active ? 'Active' : 'INACTIVE'}.`);
    L.push(`      Address: ${s.address ? `${s.address} (${s.address_confirmed ? 'confirmed' : 'to confirm'})` : 'none in the file'}`);
    L.push(`      Map pin: ${s.lat != null ? `${s.lat}, ${s.lng} (${s.pin_confirmed ? 'checked on the picture' : 'not checked'})` : 'none in the file'}`);
    if (s.parking_note) L.push(`      Parking: ${s.parking_note}`);
    if (s.storage_note) L.push(`      Storage: ${s.storage_note}`);
    if (s.owner_contact) L.push(`      Fix-it contact (crew only): ${s.owner_contact}`);
    for (const f of model.fields.filter((x) => x.site === s.key)) {
      L.push(`      ${mark(fAdd, f.key)} ${f.name}${f.active ? '' : ' (INACTIVE)'} [sheet row ${f.row}: ${f.sheet_name}]${f.owner_name ? ` [district name: ${f.owner_name}]` : ''}`);
      L.push(`          ${factsWords(f)}.`);
      const gs = model.gear.filter((g) => g.field === f.key).sort((a, b) => GEAR_ORDER.indexOf(a.item) - GEAR_ORDER.indexOf(b.item));
      L.push(`          Gear: ${gs.length ? gs.map((g) => `${gearWords(g)}${gAdd.has(`${g.field} ${g.item}`) ? '' : ' (there)'}`).join('; ') : 'none on the sheet (turf or bare field)'}`);
      if (f.notes) for (const n of f.notes.split('\n')) L.push(`          Note: ${n}`);
      const ps = model.permits.filter((p) => p.fields.includes(f.key));
      L.push(`          Requests: ${ps.length ? ps.map((p) => `${p.district ? p.request_ref : p.title} ${PERMIT_WORD[p.status]}`).join(', ') : 'none'}`);
      const ns = model.needs.filter((n) => n.fields.includes(f.key));
      if (ns.length) L.push(`          Needs: ${ns.length}`);
    }
  }
  fillLines('sites'); fillLines('fields'); fillLines('field_gear');

  const pAdd = added('permits');
  L.push('', `REQUESTS (${model.permits.length})`);
  L.push(`  District, from the Dec 6 exports (${dist.length}: ${byStatus(dist)}):`);
  for (const p of [...dist].sort((a, b) => PERMIT_ORDER.indexOf(a.status) - PERMIT_ORDER.indexOf(b.status) || a.request_ref.localeCompare(b.request_ref))) {
    L.push(`  ${mark(pAdd, p.key)} ${p.request_ref} ${p.title}: ${PERMIT_WORD[p.status]} (export: ${p.raw_status})${p.status_on ? `, since ${dayWords(p.status_on)}` : ''}.`);
    L.push(`      Covers: ${p.covers || 'no dates'}`);
    L.push(`      Fields: ${p.fields.map(fieldName).join(', ')}`);
    if (p.note) L.push(`      Note: ${p.note}`);
  }
  L.push(`  Other owners and fields with no district request (${others.length}):`);
  for (const p of others) {
    L.push(`  ${mark(pAdd, p.key)} ${p.title} (${owner(p.owner).name}, request owner ${p.owner_kind}): ${PERMIT_WORD[p.status]}.${p.next_step ? ` Next: ${p.next_step}.` : ''}`);
    if (p.covers) L.push(`      Covers: ${p.covers}`);
    L.push(`      Fields: ${p.fields.length ? p.fields.map(fieldName).join(', ') : 'none on the field sheet'}`);
    if (p.note) L.push(`      Note: ${p.note}`);
  }
  L.push(`  Request fields to link: ${c.permit_fields?.add ?? 0}.`);
  fillLines('permits'); fillLines('permit_fields');

  const rAdd = added('owner_rules');
  L.push('', `OWNER RULES (${model.rules.length}, each in the owner's words; warnings only)`);
  for (const r of model.rules) {
    const what = r.rule === 'request_window' ? `request window ${dateWords(r.from_day)} to ${dateWords(r.to_day)}`
      : r.rule === 'nothing_after' ? `nothing after ${dayWords(r.from_day)}` : 'in its words';
    L.push(`  ${mark(rAdd, r.key)} ${owner(r.owner).name}: ${what}. "${r.said}"`);
  }
  fillLines('owner_rules');

  L.push('', 'INSURANCE (warnings only; nothing removes time)');
  const cAdd = added('insurance_certs'), polAdd = added('insurance_policies'), nAdd = added('insured_names');
  L.push(`  Certificates (${model.certs.length}):`);
  for (const x of model.certs) {
    L.push(`  ${mark(cAdd, x.key)} ${owner(x.owner).name}: covers ${dateWords(x.covers_from)} to ${dateWords(x.covers_to)} (runs out ${dayWords(x.covers_to)}), delivered ${dateWords(x.delivered_on)}.`);
    if (x.about) L.push(`      ${cleanText(x.about)}`);
  }
  L.push(`  League policies (${model.policies.length}):`);
  for (const p of model.policies) {
    L.push(`  ${mark(polAdd, p.key)} ${p.year}: ${p.policy_ref || 'certificate number not on file'}, ${dateWords(p.covers_from)} to ${dateWords(p.covers_to)}, ${p.status}, $${p.fee_cents_per_name / 100} per additional insured. ${p.source}.`);
  }
  const lastYear = Math.max(...model.names.map((n) => n.year));
  for (const y of [...new Set(model.names.map((n) => n.year))].sort()) {
    const ys = yearNames(y);
    const addedN = ys.filter((n) => ['requested', 'approved', 'delivered'].includes(n.status)).length;
    L.push(`  Additional insureds ${y} (${ys.length})${y < lastYear ? ', history' : addedN === 0 ? ', none added yet: each To decide' : `, ${addedN} added`}:`);
    for (const n of ys) {
      const where = [n.owner ? owner(n.owner).name : 'no owner on file (a need says so)', n.site ? site(n.site).name : null].filter(Boolean).join(', ');
      const when = [n.requested_on ? `requested ${dateWords(n.requested_on)}` : null, n.approved_on ? `approved ${dateWords(n.approved_on)}` : null,
                    n.delivered_on ? `delivered ${dateWords(n.delivered_on)}` : null].filter(Boolean).join(', ');
      L.push(`  ${mark(nAdd, n.key)} ${n.legal_name}: ${NAME_WORD[n.status]}${when ? ` (${when})` : ''}. ${where}.`);
    }
  }
  fillLines('insurance_certs'); fillLines('insurance_policies'); fillLines('insured_names');

  const ctAdd = added('owner_contacts');
  if (model.contacts) L.push('', `OWNER CONTACTS (${model.contacts.length}; board side only, never on the coach side)`);
  for (const o of model.contacts ? model.owners : []) {
    const cs = (model.contacts || []).filter((x) => x.owner === o.ref);
    if (!cs.length) { L.push(`    ${o.name}: Contact needed`); continue; }
    L.push(`    ${o.name}:`);
    for (const x of cs) {
      L.push(`  ${mark(ctAdd, x.key)} ${[x.name, x.role, x.email, x.phone].filter(Boolean).join(', ')}${x.note ? `. ${x.note}` : ''}`);
    }
  }
  fillLines('owner_contacts');

  const supAdd = added('supplies');
  L.push('', `SUPPLIES (${model.supplies.length}; the five shed notes)`);
  for (const s of model.supplies) L.push(`  ${mark(supAdd, `${s.item} ${s.place}`)} ${s.place}: ${s.item} ${s.qty}${s.said ? ` (${s.said})` : ''}`);
  fillLines('supplies');

  const needAdd = added('needs');
  L.push('', `NEEDS (${model.needs.length} open; the master file's ${model.needs.filter((n) => n.key.startsWith('fm-') && !n.key.startsWith('fm-league-')).length} field items, one per item with every field it covers, its league items and the insurance read)`);
  for (const [k, w] of Object.entries(NEED_KIND)) {
    const ns = model.needs.filter((n) => n.kind === k);
    if (!ns.length) continue;
    L.push(`  ${w} (${ns.length}):`);
    for (const n of [...ns].sort((a, b) => (a.due_on || '9').localeCompare(b.due_on || '9'))) {
      // as the board shows it: a field on the need's own site by its name, left out when the site has one field or
      // the field is just "Field"
      const shown = n.fields.filter((x) => !(n.site && field(x)?.site === n.site
        && (field(x).name === 'Field' || model.fields.filter((f) => f.site === n.site).length === 1)));
      const where = [n.owner ? owner(n.owner).name : null, n.site ? site(n.site).name : null,
                     shown.length ? shown.map((x) => (n.site && field(x)?.site === n.site ? field(x).name : fieldName(x))).join(', ') : null]
        .filter(Boolean).join(' · ');
      L.push(`  ${mark(needAdd, n.key)} ${n.title}`);
      L.push(`      ${[where ? `Where: ${where}` : 'Where: the league', n.permit ? `Request: ${model.permits.find((p) => p.key === n.permit).title}` : null,
                    n.due_on ? `Due ${dayWords(n.due_on)}` : null, `From: ${n.source}`].filter(Boolean).join('. ')}.`);
      if (n.note) L.push(`      Note: ${n.note}`);
    }
  }
  fillLines('needs');

  L.push('', 'NOT IMPORTED');
  for (const x of model.notImported) L.push(`  - ${x}`);
  if (meta.extra) L.push('', ...meta.extra);
  L.push('', `COUNT SIGNATURE (a live write refuses unless it matches the approved list): ${countSignature(rep)}`);
  return L.join('\n') + '\n';
}
