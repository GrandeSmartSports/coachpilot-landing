#!/usr/bin/env node
// Fields import: owners, sites (address, map pin, parking), fields, gear, the season's divisions, requests, owner rules,
// insurance, supplies and needs from one master file, the district's Dec 6 exports, the Data Center insurance read, the
// site locations file and the divisions file (design section 7; preseason plan P1 task 13; site locations and
// divisions Dec 11).
//
//   node scripts/fs-import-fields.mjs                       dry run on a fresh in-memory database built from fs/db
//   node scripts/fs-import-fields.mjs --preview --out F     dry run, saved to F, then (in memory only) apply it, prove a
//                                                            second run adds nothing, and show the Status board
//   node scripts/fs-import-fields.mjs --apply               write to the in-memory database (nothing leaves this machine)
//   node scripts/fs-import-fields.mjs --target live --ok "Daniel 2026-12-11" [--write --approved F]
//
// Sources (fs/lib/import-fields.mjs OPS_SOURCES, all in ~/Workspace/ops; each can be given by flag): --master,
// --requests, --occurrences, --insurance (the Dec 9 read), --insurance-after (the Dec 9 add run: all 13 names for
// 2027 Approved; "none" to leave it out), --contacts (owner-contacts.json; "none" to leave it out), --locations
// (site-locations.json, Dec 11: address, map pin, parking line; "none" to leave it out), --divisions (divisions-2027.json,
// Dec 11: the season's divisions with their base and rubber distances; "none" to leave it out), --map.
//
// Always prints the list first. Writes only with --write (or --apply, the same). Matches on stable keys, only adds rows and fills empty
// columns, never overwrites a value edited in the tool, never deletes, never touches held time.
// --target live: refuses without the owner's dated OK (today or the 7 days before) and FS_DB_URL (never printed);
// with --write it also needs --approved <the saved dry-run list> and refuses if the signature differs (the counts
// and a hash of every row, so a list with the same counts but other rows is refused too).
// Sources are read by path; league data never lives in this repo.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { memoryDb, pgliteDriver, postgresDriver, up, liveConnect, listFiles } from '../fs/lib/runner.mjs';
import { loadSources, buildModel, planImport, applyImport, formatList, countSignature, approvedMatches, OPS_SOURCES } from '../fs/lib/import-fields.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const orNone = (v) => (v === 'none' ? null : v);
const paths = {
  master: opt('master', OPS_SOURCES.master),
  requests: opt('requests', OPS_SOURCES.requests),
  occurrences: opt('occurrences', OPS_SOURCES.occurrences),
  insurance: opt('insurance', OPS_SOURCES.insurance),
  insuranceAfter: orNone(opt('insurance-after', OPS_SOURCES.insuranceAfter)),
  contacts: orNone(opt('contacts', OPS_SOURCES.contacts)),
  locations: orNone(opt('locations', OPS_SOURCES.locations)),
  divisions: orNone(opt('divisions', OPS_SOURCES.divisions)),
  map: opt('map', OPS_SOURCES.map),
};
const write = has('write') || has('apply');
const target = opt('target', 'pglite');
const say = (s) => process.stdout.write(s.endsWith('\n') ? s : s + '\n');

function okDate(ok, today = new Date()) {
  const m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(ok || '');
  if (!m || !/[A-Za-z]/.test(ok.replace(m[0], ''))) return null;
  const d = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const days = (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - d) / 86400000;
  return days >= 0 && days <= 7 ? m[0] : null;
}

function pacific(when) {
  return new Date(when).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric',
    year: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/,/g, '') + ' Pacific';
}

function made() {
  return pacific(new Date());
}

function sourceLines(src) {
  const at = (p) => p.replace(homedir(), '~');
  const out = {
    'fields master': `${at(paths.master)} (built ${src.master.built}, ${src.master.fields.length} fields)`,
    'district requests': `${at(paths.requests)} (${src.requests.length} requests)`,
    'district dates': `${at(paths.occurrences)} (${src.occurrences.length} dates)`,
    'insurance read': `${at(paths.insurance)} (read ${src.insurance.at ? pacific(src.insurance.at) : 'date not on file'})`,
    'import map': at(paths.map),
  };
  if (paths.insuranceAfter) out['insurance, later run'] = `${at(paths.insuranceAfter)} (run ${src.insuranceAfter?.at ? pacific(src.insuranceAfter.at) : 'date not on file'})`;
  if (paths.contacts) out['owner contacts'] = `${at(paths.contacts)} (${(src.contacts?.owners || []).length} owner groups)`;
  if (paths.locations) out['site locations'] = `${at(paths.locations)} (${(src.locations?.sites || []).length} sites, made ${src.locations?.made || 'date not on file'})`;
  if (paths.divisions) out['divisions'] = `${at(paths.divisions)} (${(src.divisions?.divisions || []).length} divisions for ${src.divisions?.season || 'no season'}, made ${src.divisions?.made || 'date not on file'})`;
  return out;
}

async function statusPreview(pg, model, asOf) {
  const person = (await pg.query('select id from fs.people where email = $1', [model.person.email])).rows[0].id;
  await pg.query(`insert into fs.roles (person_id, role) values ($1, 'scheduler') on conflict do nothing`, [person]);
  const token = (await pg.query('select fs.new_session($1) as t', [person])).rows[0].t;
  const st = (await pg.query('select fs_api.board_status($1, $2::timestamp) as s', [token, asOf])).rows[0].s;
  const needs = (await pg.query(`select fs_api.needs_list($1, 'open', $2::timestamp) as s`, [token, asOf])).rows[0].s;
  const lines = st.lines.map((l) => `  ${l.level === 'info' ? '     ' : l.level.padEnd(5)} ${l.text}`);
  return { lines, needs: needs.counts };
}

// Each division's recommended fields, as the board counts them (fields in use; games are games and practice).
async function recommended(pg) {
  return (await pg.query(`select fs.division_name(d.id) as name, count(*) filter (where c.fit in ('g','both'))::int as games,
      count(*) filter (where c.fit = 'p')::int as prac
    from fs.divisions d join fs.fit_cells(fs.current_season()) c on c.division_id = d.id
    join fs.fields f on f.id = c.field_id join fs.sites s on s.id = f.site_id
    where f.active and s.active group by d.id, d.sport, d.sort, d.name order by fs.division_order(d.sport, d.sort, d.name)`)).rows;
}

async function main() {
  if (has('help')) { say(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n')); return; }
  const src = loadSources(paths);
  const model = buildModel(src);
  const out = opt('out', null);

  if (target === 'pglite') {
    const apiRole = process.env.FS_API_ROLE || 'fs_api_caller';
    const pg = await memoryDb({ layout: opt('layout', 'hosted'), apiRole });
    const driver = pgliteDriver(pg);
    const files = listFiles().length;
    await up(driver, { apiRole });
    const rep = await planImport(driver, model);
    const meta = { made: made(), sources: sourceLines(src), target: `a fresh in-memory database built from fs/db (${files} files); nothing leaves this machine` };
    const extra = [];
    if (write || has('preview')) {
      const asOf = opt('as-of', '2026-12-13 10:00');
      const wrote = await applyImport(driver, model);
      const again = await planImport(driver, model);
      const sig1 = countSignature(rep), sigW = countSignature(wrote);
      extra.push('IN MEMORY CHECK (this run only; the in-memory database is thrown away)');
      extra.push(`  Applied in one transaction: ${wrote.changes} rows added or filled; the same list as above: ${sig1 === sigW ? 'yes' : 'NO'}.`);
      extra.push(`  A second run on top adds ${Object.values(again.counts()).reduce((a, x) => a + x.add, 0)} rows and fills ${Object.values(again.counts()).reduce((a, x) => a + x.fill, 0)} columns.`);
      const n = (await pg.query(`select (select count(*) from fs.held) as held, (select count(*) from fs.owners) as owners,
        (select count(*) from fs.sites) as sites, (select count(*) from fs.sites where active) as sites_active,
        (select count(*) from fs.fields) as fields, (select count(*) from fs.fields where active) as fields_active,
        (select count(*) from fs.permits) as permits, (select count(*) from fs.needs where status = 'open') as needs`)).rows[0];
      extra.push(`  In the database: ${n.owners} owners, ${n.sites} sites (${n.sites_active} active), ${n.fields} fields (${n.fields_active} active), ${n.permits} requests, ${n.needs} open needs, ${n.held} held time rows.`);
      const pv = await statusPreview(pg, model, asOf);
      extra.push('', `STATUS BOARD PREVIEW (as the Scheduler would read it on ${asOf.replace(/ .*/, '')}, from this import alone, in memory)`, ...pv.lines);
      extra.push(`  Needs list: ${pv.needs.open} open, ${pv.needs.overdue} overdue.`);
      const recs = await recommended(pg);
      if (recs.length) {
        extra.push('', 'DIVISIONS ON FIELDS (recommended from the sizes when the board reads them; nothing stored; fields in use)');
        for (const r of recs) extra.push(`  ${r.name.padEnd(28)} games ${String(r.games).padStart(2)}, practice only ${String(r.prac).padStart(2)}, practice in all ${String(r.games + r.prac).padStart(2)}`);
        const w = (await pg.query(`select count(*) filter (where fs.fit_why(f) = 'sizes')::int as sizes, count(*) filter (where fs.fit_why(f) = 'pegs')::int as pegs,
          count(*) filter (where fs.fit_why(f) = 'nail')::int as nail from fs.fields f join fs.sites s on s.id = f.site_id where f.active and s.active`)).rows[0];
        extra.push(`  Sizes needed first: ${w.sizes} fields. No base pegs, set by hand: ${w.pegs}. Nail down rubber with no distance, games set by hand: ${w.nail}.`);
      }
    }
    const text = formatList(model, rep, { ...meta, extra });
    say(text);
    if (out) { writeFileSync(out, text); say(`Saved the list to ${out}`); }
    await pg.close();
    return;
  }

  if (target === 'live') {
    const ok = okDate(opt('ok'));
    if (!ok) { say('refused: --target live needs the owner\'s dated OK, for example --ok "Daniel 2026-12-11" (today or the 7 days before)'); process.exit(3); }
    const url = process.env.FS_DB_URL;
    if (!url) { say('refused: set FS_DB_URL first (fs/db/README.md, Settings); it is never printed'); process.exit(3); }
    const sql = await liveConnect(url);
    try {
      const driver = postgresDriver(sql);
      const rep = await planImport(driver, model);
      const text = formatList(model, rep, { made: made(), sources: sourceLines(src), target: `the live database, under the OK dated ${ok}` });
      say(text);
      if (out) writeFileSync(out, text);
      if (!write) return;
      const approved = opt('approved');
      if (!approved || !existsSync(approved)) { say('refused: --write on live needs --approved <the dry-run list the owner read>'); process.exit(3); }
      const check = approvedMatches(readFileSync(approved, 'utf8'), rep);
      if (!check.ok) {
        say('refused: the counts or the rows differ from the approved list. Nothing written.');
        say(`approved: ${check.approved || '(no signature)'}`);
        say(`now:      ${check.now}`);
        process.exit(4);
      }
      const wrote = await applyImport(driver, model);
      say(`Written in one transaction: ${wrote.changes} rows added or filled.`);
    } finally {
      await sql.end();
    }
    return;
  }
  say(`unknown target ${target}`);
  process.exit(2);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
