// The board page end to end, in headless Chromium: the local preview (in-memory database loaded by the fields
// import from the ops files, the fs-api router, the fake mailbox) and fields/league/. Signs in by emailed code and
// walks Overview, Fields, a Field, a Site, Owners and an owner's page (Paperwork closed, then open), To do, Season
// setup and More. Up front there is no paperwork status (no insurance chip, no "Needs you", no "not agreed", no
// warning chip, no diamond block); it waits on Season setup and in each owner's folded Paperwork, dated and with its
// source. Then it edits a field and its gear, fills a site from To do, adds an owner contact, opens a request from the
// Paperwork fold, shows a closure and an open problem on Overview, checks a viewer sees "Not on file" and no Edit,
// and the crew edits fields but not owners. Each site shows its aerial picture (a tiny thumb on Overview and Fields,
// the plate for a site with no checked picture; under the address and Directions on the field page, which stay on the
// first screen; on top of the site page, full size on a tap, its credit line under it; the phone's Back closes it),
// its address as text with Directions ("Not checked" beside it for people who may edit while nobody has checked it),
// and the gate and restrooms only when known (or Add). To do never asks for the gate or the restrooms; it lists each
// address to check, as many as Season setup's "Missing facts" counts.
// The fields card (approved Dec 11): six closed rows, Divisions first, one open at a time with its heading in view;
// tiles open lists (chips, Share, Add a field, Not this, Add on every Not known row); each division's page; the grid;
// a field's Change links, its Divisions card and Change sheet; nail down and no pegs fields set by hand. A board
// viewer adds a rubber from a list (with Undo), takes a field off a division and puts it back, sets a division on a
// field and goes back to recommended, fills a base size from Sizes needed, and every change is saved with who and when.
// Review pass: the phone's Back closes a sheet and stays on the page; a step back lands where the page was left; the
// Divisions card's words for nail down and no pegs in the pictures (37b, 39, 39b, 40, 40b); No base pegs as its own
// list with Set divisions, Clear and Clear all there, never "recommended"; change words with "now", "was", "taken off",
// "set to" and "cleared", "Not here" in the add list; Close, Done and Undo 44px squares; at 1300 the Divisions card
// under the facts and the grid's card as wide as its table.
// At 360 and 390 wide (phones), light and dark, with no sideways scroll; the new screens at 1300 wide too.
// Pictures go to the ops folder (FS_SHOTS), never the repo. Runs only where the ops files and the browser are (this
// Mac); elsewhere it is pending.
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { reporter } from './lib.mjs';
import { SOURCES, startPreview } from '../lib/preview.mjs';

const rep = reporter('pages');
const ok = rep.ok;
// The browser: FS_PLAYWRIGHT when set, else the first playwright-core in the npx cache whose browser is installed (a
// newer npx copy can want a browser that is not downloaded yet; the deploy script runs this walk with no setting).
const req = createRequire(import.meta.url);
const NPX = join(homedir(), '.npm/_npx');
const hasBrowser = (dir) => { try { return existsSync(req(dir).chromium.executablePath()); } catch { return false; } };
const PW = process.env.FS_PLAYWRIGHT || (existsSync(NPX) ? readdirSync(NPX).map((d) => join(NPX, d, 'node_modules/playwright-core'))
  .filter((d) => existsSync(d)).find(hasBrowser) : null) || '';
const SHOTS = process.env.FS_SHOTS || join(homedir(), 'Workspace/ops/bls-field-command/board-pass-2026-12-11/shots');
const missing = Object.values(SOURCES).filter((p) => !existsSync(p));
if (!PW || !existsSync(PW) || missing.length) {
  rep.pending('the board page in a browser', !PW || !existsSync(PW) ? 'no headless browser here' : 'the ops files are not on this machine');
  rep.done();
  process.exit(0);
}
const { chromium } = req(PW);
mkdirSync(SHOTS, { recursive: true });

const pv = await startPreview({ port: 0, quiet: true });
const q = async (s, p = []) => (await pv.pg.query(s, p)).rows;
const browser = await chromium.launch({ headless: true });
const consoleErrors = [];
const DASH = /[–—]/;
const BLS_ALONE = /\bBLS\b(?! Little League)/;
const OLD = /Field Command|CoachPilot|Field Master|CueOps/i;
// paperwork status that goes stale when nobody updates it: never on the front
const STALE = /Covered to|Not covered|Covered from|Needs you|Insurance not confirmed|not agreed|Missing:|Act now|Contact needed|open needs?\b|Owner to confirm|additional insured/i;

async function page(width, scheme) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: scheme, reducedMotion: 'reduce', deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${width} ${scheme}: ${m.text()}`); });
  p.on('pageerror', (e) => consoleErrors.push(`${width} ${scheme}: ${e.message}`));
  return { ctx, p };
}
const shot = (p, tag, name, full = false) => p.screenshot({ path: join(SHOTS, `${tag}-${name}.png`), fullPage: full });
const go = async (p, hash, sel) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); await p.waitForTimeout(250); };
const codeFor = async (email) => (await (await fetch(pv.url.replace('/fields/league/', `/__fake-mail/last?to=${encodeURIComponent(email)}`))).json()).code;
async function signIn(p, email, tag) {
  await p.goto(pv.url);
  await p.waitForSelector('#email');
  if (tag) await shot(p, tag, '01-sign-in');
  await p.fill('#email', email);
  await p.click('#send');
  await p.waitForSelector('#code');
  if (tag) await shot(p, tag, '02-enter-code');
  await p.fill('#code', await codeFor(email));
  await p.click('#go');
  await p.waitForSelector('nav.tabs', { timeout: 15000 });
}
const textOk = (t) => !DASH.test(t) && !BLS_ALONE.test(t) && !OLD.test(t);
const CREDIT = /Aerial image: USDA National Agriculture Imagery Program \(NAIP\), (August )?2023\. Public domain\./;
const dirUrl = (a) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a)}`;
const loaded = (p, sel) => p.waitForFunction((s) => { const i = document.querySelector(s); return !!i && i.complete && i.naturalWidth > 0; }, sel, { timeout: 15000 });
const front = (p) => p.evaluate(() => { const m = document.querySelector('main').cloneNode(true); m.querySelectorAll('details.fold').forEach((d) => d.remove()); return m.innerText; });
const noSideways = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// a sheet closed: gone from the page, and its history step taken back (so the next move starts from the page itself)
const sheetGone = (p) => p.waitForFunction(() => !document.querySelector('.scrim') && !history.state?.sheet, null, { timeout: 5000 });
// a tap target's size in CSS px
const box = (p, sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
const big = (b) => b.w >= 44 && b.h >= 44;
// the Divisions card in view (its heading just under the top bar), for the pictures of its words
const toDivisions = async (p) => { await p.evaluate(() => document.querySelector('#divisions').scrollIntoView({ block: 'start' })); await p.waitForTimeout(150); };
// the sites with a picture, as the page lists them (fields/league/js/aerial.js)
const AERIAL = readFileSync(new URL('../../fields/league/js/aerial.js', import.meta.url), 'utf8');
const PICTURED = new Set([...AERIAL.slice(AERIAL.indexOf('const TAKEN'), AERIAL.indexOf('};', AERIAL.indexOf('const TAKEN')))
  .matchAll(/'([a-z0-9-]+)': '/g)].map((m) => m[1]));
// the listeners the full size picture adds: Escape on the document, Back on the window
async function viewerListeners(p) {
  const c = await p.context().newCDPSession(p);
  const count = async (expr, type) => {
    const { result } = await c.send('Runtime.evaluate', { expression: expr });
    return (await c.send('DOMDebugger.getEventListeners', { objectId: result.objectId })).listeners.filter((l) => l.type === type).length;
  };
  const n = `${await count('document', 'keydown')}/${await count('window', 'popstate')}`;
  await c.detach();
  return n;
}
const focusOnPicture = (p) => p.evaluate(() => document.activeElement?.matches('.sitecard .aerial-pic') === true);

// the field, site and owner the walk opens: the first active field on the list, its site, and the city (it has
// contacts, a booking system, rules, requests and additional insureds)
const [{ fid, sid, skey, saddr }] = await q(`select f.id as fid, f.site_id as sid, s.key as skey, s.address as saddr from fs.fields f join fs.sites s on s.id = f.site_id
  where f.active and s.active order by s.sort, s.name, f.sort, f.name limit 1`);
const KEY_OF = Object.fromEntries((await q(`select id, key from fs.sites`)).map((r) => [r.id, r.key]));
// a site in use with an address nobody has checked (the walk shows "Not checked" and To do's "Address to check")
const [{ uid }] = await q(`select s.id as uid from fs.sites s where s.active and s.address is not null and not s.address_confirmed
  and exists (select 1 from fs.fields f where f.site_id = s.id and f.active) order by s.sort, s.name limit 1`);
// a site in use with no checked picture: the plate in lists, no picture on its page
const [{ nopic }] = (await q(`select s.id as nopic, s.key from fs.sites s where s.active and exists (select 1 from fs.fields f where f.site_id = s.id and f.active)
  order by s.sort, s.name`)).filter((r) => !PICTURED.has(r.key));
// a field with a fact nobody has filled in (lights not known), for the viewer's "Not on file"
const [{ vfid }] = await q(`select f.id as vfid from fs.fields f join fs.sites s on s.id = f.site_id
  where f.active and s.active and not f.has_lights and not f.lights_confirmed order by s.sort, s.name, f.sort, f.name limit 1`);
// divisions and fields the new screens open, by their keys in the import
const DIV = Object.fromEntries((await q(`select id, sport, name from fs.divisions`)).map((r) => [{ softball: 's', baseball: 'b', challenger: 'c' }[r.sport]
  + r.name.toLowerCase().replace(/[^a-z0-9]/g, '').replace('majors', 'maj').replace('juniors', 'jr'), r.id]));
const FK = Object.fromEntries((await q(`select key, id from fs.fields`)).map((r) => [r.key, r.id]));
Object.assign(FK, { ay1: FK['allen-yorke-1'], ay4: FK['allen-yorke-4'], bleNorth: FK['bonney-lake-elementary-north'], lakeJane: FK['lake-jane-park-lake-jane-estates-hoa'],
  gratzer1: FK['gratzer-park-1'], mv60: FK['mountain-view-middle-school-60-north'], bleSouth: FK['bonney-lake-elementary-south'], billHeath: FK['bill-heath-field'] });
const [{ oid, oname }] = await q(`select o.id as oid, o.name as oname from fs.owners o
  where exists (select 1 from fs.owner_contacts c where c.owner_id = o.id) and exists (select 1 from fs.permits p where p.owner_id = o.id)
    and exists (select 1 from fs.owner_rules r where r.owner_id = o.id)
  order by (select count(*) from fs.permits p where p.owner_id = o.id) limit 1`);

for (const [width, scheme] of [[360, 'light'], [360, 'dark'], [390, 'light'], [390, 'dark']]) {
  const tag = `${width}-${scheme}`;
  const wide = width === 390;
  const { ctx, p } = await page(width, scheme);
  await signIn(p, 'scheduler@blslittleleague.org', tag);
  await p.waitForSelector('.hero');
  await p.waitForTimeout(300);
  await shot(p, tag, '03-overview');
  if (wide) await shot(p, tag, '03-overview-whole', true);
  const ovText = await p.innerText('main');
  ok(`${tag}: Overview: the season with its first and last day, fields and sites in use`,
    /Spring 2027/.test(ovText) && /Mon Feb 15 to Sat Jun 26/.test(ovText) && /36 fields in use at 21 sites/.test(ovText), ovText.slice(0, 200));
  ok(`${tag}: Overview: next season worked out from its dates (today is before its first day)`, /^Next season/i.test(await p.innerText('.hero .k')));
  ok(`${tag}: Overview: no diamond block, no hero drawing, no act-now or watch lines, no big count tiles`,
    (await p.locator('.diamonds, .legend, .tiles, .field-art, .hero svg, .line.amber[data-key], .line.red[data-key]').count()) === 0 && !/Act now|Watch/.test(ovText));
  ok(`${tag}: Overview: the fields card: six closed rows, Divisions first, then base paths, rubber, games or practice, lights, surface`,
    JSON.stringify(await p.$$eval('#thefields .acc-row', (rs) => rs.map((r) => r.id))) === JSON.stringify(['row-divisions', 'row-bases', 'row-rubber', 'row-use', 'row-lights', 'row-surface'])
    && (await p.locator('#thefields .acc-row.open').count()) === 0);
  ok(`${tag}: Overview: Divisions reads "Recommended from field sizes" and how many need sizes; nothing to propose or confirm`,
    (await p.innerText('#row-divisions .acc-h .m')).replace(/\s+/g, ' ').trim() === 'Recommended from field sizes · 6 need sizes'
    && !/propos|confirm|checked/i.test(ovText), await p.innerText('#row-divisions .acc-h .m'));
  ok(`${tag}: Overview: each fact row says in amber how many are not known`, /6 not known/.test(await p.innerText('#row-bases .m'))
    && /not known/.test(await p.innerText('#row-lights .m')) && (await p.locator('#row-bases .m .gap').count()) === 1);
  ok(`${tag}: Overview: the sites by name`, await p.$$eval('.srow[data-go^="#/site/"] .t', (ts) => ts.map((t) => t.textContent)
    .every((n, i, a) => !i || a[i - 1].localeCompare(n) <= 0)));
  ok(`${tag}: Overview: "Closed now" and "Open problems" only when there are any (none in the import)`, !/Closed now|Open problems/.test(ovText));
  ok(`${tag}: Overview: the fields card, the sites, To do and the quiet Season setup row`,
    /60, 70, 80, 90 ft/.test(ovText) && /Pitching rubber/.test(ovText) && /Lights/.test(ovText) && /practice only/.test(ovText)
    && (await p.locator('.srow[data-go^="#/site/"]').count()) === 21 && /To do/.test(ovText) && /\d+ facts? to fill in/.test(ovText)
    && (await p.locator('#setup').count()) === 1);
  const ovRows = await p.$$eval('.srow[data-go^="#/site/"]', (rs) => rs.map((r) => ({ id: r.dataset.go.split('/').pop(),
    src: r.querySelector('img.thumb')?.getAttribute('src') || '', plate: !!r.querySelector('.thumb.plate') })));
  ok(`${tag}: Overview: each site row shows its aerial thumb (160 wide file), or the plate for the one site with no checked picture`,
    ovRows.length === 21 && ovRows.filter((r) => r.plate).length === 1 && ovRows.every((r) => (PICTURED.has(KEY_OF[r.id])
      ? r.src === `/fields/league/sites/${KEY_OF[r.id]}-thumb.jpg` && !r.plate : !r.src && r.plate)), JSON.stringify(ovRows.filter((r) => r.plate)));
  ok(`${tag}: Overview: no paperwork status up front`, !STALE.test(ovText), (ovText.match(STALE) || [])[0]);
  ok(`${tag}: Overview words: no dashes, no "BLS" alone, no old tool name`, textOk(ovText));
  ok(`${tag}: Overview fits the phone (no sideways scroll)`, await noSideways(p));

  // ---------- the fields card opens: Divisions, then one fact at a time ----------
  await p.click('[data-toggle="divisions"]');
  await p.waitForSelector('#row-divisions.open .dtile');
  await p.waitForTimeout(250);
  await shot(p, tag, '30-divisions-open');
  if (wide) await shot(p, tag, '30-divisions-open-whole', true);
  const dvText = await p.innerText('#row-divisions');
  ok(`${tag}: Divisions opens into a tile per division by sport, with sizes and games and practice counts`,
    (await p.locator('.dtile').count()) === 13 && /BASEBALL/i.test(dvText) && /Games 1, practice 26/.test((await p.innerText(`.dtile[data-go="#/division/${DIV.smaj}"]`)).replace(/\s+/g, ' '))
    && (await p.locator(`.dtile[data-go="#/division/${DIV.sjr}"] .gap`).count()) === 1, (await p.innerText(`.dtile[data-go="#/division/${DIV.smaj}"]`)));
  ok(`${tag}: Divisions: the grid, "Sizes needed, 6 fields to fill in", and the 3 fields with no base pegs as their own group, set by hand`,
    (await p.locator('.linkrow[data-go="#/grid"]').count()) === 1 && (await p.innerText('.unkrow[data-go="#/list/divisions/sizes"] .m')) === '6 fields to fill in'
    && /3 fields with no base pegs\s*Set by hand/.test(await p.innerText('.linkrow.pegs')) && (await p.evaluate(() => location.hash)) === '#/overview?open=divisions');
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.click('[data-toggle="bases"]');
  await p.waitForSelector('#row-bases.open .stat');
  await p.waitForTimeout(250);
  await shot(p, tag, '31-base-paths-open');
  ok(`${tag}: one row open at a time: base paths opens, Divisions closes; its heading in view under the top bar`,
    (await p.locator('#thefields .acc-row.open').count()) === 1 && (await p.locator('#row-bases.open').count()) === 1
    && await p.evaluate(() => { const h = document.querySelector('#row-bases .acc-h').getBoundingClientRect(); return h.top >= document.querySelector('header.top').getBoundingClientRect().bottom - 1 && h.bottom < innerHeight; }));
  ok(`${tag}: base paths: a tile per distance and one for no base pegs, with counts, "fit more than one size", then "Not known, 6 fields to fill in"`,
    (await p.locator('#row-bases .stat').count()) === 5 && /No base pegs\s*3 fields/.test(await p.innerText('#row-bases')) && /fields? fits? more than one size/.test(await p.innerText('#row-bases'))
    && (await p.innerText('#row-bases .unkrow .m')) === '6 fields to fill in' && (await p.evaluate(() => location.hash)) === '#/overview?open=bases');
  ok(`${tag}: the open card fits the phone`, await noSideways(p));

  // ---------- a list: chips, Share, Add a field, Not this ----------
  await go(p, '#/list/rubber/40', '.lhead');
  await shot(p, tag, '32-list-rubber-40');
  ok(`${tag}: a list: its title and count, Share, Add a field above it, Not this on every row, every distance a chip (43 ft at 0)`,
    (await p.innerText('.lhead h1')) === '40 ft rubber' && (await p.innerText('.lhead .sub')) === '1 field at 1 site' && (await p.locator('.share').count()) === 1
    && (await p.locator('.addbar .addf').count()) === 1 && (await p.locator('.lrow .notthis').count()) === 1
    && (await p.locator('.chip.zero[data-swap="#/list/rubber/43"]').count()) === 1);
  ok(`${tag}: the list fits the phone (chips scroll inside their row)`, await noSideways(p));
  await go(p, '#/list/lights/unknown', '.lhead');
  await shot(p, tag, '33-list-lights-not-known');
  ok(`${tag}: a Not known list: Add on every row, no Add a field`, (await p.locator('.lrow .addlink').count()) === (await p.locator('.lrow').count())
    && (await p.locator('.lrow').count()) > 20 && (await p.locator('.addf').count()) === 0);
  await go(p, '#/list/divisions/sizes', '.lhead');
  await shot(p, tag, '34-list-sizes-needed');
  ok(`${tag}: Sizes needed: 6 fields, each with Add, and no chip row (No base pegs is a list of its own)`, (await p.locator('.lrow .addlink[data-fact="base"]').count()) === 6
    && (await p.locator('main .chips').count()) === 0 && (await p.innerText('.lhead h1')) === 'Sizes needed');
  await go(p, '#/list/divisions/pegs', '.lhead');
  await shot(p, tag, '34b-list-no-pegs');
  ok(`${tag}: No base pegs: its own list of 3, no chip row, each row with Set divisions`, (await p.innerText('.lhead h1')) === 'No base pegs'
    && (await p.locator('.lrow').count()) === 3 && (await p.locator('.lrow [data-act="set-divs"]').count()) === 3 && (await p.locator('main .chips').count()) === 0
    && (await p.innerText('.lrow [data-act="set-divs"] >> nth=0')).trim() === 'Set divisions' && await noSideways(p));

  // ---------- a division's page ----------
  await go(p, `#/division/${DIV.smaj}`, '.divlists');
  await shot(p, tag, '35-division-softball-majors');
  if (wide) await shot(p, tag, '35-division-softball-majors-whole', true);
  ok(`${tag}: a division's page: sport, name, sizes, plays on and games on (the two lists added up), Games here then Practice only here`,
    (await p.innerText('.hero .k')).toLowerCase() === 'softball' && (await p.innerText('.hero .fitby')) === 'Plays on 26 fields, games on 1'
    && JSON.stringify(await p.$$eval('.divlists h2.sec', (h) => h.map((x) => x.firstChild.textContent))) === '["Games here","Practice only here"]'
    && (await p.locator('.addf').count()) === 2 && (await p.locator('.lrow .notthis').count()) === 26);
  ok(`${tag}: a nail down field reads "nail down rubber", never "rubber not known"`, /nail down rubber/.test(await p.innerText(`.lrow:has([data-go="#/field/${FK.bleNorth}"]) .facts`)));
  ok(`${tag}: the division's page fits the phone`, await noSideways(p));
  await go(p, `#/division/${DIV.sjr}`, '.divlists');
  ok(`${tag}: softball Juniors (no games field yet) links to the 43 ft rubber list`, (await p.locator('.linkrow[data-go="#/list/rubber/43"]').count()) === 1);
  await go(p, '#/grid?sport=softball', '.gridwrap');
  await shot(p, tag, '36-grid-softball');
  ok(`${tag}: the grid: every field by every softball division, read only; the no pegs fields set by hand`, (await p.locator('table.dg tbody th.fc').count()) === 36
    && (await p.locator('table.dg .gc.hand').count()) === 3 * 5 && (await p.locator('table.dg .gc.need').count()) === 6 * 5 && await noSideways(p));

  // ---------- a field's page: Change links, Divisions ----------
  await go(p, `#/field/${FK.ay1}`, '#divcard');
  await shot(p, tag, '37-field-divisions');
  if (wide) await shot(p, tag, '37-field-divisions-whole', true);
  await toDivisions(p);
  await shot(p, tag, '37b-field-divisions-card');
  await p.evaluate(() => window.scrollTo(0, 0));
  ok(`${tag}: field page: Challenger's chip stands on a row of its own, set apart, never under Softball`,
    (await p.locator('#divcard .dline .sp.solo').count()) >= 1 && (await p.locator('#divcard .dline .sp.solo em').count()) === 0
    && /^Challenger$/.test((await p.innerText('#divcard .dline .sp.solo >> nth=0')).trim()));
  ok(`${tag}: field page: each known fact has Change, its Divisions card with Games and Practice only chips and Change`,
    (await p.locator('#facts .editlink').count()) === 6 && /Recommended from field sizes/.test(await p.innerText('#divcard'))
    && (await p.locator('#divcard .dline .pill').count()) === 11 && (await p.locator('#divcard [data-act="field-divs"]').count()) === 1);
  ok(`${tag}: field page: Getting in still opens with the address and Directions, its picture under them`,
    await p.$eval('.getin > :first-child', (e) => e.matches('dl.kv')) && (await p.locator('.getin figure.aerial').count()) === 1);
  await p.click('[data-act="field-divs"]');
  await p.waitForSelector('.sheet .drow');
  await p.waitForTimeout(200);
  await shot(p, tag, '38-field-change-sheet');
  ok(`${tag}: the Change sheet: every division with No, Practice, Games, Both, the recommended one labelled`, (await p.locator('.sheet .drow').count()) === 13
    && (await p.locator('.sheet .recrow').count()) === 13 && (await p.getAttribute(`.sheet [data-d="${DIV.smaj}"][data-set="p"]`, 'aria-label')) === 'Practice, recommended');
  const doneBox = await box(p, '.sheet .shead .linkbtn');
  ok(`${tag}: the Change sheet: its top Done is a 44px square to tap; nothing to put back yet, so no whole field button`,
    big(doneBox) && (await p.locator('.sheet [data-act="unset-field"]').count()) === 0, JSON.stringify(doneBox));
  // the phone's Back closes the sheet and stays on the field page
  const fieldHash = await p.evaluate(() => location.hash);
  await p.evaluate(() => history.back());
  await sheetGone(p);
  await p.waitForTimeout(200);
  ok(`${tag}: the phone's Back closes the Change sheet and stays on the field page`, (await p.evaluate(() => location.hash)) === fieldHash
    && (await p.locator('.sheet').count()) === 0 && await p.isVisible('#divcard'));
  await go(p, `#/field/${FK.bleNorth}`, '#divcard');
  await toDivisions(p);
  await shot(p, tag, '39-field-nail-down');
  ok(`${tag}: a nail down field with no distance says games there are set by hand; pitched divisions are practice only`,
    /Nail down rubber: games set by hand/.test(await p.innerText('#divcard')) && /Practice only\s*Baseball\s*AA/.test(await p.innerText('#divcard .dline'))
    && await p.evaluate(() => { const r = document.querySelector('#divcard .handnote').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await p.click('[data-act="field-divs"]');
  await p.waitForSelector('.sheet .drow');
  await p.waitForTimeout(200);
  await shot(p, tag, '39b-field-nail-down-change');
  ok(`${tag}: its Change sheet says the same, in the same words`, /Nail down rubber: games set by hand/.test(await p.innerText('.sheet .handnote')));
  await p.click('.sheet .sfoot [data-close]');
  await sheetGone(p);
  await go(p, `#/field/${FK.bleSouth}`, '#divcard');
  ok(`${tag}: a practice only nail down field has no games to set by hand, so it says nothing about them`,
    !/games set by hand/.test(await p.innerText('#divcard')) && /Recommended from field sizes/.test(await p.innerText('#divcard')));
  await go(p, `#/field/${FK.lakeJane}`, '#divcard');
  await toDivisions(p);
  await shot(p, tag, '40-field-no-pegs');
  ok(`${tag}: a field with no base pegs: divisions set by hand, no ask for a base size`, /No base pegs: divisions set by hand/.test(await p.innerText('#divcard'))
    && (await p.locator('#divcard .warn').count()) === 0
    && await p.evaluate(() => { const r = document.querySelector('#divcard .recnote').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await p.click('[data-act="field-divs"]');
  await p.waitForSelector('.sheet .drow');
  await p.waitForTimeout(200);
  await shot(p, tag, '40b-field-no-pegs-change');
  ok(`${tag}: its Change sheet: set by hand, nothing labelled recommended`, /No base pegs: divisions set by hand/.test(await p.innerText('.sheet .handnote'))
    && (await p.locator('.sheet .recrow').count()) === 0);
  await p.click('.sheet .sfoot [data-close]');
  await sheetGone(p);
  await go(p, `#/field/${FK.gratzer1}`, '#divcard');
  ok(`${tag}: a field with no base size asks for it, with Add`, /Add the base path size to see divisions/.test(await p.innerText('#divcard .warn'))
    && (await p.locator('#divcard .warn [data-fact="base"]').count()) === 1);
  const newText = [dvText, await p.innerText('main')].join('\n');
  ok(`${tag}: the new screens' words: no dashes, no "BLS" alone, no old tool name, no emoji`, textOk(newText) && !/\p{Extended_Pictographic}/u.test(newText));

  await go(p, '#/fields', '.site');
  await shot(p, tag, '04-fields');
  const flText = await p.innerText('main');
  ok(`${tag}: Fields: field rows with one facts line, no warning chip, no Missing chip, no needs pill`,
    (await p.locator('main .pill').count()) === 0 && !STALE.test(flText) && (await p.locator('.frow .facts').count()) === 36, String(await p.locator('.frow').count()));
  await loaded(p, '.site > .head img.thumb');
  ok(`${tag}: Fields: each site head shows its aerial thumb, loaded (160 wide), or the plate, the same size, where there is no picture`,
    await p.$$eval('.site > .head', (hs) => hs.length === 21 && hs.filter((h) => !!h.querySelector('img.thumb')).length === 20
      && hs.every((h) => !!h.querySelector('img.thumb') !== !!h.querySelector('.thumb.plate')))
    && await p.$eval('.site > .head img.thumb', (i) => i.naturalWidth === 160)
    && await p.$eval('.site > .head .thumb.plate', (t) => Math.round(t.getBoundingClientRect().width) === 52));
  ok(`${tag}: Fields: every filter chip shows on the phone (they wrap, nothing hidden sideways)`,
    await p.$$eval('.chip', (cs) => cs.length >= 6 && cs.every((c) => c.getBoundingClientRect().right <= window.innerWidth)));
  await go(p, '#/fields?f=lights', '.site');
  ok(`${tag}: Fields: the Lights filter finds the fields with lights`, (await p.getAttribute('.chip.on', 'data-chip')) === 'lights' && (await p.locator('.frow').count()) === 3);
  await go(p, '#/fields?f=off', '.site');
  ok(`${tag}: Fields: Not in use lists the fields out of use`, (await p.locator('.frow').count()) === 2);
  ok(`${tag}: Fields fits the phone`, await noSideways(p));

  await go(p, `#/field/${fid}`, '#facts');
  await shot(p, tag, '05-field');
  if (wide) await shot(p, tag, '05-field-whole', true);
  const fText = await front(p);
  ok(`${tag}: Field page: facts, getting in and gear; Edit field and Edit gear for the Scheduler`,
    /Base paths/.test(fText) && /Pitching rubber/.test(fText) && /Getting in/.test(fText) && /Gate and lot/.test(fText) && /Gear/.test(fText)
    && await p.isVisible('#edit') && await p.isVisible('#gear'));
  ok(`${tag}: Field page: Getting in opens with the address and Directions, on the first screen above the tab bar`,
    await p.$eval('.getin > :first-child', (e) => e.matches('dl.kv')) && await p.evaluate(() => window.scrollY === 0
      && document.querySelector('.getin a.dirs').getBoundingClientRect().bottom <= document.querySelector('nav.tabs').getBoundingClientRect().top));
  await loaded(p, '.getin .aerial img');
  ok(`${tag}: Field page: its site's small aerial picture under the address list, with the credit line under it`,
    (await p.getAttribute('.getin .aerial img', 'src')) === `/fields/league/sites/${skey}-small.jpg`
    && await p.$eval('.getin > :last-child', (e) => e.matches('figure.aerial')) && CREDIT.test(await p.innerText('.getin .aerial figcaption')));
  ok(`${tag}: Field page: the address as plain text, Directions under it built from the address`, !!saddr
    && (await p.innerText('.getin .addr')) === saddr && (await p.getAttribute('.getin a.dirs', 'href')) === dirUrl(saddr)
    && (await p.getAttribute('.getin a.dirs', 'target')) === '_blank' && (await p.innerText('.getin a.dirs')).trim() === 'Directions');
  ok(`${tag}: Field page: no requests, no open needs, no warning lines`, !/Requests|Open needs|Need \d/.test(fText) && !STALE.test(fText)
    && (await p.locator('main .warn, main .pill').count()) === (await p.locator('#divcard .warn, #divcard .pill').count()), (fText.match(STALE) || [])[0]);
  ok(`${tag}: Field page: a blank fact says Add (Scheduler), quiet and about 44px tall to tap`, (await p.locator('main .addlink').count()) > 0
    && await p.$$eval('main .addlink', (bs) => bs.every((b) => b.getBoundingClientRect().height >= 40)));
  const notes = (await q(`select notes from fs.fields where id = $1`, [fid]))[0].notes;
  ok(`${tag}: Field page: the notes wait folded shut at the bottom, with their date; nothing of them up front`,
    !!notes && !(await p.$eval('#notes', (d) => d.open)) && !fText.includes(notes.split('\n')[0])
    && /Date not on file|Changed [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(await p.innerText('#notes > summary')));
  ok(`${tag}: Field page fits the phone`, await noSideways(p));

  await go(p, `#/site/${sid}`, '.kv');
  await shot(p, tag, '06-site');
  if (wide) await shot(p, tag, '06-site-whole', true);
  const sText = await p.innerText('main');
  ok(`${tag}: Site page: getting in, its fields, the owner's contacts; no address chip, no warning chip`,
    /Getting in/.test(sText) && /Storage/.test(sText) && (await p.locator('main .frow').count()) > 0 && /Contacts/.test(sText)
    && !/No address yet|Address not confirmed/.test(sText) && (await p.locator('main .pill, main .warn').count()) === 0 && !STALE.test(sText));
  await loaded(p, '.sitecard .aerial img');
  ok(`${tag}: Site page: its aerial picture on top, loaded, the credit line in small text under it`,
    await p.$eval('.sitecard > :first-child', (e) => e.matches('figure.aerial')) && (await p.getAttribute('.sitecard .aerial img', 'src')) === `/fields/league/sites/${skey}-small.jpg`
    && await p.$eval('.sitecard .aerial img', (i) => i.naturalWidth === 480) && CREDIT.test(await p.innerText('.sitecard figcaption'))
    && await p.$eval('.sitecard figcaption', (c) => parseFloat(getComputedStyle(c).fontSize) <= 12));
  ok(`${tag}: Site page: the address as plain text with Directions; parking; no gate or restrooms asked for in words`,
    (await p.innerText('main .addr')) === saddr && (await p.getAttribute('main a.dirs', 'href')) === dirUrl(saddr) && /Parking/.test(sText));
  const baseListeners = await viewerListeners(p);
  await p.click('.sitecard .aerial-pic');
  await loaded(p, '.viewer .vpan img');
  if (wide) await shot(p, tag, '06b-site-picture-full');
  ok(`${tag}: Site page: a tap opens the picture full size (1200 wide), with its credit line`, (await p.getAttribute('.viewer .vpan img', 'src')) === `/fields/league/sites/${skey}.jpg`
    && await p.$eval('.viewer .vpan img', (i) => i.naturalWidth === 1200) && CREDIT.test(await p.innerText('.viewer .vcredit')));
  await p.click('.viewer .vpan img');
  await p.waitForTimeout(200);
  ok(`${tag}: Full size: a tap zooms in where tapped (scrolls to look around), a second tap fits it again`,
    await p.$eval('.viewer .vpan', (v) => v.classList.contains('zoom') && v.scrollWidth > v.clientWidth && v.scrollLeft > 0)
    && await (async () => { await p.click('.viewer .vpan img'); return !(await p.$eval('.viewer .vpan', (v) => v.classList.contains('zoom'))); })());
  await p.click('#vclose');
  await p.waitForSelector('.viewer', { state: 'detached' });
  ok(`${tag}: Full size: Close returns to the site page, focus back on the picture, its listeners and history step gone`,
    await p.isVisible('.sitecard') && await focusOnPicture(p) && (await viewerListeners(p)) === baseListeners
    && (await p.evaluate(() => history.state?.aerial)) == null, `${baseListeners} ${await viewerListeners(p)}`);
  await p.click('.sitecard .aerial-pic');
  await p.waitForSelector('.viewer');
  await p.keyboard.press('Escape');
  await p.waitForSelector('.viewer', { state: 'detached' });
  ok(`${tag}: Full size: Escape closes it too`, await focusOnPicture(p) && (await viewerListeners(p)) === baseListeners);
  const hashBefore = await p.evaluate(() => location.hash);
  await p.click('.sitecard .aerial-pic');
  await p.waitForSelector('.viewer');
  await p.evaluate(() => history.back());
  await p.waitForSelector('.viewer', { state: 'detached' });
  await p.waitForTimeout(250);
  ok(`${tag}: Full size: the phone's Back closes the picture and stays on the site page`, (await p.evaluate(() => location.hash)) === hashBefore
    && await p.isVisible('.sitecard') && await focusOnPicture(p) && (await viewerListeners(p)) === baseListeners);
  ok(`${tag}: Site page: getting in, then the contacts, then the fields`, await p.$$eval('main h2.sec', (hs) => {
    const t = hs.map((h) => h.firstChild.textContent);
    return t.indexOf('Getting in') < t.indexOf('Contacts') && t.indexOf('Contacts') < t.indexOf('Fields');
  }));
  ok(`${tag}: Site page fits the phone`, await noSideways(p));

  await p.click('.sitecard .aerial-pic');
  await p.waitForSelector('.viewer');
  await go(p, '#/owners', '.srow.owner');
  ok(`${tag}: Full size: a new page closes the picture and lets go of its listeners`, (await p.locator('.viewer').count()) === 0
    && (await viewerListeners(p)) === baseListeners);
  await shot(p, tag, '07-owners');
  const oText = await p.innerText('main');
  ok(`${tag}: Owners: one short row per owner (name, what it has, how it is booked), no policy cards, no chips`,
    (await p.locator('.srow.owner').count()) === 10 && /Allan Yorke Park, 5 fields/.test(oText) && /District system/.test(oText) && !/gofmx\.com/.test(oText)
    && !/League policy/.test(oText) && (await p.locator('main .pill').count()) === 0 && !STALE.test(oText) && textOk(oText), (oText.match(STALE) || [])[0]);
  ok(`${tag}: Owners fits the phone`, await noSideways(p));

  await go(p, `#/owner/${oid}`, '#paperwork');
  await shot(p, tag, '08-owner');
  if (wide) await shot(p, tag, '08-owner-whole', true);
  const ownFront = await front(p);
  const firstSec = await p.evaluate(() => document.querySelector('main h2.sec')?.textContent);
  ok(`${tag}: Owner page: contacts first, then how to book with its link, rules, sites and fields`,
    firstSec === 'Contacts' && (await p.locator('.contacts a[href^="mailto:"]').count()) > 0 && /How to book/.test(ownFront)
    && (await p.locator('.booklink a.out').count()) === 1 && /Rules/.test(ownFront) && /Sites and fields/.test(ownFront));
  ok(`${tag}: Owner page: links say where they go in words (no raw web address), one booking button, no Edit per contact`,
    await p.$$eval('main a.out', (as) => as.every((a) => !/\//.test(a.textContent) && a.textContent.length <= 32))
    && /^Book in /.test(await p.innerText('.booklink a.out')) && (await p.locator('.contact .btn').count()) === 0
    && (await p.locator('.contact[data-contact]').count()) > 0,
    JSON.stringify([await p.$$eval('main a.out', (as) => as.map((a) => a.textContent)), await p.locator('.contact .btn').count()]));
  ok(`${tag}: Owner page: Paperwork is folded shut on arrival, and nothing of it shows up front`,
    !(await p.$eval('#paperwork', (d) => d.open)) && !(await p.isVisible('#paperwork .foldin')) && !STALE.test(ownFront)
    && (await p.locator('main .pill:visible').count()) === 0, (ownFront.match(STALE) || [])[0]);
  await p.click('#paperwork > summary');
  await p.waitForSelector('#paperwork .foldin', { state: 'visible' });
  await p.evaluate(() => document.querySelector('#paperwork').scrollIntoView({ block: 'start' }));
  await p.waitForTimeout(150);
  ok(`${tag}: Owner Paperwork: opened, its own header shows below the top bar`, await p.evaluate(() =>
    document.querySelector('#paperwork > summary').getBoundingClientRect().top >= document.querySelector('header.top').getBoundingClientRect().bottom - 1));
  await shot(p, tag, '09-owner-paperwork');
  if (wide) await shot(p, tag, '09-owner-paperwork-whole', true);
  const fold = await p.innerText('#paperwork');
  ok(`${tag}: Owner Paperwork opens: requests, insurance and additional insureds, each dated, with sources`,
    /Requests/.test(fold) && /Insurance/.test(fold) && /additional insureds/i.test(fold)
    && /[A-Z][a-z]{2} \d{1,2}, \d{4}|Date not on file/.test(fold)
    && (await p.locator('#paperwork .src a.out[href*="littleleague.org"]').count()) > 0 && (await p.locator('#paperwork .src a.out[href*="rec1.com"], #paperwork .src a.out[href*="gofmx.com"]').count()) > 0);
  ok(`${tag}: Owner page fits the phone`, await noSideways(p));

  await go(p, '#/todo', '.trow');
  await shot(p, tag, '10-todo');
  const tText = await p.innerText('main');
  const siteItems = await p.$$eval('.trow[data-open="site"]', (ts) => ts.map((t) => t.innerText));
  ok(`${tag}: To do: only blank field information, by site; never the gate or the restrooms; no stored need, no paperwork`,
    !/gate|restroom/i.test(tText) && siteItems.length > 0 && siteItems.every((t) => /Address to check/.test(t) && /Check$/.test(t.trim())) && /Lights/.test(tText)
    && !/Need \d|insurance|request|Overdue/i.test(tText) && (await p.locator('.trow[data-open="field"] .add').first().innerText()).trim() === 'Add'
    && /\d+ facts? to fill in/.test(await p.innerText('.hello')));
  ok(`${tag}: To do fits the phone`, await noSideways(p));

  await go(p, '#/setup', '#summary');
  await shot(p, tag, '11-setup');
  if (wide) await shot(p, tag, '11-setup-whole', true);
  const suText = await p.innerText('main');
  ok(`${tag}: To do lists as many addresses as Season setup's "Missing facts" counts`,
    Number((/Missing facts: (\d+) address/.exec(suText) || [])[1]) === siteItems.length, `${(/Missing facts:[^\n]*/.exec(suText) || [])[0]} / ${siteItems.length}`);
  ok(`${tag}: Season setup: the old status lines, policies, requests by owner, certificates, additional insureds, stored needs`,
    /certificate runs out/.test(suText) && /District requests:/.test(suText) && /League policy 2027/.test(suText) && /Certificates/.test(suText)
    && /Additional insureds/.test(suText) && /Stored needs/.test(suText) && (await p.locator('.need-ro').count()) === 51);
  const summary = await p.innerText('#summary + .card');
  ok(`${tag}: Season setup: the summary leaves out the stored needs' counts and stamps no date of its own; no "Overdue" anywhere`,
    !/Needs: \d+ open|Overdue|As of/.test(summary) && !/Overdue/.test(suText), summary.slice(0, 300));
  ok(`${tag}: Season setup: a stored need shows its note`, (await p.locator('.need-ro .note-text').count()) > 0);
  ok(`${tag}: Season setup: dates and sources on paperwork`, /read Dec 9/.test(suText)
    && /since Nov 2, 2026/.test(suText) && /Date not on file/.test(suText)
    && (await p.locator('a.out[href="https://sblsd.gofmx.com"]').count()) > 0 && (await p.locator('a.out[href="https://apps.littleleague.org/dc/v2"]').count()) > 0
    && (await p.locator('a.out[href^="https://secure.rec1.com/WA/bonney-lake-wa/catalog"]').count()) > 0 && textOk(suText));
  ok(`${tag}: Season setup fits the phone`, await noSideways(p));

  await go(p, '#/more', '#me');
  await shot(p, tag, '12-more');
  const mText = await p.innerText('main');
  ok(`${tag}: More: who is signed in, the look, one line per policy year, Season setup, sign out; no rule text`,
    !/You can/.test(mText) && /2027 policy/.test(mText) && /Jan 1, 2027 to Jan 1, 2028/.test(mText) && /2026 policy/.test(mText) && (await p.locator('#setup').count()) === 1
    && (await p.locator('#out').count()) === 1 && !/additional insured/i.test(mText));
  await p.click('#setup');
  await p.waitForSelector('#summary');
  ok(`${tag}: More: Season setup opens in one tap`, (await p.evaluate(() => location.hash)) === '#/setup');
  await ctx.close();
}

// ---------- the walk that changes things (390 light) ----------
{
  const { ctx, p } = await page(390, 'light');
  // reload while reading Mail: the page reopens on "Enter your code"
  await p.goto(pv.url);
  await p.waitForSelector('#email');
  await p.fill('#email', 'scheduler@blslittleleague.org');
  await p.click('#send');
  await p.waitForSelector('#code');
  await p.reload();
  await p.waitForSelector('#code');
  ok('a reload while reading Mail reopens on "Enter your code"', await p.isVisible('#code'));
  await p.fill('#code', '000000');
  await p.click('#go');
  await p.waitForSelector('#err:not(.hide)');
  ok('a wrong code says so in plain words', /did not work/.test(await p.innerText('#err')));
  await p.fill('#code', await codeFor('scheduler@blslittleleague.org'));
  await p.click('#go');
  await p.waitForSelector('.hero');
  ok('a link saved before this pass (#/status) lands on Overview', await (async () => { await go(p, '#/status', '.hero'); return (await p.locator('nav.tabs .on').getAttribute('data-tab')) === 'overview'; })());

  // Overview: Season setup in one tap; Back returns to Overview
  await p.click('#setup');
  await p.waitForSelector('#summary');
  await p.click('[data-back]');
  await p.waitForSelector('.hero');
  ok('Overview: Season setup is one tap, and Back returns', (await p.evaluate(() => location.hash)).startsWith('#/overview') || (await p.evaluate(() => location.hash)) === '#/status');

  // edit a field: tick "Lights checked"
  await go(p, `#/field/${fid}`, '#edit');
  const before = (await q(`select lights_confirmed from fs.fields where id = $1`, [fid]))[0].lights_confirmed;
  await p.click('#edit');
  await p.waitForSelector('.sheet [data-k="lights_confirmed"]');
  await shot(p, '390-light', '13-edit-field');
  await p.setChecked('.sheet [data-k="lights_confirmed"]', !before);
  await p.click('#save');
  await p.waitForSelector('.toast');
  await p.waitForSelector('#lastchg');
  const after = (await q(`select lights_confirmed from fs.fields where id = $1`, [fid]))[0].lights_confirmed;
  const logged = await q(`select l.detail from fs.log l join fs.people p on p.id = l.person_id
    where l.action = 'field_edited' and l.subject = $1 and lower(p.email::text) = 'scheduler@blslittleleague.org'`, [fid]);
  ok('Edit field: the change is saved', after === !before);
  ok('Edit field: logged with who, before and after', logged.length === 1 && logged[0].detail.before.lights_confirmed === before && logged[0].detail.after.lights_confirmed === !before);
  ok('Edit field: the page says when it last changed, by whom and what', /^Changed today by Scheduler\s+Lights (not )?checked/.test((await p.innerText('#lastchg')).trim()), await p.innerText('#lastchg'));
  await shot(p, '390-light', '14-field-after-edit');

  // gear: one item
  await p.click('#gear');
  await p.waitForSelector('.sheet .gearrow');
  await shot(p, '390-light', '15-edit-gear');
  await p.fill('.sheet .gearrow:nth-child(1) [data-k="kept_in"]', 'Job box 1');
  await p.click('#save');
  await p.waitForSelector('.toast');
  ok('Edit gear: one item saved and logged', (await q(`select count(*)::int n from fs.log where action = 'gear_edited' and subject = $1`, [fid]))[0].n === 1);

  // To do: a site with no address or parking on file shows them (never its gate or restrooms); filling the address
  // from its item drops that word at once
  // an address nobody has checked: "Not checked" beside Directions for the Scheduler; a tap opens Edit site
  await go(p, `#/site/${uid}`, '.sitecard');
  await p.evaluate(() => document.querySelector('.toast')?.remove());
  ok('Site page: an address nobody has checked says "Not checked" beside Directions (Scheduler), about 44px tall to tap',
    (await p.innerText('main .tocheck')).trim() === 'Not checked' && (await p.locator('main a.dirs').count()) === 1
    && await p.$eval('main .tocheck', (b) => b.getBoundingClientRect().height >= 40));
  await shot(p, '390-light', '15b-site-address-not-checked');
  await p.click('main .tocheck');
  await p.waitForSelector('.sheet [data-k="address_confirmed"]');
  ok('"Not checked" opens Edit site, with "Address checked" in it', await p.isVisible('.sheet [data-k="address_confirmed"]'));
  await p.click('#cancel');
  await go(p, `#/site/${nopic}`, '.sitecard');
  ok('Site page: a site with no checked picture shows none (its name leads the card)', (await p.locator('.sitecard .aerial').count()) === 0
    && await p.$eval('.sitecard > :first-child', (e) => e.matches('h1')));

  const [{ id: todoSite }] = await q(`update fs.sites set address = null, parking_note = null
    where id = (select id from fs.sites where active and address_confirmed order by sort, name offset 1 limit 1) returning id`);
  await go(p, '#/todo', `.trow[data-open="site"][data-id="${todoSite}"]`);
  const todoBefore = await p.innerText(`.trow[data-open="site"][data-id="${todoSite}"]`);
  await p.click(`.trow[data-open="site"][data-id="${todoSite}"]`);
  await p.waitForSelector('.sheet [data-k="address"]');
  await shot(p, '390-light', '16-todo-edit-site');
  await p.fill('.sheet [data-k="address"]', '100 Test Street');
  await p.click('#save');
  await p.waitForSelector('.toast');
  await p.waitForTimeout(400);
  const todoAfter = await p.innerText(`.trow[data-open="site"][data-id="${todoSite}"]`);
  ok('To do: an item opens the right edit sheet, and filling it in takes that fact off the list (never asks for the gate or restrooms)',
    /Address, parking/.test(todoBefore) && !/Address/.test(todoAfter) && /Parking/.test(todoAfter) && !/gate|restroom/i.test(todoBefore + todoAfter)
    && (await q(`select address from fs.sites where id = $1`, [todoSite]))[0].address === '100 Test Street', `${todoBefore} | ${todoAfter}`);
  await p.click('.trow[data-open="field"]');
  await p.waitForSelector('.sheet [data-k="has_lights"]');
  ok('To do: a field item opens Edit field', await p.isVisible('.sheet [data-k="lights_confirmed"]'));
  await p.click('#cancel');

  // an owner contact: add one where none is on file, as the Scheduler
  const [{ none }] = await q(`select o.id as none from fs.owners o where not exists (select 1 from fs.owner_contacts c where c.owner_id = o.id)
    order by o.name limit 1`);
  await go(p, `#/owner/${none}`, '[data-add-contact]');
  ok('an owner with no contact says so calmly', /No contact on file yet/.test(await p.innerText('main')) && !/Contact needed/.test(await p.innerText('main')));
  await p.evaluate(() => import('/fields/league/js/ui.js').then((m) => m.toast('Saved')));
  const toastUp = (await p.locator('.toast').count()) === 1;
  await p.click('[data-add-contact]');
  await p.waitForSelector('.sheet [data-k="name"]');
  ok('a toast still showing is gone when a sheet opens (never over Save)', toastUp && (await p.locator('.toast').count()) === 0);
  await p.fill('.sheet [data-k="name"]', 'Field Desk Test');
  await p.fill('.sheet [data-k="role"]', 'Bookings');
  await p.fill('.sheet [data-k="email"]', 'field.desk@example.org');
  await shot(p, '390-light', '17-add-contact');
  await p.click('.sheet #save');
  await p.waitForSelector('.toast');
  await p.waitForSelector('.contacts .contact');
  const ct = await q(`select c.name, p.email from fs.owner_contacts c join fs.people p on p.id = c.made_by where c.owner_id = $1`, [none]);
  ok('Add contact: saved on that owner, made by the Scheduler, shown first on the page', ct.length === 1 && ct[0].name === 'Field Desk Test'
    && ct[0].email === 'scheduler@blslittleleague.org' && (await p.innerText('.contacts')).includes('Field Desk Test'));
  ok('Add contact: logged', (await q(`select count(*)::int n from fs.log where action = 'contact_added'`))[0].n === 1);
  await shot(p, '390-light', '18-contact-added');

  // a request's status, from the owner's Paperwork fold; the fold stays open after a save
  await go(p, `#/owner/${oid}`, '#paperwork');
  await p.click('#paperwork > summary');
  await p.waitForSelector('#paperwork [data-permit]', { state: 'visible' });
  await p.click('#paperwork [data-permit]');
  await p.waitForSelector('.sheet .seg[data-k="status"]');
  await shot(p, '390-light', '19-request');
  await p.fill('.sheet [data-k="next_step"]', 'Call the parks desk Monday');
  await p.click('#save');
  await p.waitForSelector('.toast');
  await p.waitForTimeout(400);
  ok('Paperwork: a request changed from the fold is saved, and the fold stays open', (await p.$eval('#paperwork', (d) => d.open))
    && (await q(`select count(*)::int n from fs.permits where next_step = 'Call the parks desk Monday'`))[0].n === 1
    && /Call the parks desk Monday/.test(await p.innerText('#paperwork')));
  await go(p, `#/fields`, '.site');
  await go(p, `#/owner/${oid}`, '#paperwork');
  ok('Paperwork: folded shut again on a fresh visit', !(await p.$eval('#paperwork', (d) => d.open)));

  // Season setup: certificates and additional insureds open their sheets
  await go(p, '#/setup', '[data-ins]');
  await p.click('[data-ins]');
  await p.waitForSelector('.sheet #from');
  await shot(p, '390-light', '20-setup-certificate');
  await p.click('#cancel');
  await p.click('[data-name]');
  await p.waitForSelector('.sheet #st');
  ok('Season setup: certificates and additional insureds open their edit sheets (Scheduler)', await p.isVisible('.sheet #save'));
  await p.click('#cancel');

  // a closure and an open problem, made the way the crew makes them, show on Overview and on the field's row
  const [{ tok }] = await q(`select fs.new_session($1) as tok`, [pv.people.crew.id]);
  const [{ cf, rf }] = await q(`select (array_agg(f.id order by s.sort, s.name, f.sort, f.name))[2] as cf, (array_agg(f.id order by s.sort, s.name, f.sort, f.name))[3] as rf
    from fs.fields f join fs.sites s on s.id = f.site_id where f.active and s.active`);
  await q(`select fs_api.close_field($1, gen_random_uuid(), $2, 'Standing water by second base')`, [tok, cf]);
  await q(`select fs_api.report_problem($1, gen_random_uuid(), 'equipment', $2, null, 'Backstop net torn')`, [tok, rf]);
  await go(p, '#/fields', '.site');
  await go(p, '#/overview', '.hero');
  await p.waitForSelector('.line.red');
  await shot(p, '390-light', '21-overview-closed-and-problem');
  const ov2 = await p.innerText('main');
  ok('Overview: "Closed now" and "Open problems" show when there are any, each opening its field',
    /Closed now/.test(ov2) && /Standing water by second base/.test(ov2) && /Until reopened/.test(ov2)
    && /Open problems/.test(ov2) && (await p.getAttribute('.line.red', 'data-go')) === `#/field/${cf}`);
  const prob = await p.innerText('.line.amber');
  ok('Overview: an open problem leads with what is wrong, then its kind and "reported today"; no report number',
    /^[^\n]+: Backstop net torn/.test(prob) && /Equipment · reported today/.test(prob) && !/Report \d/.test(ov2), prob);
  await go(p, '#/fields', '.site');
  ok('Fields: the closed field and the field with a problem carry their mark, and only those',
    (await p.locator('.frow .st.red').count()) === 1 && (await p.locator('.frow .st.amber').count()) === 1);
  await go(p, `#/field/${cf}`, '#facts');
  ok('Field page: closed now, with its reason', /Closed now: Standing water by second base/.test(await p.innerText('main')));
  await shot(p, '390-light', '22-field-closed');
  await go(p, `#/field/${rf}`, '#facts');
  const rfText = await p.innerText('main');
  ok('Field page: its open problem in the same words as Overview', /Open problems/.test(rfText) && /: Backstop net torn/.test(rfText)
    && /Equipment · reported today/.test(rfText) && !/Report \d/.test(rfText));
  await shot(p, '390-light', '22b-field-problem');

  // Back: a link opened fresh, a step, the phone's own back gesture, then the page's Back: it goes to the list,
  // never off the page
  const p2 = await ctx.newPage();
  await p2.goto(`${pv.url}#/field/${fid}`);
  await p2.waitForSelector('#facts');
  await p2.click('.sub.links .inlink[data-go^="#/site/"]');
  await p2.waitForSelector('#main .kv');
  await p2.goBack();
  await p2.waitForSelector('#facts');
  await p2.click('[data-back]');
  await p2.waitForSelector('.frow');
  ok('Back after the phone\'s own back gesture lands on the Fields list, not off the page', (await p2.evaluate(() => location.hash)) === '#/fields');
  await p2.close();

  // sign out everywhere ends the sessions on the server
  await go(p, '#/more', '#all');
  await p.click('#all');
  await p.waitForSelector('#email');
  const live = (await q(`select count(*)::int n from fs.sessions s join fs.people p on p.id = s.person_id where lower(p.email::text) = 'scheduler@blslittleleague.org'`))[0].n;
  ok('Sign out everywhere: back to sign in, no session left on the server', live === 0);
  await ctx.close();
}

// ---------- a board viewer reads, never edits; the crew edits fields, not owners ----------
{
  const { ctx, p } = await page(390, 'light');
  await signIn(p, 'viewer.test@example.org');
  await p.waitForSelector('.hero');
  await go(p, `#/field/${vfid}`, '#facts');
  await shot(p, '390-light', '23-viewer-field');
  ok('a viewer (a board member, owner Dec 11) may fill in and fix a field\'s facts and gear: Change on each known fact, Add on a blank one, Edit gear; no Edit field',
    !(await p.isVisible('#edit')) && await p.isVisible('#gear') && (await p.locator('#facts .editlink').count()) > 0
    && (await p.locator('#facts .addlink[data-fact="lights"]').count()) === 1 && (await p.locator('#facts .nof').count()) === 0);
  await go(p, `#/site/${sid}`, '.sitecard');
  const vsText = await p.innerText('main');
  ok('a viewer: the gate and restrooms nobody knows are left out (no "Add", no "Not on file" for them); Directions and the picture show',
    !/Gate and lot|Restrooms/.test(vsText) && (await p.locator('main .addlink').count()) === 0 && (await p.locator('main a.dirs').count()) === 1
    && (await p.locator('.sitecard .aerial img').count()) === 1);
  await shot(p, '390-light', '23b-viewer-site');
  await go(p, `#/site/${uid}`, '.sitecard');
  ok('a viewer sees no "Not checked" (it is for people who may edit)', (await p.locator('main .tocheck').count()) === 0 && (await p.locator('main a.dirs').count()) === 1);
  await go(p, `#/owner/${oid}`, '#paperwork');
  ok('a viewer sees no Edit on an owner and cannot add or change a contact', (await p.locator('[data-edit-owner]').count()) === 0
    && (await p.locator('[data-add-contact], [data-contact]').count()) === 0 && (await p.locator('.contacts .contact').count()) > 0);
  await go(p, '#/todo', '.trow');
  ok('a viewer reads To do: a field\'s facts and gear have Add (board members fill them in); getting in opens the site page',
    (await p.locator('.trow[data-open="field"] .add').count()) > 0 && (await p.locator('.trow[data-open="site"] .add').count()) === 0
    && await (async () => { await p.click('.trow[data-open="site"]'); await p.waitForSelector('.kv'); return (await p.evaluate(() => location.hash)).startsWith('#/site/'); })());
  await go(p, '#/more', '#me');
  ok('a viewer\'s More says who they are, with no rule text', /Board viewer/.test(await p.innerText('#me')) && !/You can/.test(await p.innerText('main')));
  await ctx.close();
}
{
  const { ctx, p } = await page(390, 'dark');
  await signIn(p, 'crew.test@example.org');
  await p.waitForSelector('.hero');
  await go(p, `#/field/${fid}`, '#edit');
  ok('the crew sees Edit on a field', await p.isVisible('#edit'));
  await go(p, `#/owner/${oid}`, '#paperwork');
  ok('the crew sees no Edit on an owner, and may add and change contacts', (await p.locator('[data-edit-owner]').count()) === 0
    && (await p.locator('[data-add-contact]').count()) > 0 && (await p.locator('[data-contact]').count()) > 0);
  await shot(p, '390-dark', '24-crew-owner');
  await p.click('#paperwork > summary');
  ok('the crew reads Paperwork but cannot change a request', (await p.locator('#paperwork [data-permit]').count()) === 0
    && (await p.locator('#paperwork .listrow[disabled]').count()) > 0);
  await ctx.close();
}

// ---------- a board viewer changes things: who and when on every change ----------
{
  const { ctx, p } = await page(390, 'light');
  await signIn(p, 'viewer.test@example.org');
  await p.waitForSelector('.hero');
  const VIEWER = pv.people.viewer.id;
  const logOf = async (action, subject) => q(`select person_id, at, detail from fs.log where action = $1 and subject = $2 and person_id = $3 order by id`, [action, subject, VIEWER]);
  // Add a field to the 40 ft rubber list, then Undo, then again
  await go(p, '#/list/rubber/40', '.addf');
  await p.click('.addf');
  await p.waitForSelector('.sheet.tall .pick');
  const closeBox = await box(p, '.sheet .shead .linkbtn');
  await p.evaluate(() => history.back());
  await sheetGone(p);
  await p.waitForTimeout(200);
  ok('the phone\'s Back closes Add a field and stays on the list; its Close is a 44px square to tap', (await p.evaluate(() => location.hash)) === '#/list/rubber/40'
    && (await p.locator('.sheet').count()) === 0 && big(closeBox), JSON.stringify(closeBox));
  await p.click('.addf');
  await p.waitForSelector('.sheet.tall .pick');
  ok('Add a field: the fields not on the list, by site, with a search', (await p.locator('.sheet .pick').count()) === 35 && (await p.locator('.sheet .grp-h').count()) > 10);
  await p.fill('.sheet .search input', 'allan');
  ok('Add a field: the search narrows to the 5 Allan Yorke fields', (await p.locator('.sheet .pick').count()) === 5);
  await p.click(`.sheet .pick[data-pick="${FK.ay1}"]`);
  await p.waitForSelector('.sheet .chg');
  await shot(p, '390-light', '41-add-a-field-confirm');
  ok('Add a field: one plain confirm saying what changes', (await p.innerText('.sheet h2')) === 'Add 40 ft to Allan Yorke 1?'
    && (await p.innerText('.sheet .chg .t')) === '35, 46 ft becomes 35, 40, 46 ft');
  await p.click('.sheet [data-do]');
  await p.waitForSelector('.toast .undo');
  await shot(p, '390-light', '42-added-with-undo');
  const undoBox = await box(p, '.toast .undo');
  ok('the toast\'s Undo is a 44px square to tap', big(undoBox), JSON.stringify(undoBox));
  const r1 = (await q(`select rubber_feet from fs.fields where id = $1`, [FK.ay1]))[0].rubber_feet;
  ok('Add a field: saved through the database, the list one longer, the row flashing, a toast with Undo', JSON.stringify(r1) === '[35,40,46]'
    && (await p.innerText('.lhead .sub')) === '2 fields at 2 sites' && /Allan Yorke 1 added to 40 ft rubber/.test(await p.innerText('.toast')), JSON.stringify(r1));
  const l1 = await logOf('field_edited', FK.ay1);
  ok('Add a field: saved with who and when', l1.length === 1 && l1[0].person_id === VIEWER && !!l1[0].at);
  await p.click('.toast .undo');
  await p.waitForFunction(() => document.querySelector('.lhead .sub')?.textContent === '1 field at 1 site');
  ok('Undo: takes it back through the database, itself saved with who and when', JSON.stringify((await q(`select rubber_feet from fs.fields where id = $1`, [FK.ay1]))[0].rubber_feet) === '[35,46]'
    && (await logOf('field_edited', FK.ay1)).length === 2);
  await p.click('.addf');
  await p.fill('.sheet .search input', 'allan');
  await p.click(`.sheet .pick[data-pick="${FK.ay1}"]`);
  await p.click('.sheet [data-do]');
  await p.waitForSelector('.toast');
  // Softball Majors now plays games there, by itself
  await go(p, `#/division/${DIV.smaj}`, '.divlists');
  const gamesHere = await p.$$eval('.divlists .group', (g) => [...g[0].querySelectorAll('.frow')].map((b) => b.dataset.go.split('/').pop()));
  ok('the 40 ft rubber brings softball Majors games to Allan Yorke 1, with no one setting it', gamesHere.includes(FK.ay1)
    && (await p.innerText('.hero .fitby')) === 'Plays on 26 fields, games on 2' && +(await q(`select count(*)::int n from fs.field_fits`))[0].n === 0);
  // Not this on a Games row asks No or Practice only; No takes it off, with Put back
  await p.click(`.notthis[data-v="games"][data-f="${FK.mv60}"]`);
  await p.waitForSelector('.sheet .opts');
  ok('Not this on a Games row asks No or Practice only', (await p.$$eval('.sheet .opts button', (b) => b.map((x) => x.textContent))).join('|') === 'No|Practice only');
  await p.click('.sheet .opts button:has-text("No")');
  await p.waitForSelector('[data-act="put-back"]');
  await shot(p, '390-light', '43-division-taken-off');
  const fit = (await q(`select practice, games, set_by, set_at from fs.field_fits where field_id = $1 and division_id = $2`, [FK.mv60, DIV.smaj]))[0];
  ok('Not this: saved as a person\'s No with who and when; it shows under Taken off, marked as a change', fit && !fit.practice && !fit.games && fit.set_by === VIEWER && !!fit.set_at
    && /Changed by Viewer Test/.test(await p.innerText(`.lrow:has([data-act="put-back"])`)) && /1 field changed/.test(await p.innerText('.hero .pl')));
  await p.click(`[data-act="put-back"][data-f="${FK.mv60}"]`);
  await p.waitForFunction(() => !document.querySelector('[data-act="put-back"]'));
  ok('Put back is Back to recommended: the row goes', +(await q(`select count(*)::int n from fs.field_fits`))[0].n === 0);
  // a field's page: Change a division, Back to recommended, the change line and list
  await go(p, `#/field/${FK.ay4}`, '#divcard');
  await p.click('[data-act="field-divs"]');
  await p.waitForSelector('.sheet .drow');
  await p.click(`.sheet [data-d="${DIV.bmaj}"][data-set="no"]`);
  await p.waitForSelector(`.sheet .drow.changed [data-d="${DIV.bmaj}"]`);
  await shot(p, '390-light', '44-field-change-sheet-changed');
  ok('the Change sheet: a tap saves at once, marked "Changed by" the person, with Back to recommended; the whole field under the list',
    /Changed by Viewer Test/.test(await p.innerText('.sheet .drow.changed')) && (await p.innerText('.sheet .backrec')).trim() === 'Back to recommended'
    && (await p.innerText('.sheet .allrec [data-act="unset-field"]')).trim() === 'All back to recommended' && (await p.locator('.sheet .sfoot .btn').count()) === 1
    && (await q(`select set_by from fs.field_fits where field_id = $1`, [FK.ay4]))[0]?.set_by === VIEWER);
  await p.click('.sheet [data-close]');
  await p.waitForTimeout(300);
  ok('the field page: the change shows on the chips and on the card, and "Changed today by" the person', /Taken off\s*Baseball Majors/.test(await p.innerText('#divcard'))
    && /1 change by Viewer Test/.test(await p.innerText('#divcard')) && /^Changed today by Viewer Test\s+Baseball Majors: taken off \(was practice only\)$/.test((await p.innerText('#lastchg')).trim()), await p.innerText('#lastchg'));
  await shot(p, '390-light', '45-field-changed');
  await p.click('#lastchg');
  await p.waitForSelector('.sheet .chlist .listrow');
  await shot(p, '390-light', '46-change-list');
  ok('the change list comes from the stored history, with when and who', /Today at \d{1,2}:\d\d (AM|PM) by Viewer Test/.test(await p.innerText('.sheet .chlist')));
  await p.click('.sheet [data-close]');
  await p.click('[data-act="field-divs"]');
  await p.waitForSelector('.sheet .backrec');
  await p.click('.sheet .backrec');
  await p.waitForFunction(() => !document.querySelector('.sheet .backrec'));
  await p.click('.sheet [data-close]');
  ok('Back to recommended from the sheet: no choice left, logged', +(await q(`select count(*)::int n from fs.field_fits`))[0].n === 0
    && (await logOf('fit_set', FK.ay4)).length === 2 && (await logOf('fit_set', FK.ay4)).every((l) => l.person_id === VIEWER));
  await sheetGone(p);
  // no base pegs: Set divisions from its own list; every word there says set or cleared, never "recommended"
  await go(p, '#/list/divisions/pegs', '.lhead');
  await p.click(`.lrow [data-act="set-divs"][data-f="${FK.lakeJane}"]`);
  await p.waitForSelector('.sheet .drow');
  await p.click(`.sheet [data-d="${DIV.bteeball}"][data-set="p"]`);
  await p.waitForSelector(`.sheet .drow.changed [data-d="${DIV.bteeball}"]`);
  await shot(p, '390-light', '48-no-pegs-set-by-hand');
  ok('no pegs: Set divisions opens the field\'s divisions from its list; a division set by hand has Clear, the whole field Clear all; nothing says recommended',
    (await p.innerText('.sheet .drow.changed .backrec')).trim() === 'Clear' && (await p.innerText('.sheet .allrec')).trim() === 'Clear all'
    && !/recommended/i.test(await p.innerText('.sheet')) && (await q(`select set_by from fs.field_fits where field_id = $1`, [FK.lakeJane]))[0]?.set_by === VIEWER);
  await p.click('.sheet .allrec [data-act="unset-field"]');
  await p.waitForSelector('.toast');
  ok('no pegs: Clear all says "divisions cleared" and leaves nothing stored', /: divisions cleared$/.test((await p.innerText('.toast span')).trim())
    && +(await q(`select count(*)::int n from fs.field_fits where field_id = $1`, [FK.lakeJane]))[0].n === 0, await p.innerText('.toast span'));
  await p.click('.sheet .sfoot [data-close]');
  await sheetGone(p);
  await go(p, `#/field/${FK.lakeJane}`, '#lastchg');
  await p.click('#lastchg');
  await p.waitForSelector('.sheet .chlist .listrow');
  ok('no pegs: the change list says "set to practice only" and "cleared", never "back to recommended"', /^Changed today by Viewer Test\s+Baseball Tee Ball: cleared$/.test((await p.innerText('#lastchg')).trim())
    && /Baseball Tee Ball: set to practice only/.test(await p.innerText('.sheet .chlist')) && !/recommended/.test(await p.innerText('.sheet .chlist')), await p.innerText('.sheet .chlist'));
  await p.click('.sheet [data-close]');
  await sheetGone(p);
  // Add a field on a division: a field where it does not play reads "Not here", never a bare "No"
  await go(p, `#/division/${DIV.bteeball}`, '.divlists');
  await p.click('.addf[data-v="games"]');
  await p.waitForSelector('.sheet.tall .pick');
  await p.fill('.sheet .search input', 'heath');
  ok('Add a field on a division: Bill Heath (90 ft) reads "Not here"', (await p.innerText(`.sheet .pick[data-pick="${FK.billHeath}"] .v`)).trim() === 'Not here');
  await p.click(`.sheet .pick[data-pick="${FK.billHeath}"]`);
  await p.waitForSelector('.sheet .chg');
  await shot(p, '390-light', '49-add-to-division-confirm');
  ok('its confirm: "Not here becomes games and practice", with the size note', (await p.innerText('.sheet .chg .t')) === 'Not here becomes games and practice'
    && /Base paths here: 90 ft/.test(await p.innerText('.sheet .fitnote')));
  await p.click('.sheet .btns [data-sback]');
  await p.click('.sheet .shead [data-close]');
  await sheetGone(p);
  // a fact changed from the field page moves the divisions, and the toast says so
  await go(p, `#/field/${FK.ay4}`, '#facts');
  await p.click('#facts [data-fact="rubber"]');
  await p.waitForSelector('.sheet #save-fact');
  ok('Change opens the fact with the field\'s answer picked', (await p.$$eval('.sheet .seg button.on', (b) => b.map((x) => x.textContent))).join('|') === '35 ft');
  await p.click('.sheet .seg button:has-text("40 ft")');
  await p.click('.sheet #save-fact');
  await p.waitForSelector('.toast');
  ok('a rubber changed on the field page: the toast says what moved', (await p.innerText('.toast span')) === 'Saved. Softball Majors now games and practice.', await p.innerText('.toast span'));
  // Sizes needed: Add a base size, the list gets shorter
  await go(p, '#/list/divisions/sizes', '.lhead');
  await p.click(`.lrow .addlink[data-f="${FK.gratzer1}"]`);
  await p.waitForSelector('.sheet #save-fact');
  await p.click('.sheet .seg button:has-text("60 ft")');
  await p.click('.sheet #save-fact');
  await p.waitForSelector('.toast');
  await shot(p, '390-light', '47-sizes-needed-filled');
  ok('Sizes needed: a base size filled in from the list; the list gets shorter; Gratzer 1 now has divisions', /Saved\. 5 left\./.test(await p.innerText('.toast'))
    && (await p.innerText('.lhead .sub')).startsWith('5 fields') && (await logOf('field_edited', FK.gratzer1))[0]?.person_id === VIEWER);
  await go(p, '#/overview?open=divisions', '#row-divisions.open');
  ok('Overview: Divisions now needs sizes on 5', /5 need sizes/.test(await p.innerText('#row-divisions .acc-h .m')));
  // Back lands where the page was left: Overview at the softball tiles, then Softball Majors far down Practice only
  await p.evaluate((id) => { const t = document.querySelector(`.dtile[data-go="#/division/${id}"]`); window.scrollTo(0, t.getBoundingClientRect().top + scrollY - 250); }, DIV.smaj);
  await p.waitForTimeout(150);
  const y1 = await p.evaluate(() => scrollY);
  await p.click(`.dtile[data-go="#/division/${DIV.smaj}"]`);
  await p.waitForSelector('.divlists');
  await p.waitForTimeout(150);
  const top1 = await p.evaluate(() => scrollY);
  const row9 = await p.evaluate(() => { const r = document.querySelectorAll('.divlists .group')[1].querySelectorAll('.lrow')[9]; r.scrollIntoView({ block: 'center' }); return r.querySelector('.frow').dataset.go; });
  await p.waitForTimeout(150);
  const y2 = await p.evaluate(() => scrollY);
  await p.click(`.divlists .frow[data-go="${row9}"]`);
  await p.waitForSelector('#divcard');
  const top2 = await p.evaluate(() => scrollY);
  // a sheet opened and closed with Done leaves no step behind: the phone's Back goes straight back to the division
  await p.click('[data-act="field-divs"]');
  await p.waitForSelector('.sheet .drow');
  await p.click('.sheet .sfoot [data-close]');
  await sheetGone(p);
  await p.evaluate(() => history.back());
  await p.waitForSelector('.divlists');
  await p.waitForTimeout(250);
  const y2b = await p.evaluate(() => scrollY);
  await shot(p, '390-light', '50-back-lands-where-left');
  await p.click('[data-back]');
  await p.waitForSelector('#row-divisions.open');
  await p.waitForTimeout(250);
  const y1b = await p.evaluate(() => scrollY);
  ok('Back lands where the page was left (Overview at the softball tiles, a division far down its list); a new page starts at the top; a closed sheet leaves no extra Back',
    y1 > 300 && y2 > 600 && top1 === 0 && top2 === 0 && Math.abs(y1b - y1) <= 2 && Math.abs(y2b - y2) <= 2, JSON.stringify({ y1, y1b, y2, y2b, top1, top2 }));
  ok('the viewer\'s walk: no page error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  await ctx.close();
}
// ---------- the new screens at 1300 wide ----------
{
  const { ctx, p } = await page(1300, 'light');
  await signIn(p, 'crew.test@example.org');                  // the Scheduler has asked for enough codes this hour
  await p.waitForSelector('.hero');
  await go(p, '#/overview?open=divisions', '#row-divisions.open');
  await shot(p, '1300-light', '30-divisions-open', true);
  ok('1300: the fields card opens beside the sites, four tiles across', await p.$eval('.dtiles', (g) => getComputedStyle(g).gridTemplateColumns.split(' ').length === 4) && await noSideways(p));
  for (const [h, sel, name] of [[`#/division/${DIV.smaj}`, '.divlists', '35-division-softball-majors'], ['#/list/rubber/40', '.lhead', '32-list-rubber-40'],
    ['#/grid?sport=baseball', '.gridwrap', '36-grid-baseball'], [`#/field/${FK.ay1}`, '#divcard', '37-field-divisions']]) {
    await go(p, h, sel);
    await shot(p, '1300-light', name, true);
    ok(`1300: ${name} fits with no sideways scroll`, await noSideways(p));
  }
  await go(p, `#/field/${FK.ay1}`, '#divcard');
  await shot(p, '1300-light', '37b-field-first-screen');
  ok('1300: the Divisions card sits under the facts in the left column, Getting in beside them, its heading on the first screen', await p.evaluate(() => {
    const d = document.querySelector('#divcard').getBoundingClientRect(), g = document.querySelector('.getin').getBoundingClientRect();
    const f = document.querySelector('#facts').getBoundingClientRect(), h = document.querySelector('#divisions').getBoundingClientRect();
    return d.right < g.left && Math.abs(d.left - f.left) < 40 && d.top > f.bottom && h.bottom <= innerHeight;
  }));
  await p.click('[data-act="field-divs"]');
  await p.waitForSelector('.sheet .drow');
  await shot(p, '1300-light', '38-field-change-sheet');
  await p.click('.sheet .sfoot [data-close]');
  await sheetGone(p);
  await go(p, '#/grid?sport=baseball', '.gridwrap');
  ok('1300: the grid\'s card is as wide as its table, no wider', await p.$eval('.gridwrap', (g) => g.getBoundingClientRect().width <= g.querySelector('table').getBoundingClientRect().width + 4));
  await ctx.close();
}

ok(`the walk found an owner with contacts, requests and rules (${oname})`, !!oname);
ok('no page error and nothing blocked by the script policy', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
await browser.close();
await pv.close();
console.log(`pictures: ${SHOTS}`);
rep.done();
