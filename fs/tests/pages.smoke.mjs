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
// At 360 and 390 wide (phones), light and dark, with no sideways scroll.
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
  ok(`${tag}: Overview: the base path tiles sit on one row, look tappable, and say when a field fits more than one size`,
    await p.$$eval('.stat', (ts) => ts.length === 4 && ts.every((t) => Math.abs(t.getBoundingClientRect().top - ts[0].getBoundingClientRect().top) < 1))
    && /\d+ fields fit more than one size/.test(ovText));
  ok(`${tag}: Overview: the sites by name`, await p.$$eval('.srow[data-go^="#/site/"] .t', (ts) => ts.map((t) => t.textContent)
    .every((n, i, a) => !i || a[i - 1].localeCompare(n) <= 0)));
  ok(`${tag}: Overview: "Closed now" and "Open problems" only when there are any (none in the import)`, !/Closed now|Open problems/.test(ovText));
  ok(`${tag}: Overview: the league picture, the sites, To do and the quiet Season setup row`,
    /60 ft/.test(ovText) && /Pitching rubber/.test(ovText) && /Lights/.test(ovText) && /Practice only/.test(ovText)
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
    && (await p.locator('main .warn, main .pill').count()) === 0, (fText.match(STALE) || [])[0]);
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
  ok('Edit field: the page says when it last changed and by whom', /Last changed [A-Z][a-z]{2} \d{1,2}, \d{4} by Scheduler/.test(await p.innerText('#lastchg')), await p.innerText('#lastchg'));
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
  ok('a viewer sees no Edit on a field, and "Not on file" where a fact is blank',
    !(await p.isVisible('#edit')) && !(await p.isVisible('#gear')) && (await p.locator('main .addlink').count()) === 0
    && (await p.locator('main .nof').count()) > 0);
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
  ok('a viewer reads To do; its items open the page, not an edit sheet', (await p.locator('.trow .go').count()) > 0 && (await p.locator('.trow .add').count()) === 0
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

ok(`the walk found an owner with contacts, requests and rules (${oname})`, !!oname);
ok('no page error and nothing blocked by the script policy', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
await browser.close();
await pv.close();
console.log(`pictures: ${SHOTS}`);
rep.done();
