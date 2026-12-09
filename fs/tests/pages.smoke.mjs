// The board page end to end, in headless Chromium: the local preview (in-memory database loaded by the fields
// import from the ops files, the fs-api router, the fake mailbox) and fields/league/. Signs in by emailed code,
// walks Status, Fields, a Field, a Site, Owners (with each owner's Contacts), Needs and More, edits a field, works a
// need, adds an owner contact, checks a viewer sees no Edit, signs out. At 360 and 390 wide (phones), light and dark,
// with no sideways scroll. Pictures go to the ops folder (FS_SHOTS), never the repo.
// Runs only where the ops files and the browser are (this Mac); elsewhere it is pending.
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { reporter } from './lib.mjs';
import { SOURCES, startPreview } from '../lib/preview.mjs';

const rep = reporter('pages');
const ok = rep.ok;
const PW = process.env.FS_PLAYWRIGHT || join(homedir(), '.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');
const SHOTS = process.env.FS_SHOTS || join(homedir(), 'Workspace/ops/bls-field-command/plan-2026-12-05/preseason-shots');
const missing = Object.values(SOURCES).filter((p) => !existsSync(p));
if (!existsSync(PW) || missing.length) {
  rep.pending('the board page in a browser', !existsSync(PW) ? 'no headless browser here' : 'the ops files are not on this machine');
  rep.done();
  process.exit(0);
}
const { chromium } = createRequire(import.meta.url)(PW);
mkdirSync(SHOTS, { recursive: true });

const pv = await startPreview({ port: 0, quiet: true });
const q = async (s, p = []) => (await pv.pg.query(s, p)).rows;
const browser = await chromium.launch({ headless: true });
const consoleErrors = [];
const DASH = /[\u2013\u2014]/;
const BLS_ALONE = /\bBLS\b(?! Little League)/;
const OLD = /Field Command|CoachPilot|Field Master/i;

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

// the field and site the walk opens: the first active field on the list with both warnings, and its site
const [{ fid, sid }] = await q(`select f.id as fid, f.site_id as sid from fs.fields f join fs.sites s on s.id = f.site_id
  where f.active and s.active order by s.sort, s.name, f.sort, f.name limit 1`);

const noSideways = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
for (const [width, scheme] of [[360, 'light'], [360, 'dark'], [390, 'light'], [390, 'dark']]) {
  const tag = `${width}-${scheme}`;
  const { ctx, p } = await page(width, scheme);
  await signIn(p, 'scheduler@blslittleleague.org', tag);
  await p.waitForSelector('.hero');
  await p.waitForTimeout(300);
  await shot(p, tag, '03-status');
  if (scheme === 'light') await shot(p, tag, '03-status-whole', true);
  ok(`${tag}: Status fits the phone (no sideways scroll)`, await noSideways(p));
  const statusText = await p.innerText('main');
  ok(`${tag}: Status shows the insurance, the 2027 names, the city, Lions and the district`,
    /certificate runs out/.test(statusText) && /2027 additional insureds/.test(statusText) && /Requests Jan 1 to 31/.test(statusText)
    && /Contract not settled/.test(statusText) && /District requests:/.test(statusText) && /Not agreed yet/.test(statusText));
  ok(`${tag}: Status words: no dashes, no "BLS" alone, no old tool name`, textOk(statusText));

  await go(p, '#/fields', '.site');
  await shot(p, tag, '04-fields');
  await go(p, '#/fields?chip=warnings', '.site');
  ok(`${tag}: Fields chips switch`, (await p.getAttribute('.chip.on', 'data-chip')) === 'warnings');
  await go(p, `#/field/${fid}`, '#facts');
  await shot(p, tag, '05-field');
  ok(`${tag}: a field page with its facts, gear, requests and Edit`, await p.isVisible('#edit') && (await p.innerText('main')).includes('Requests'));
  await go(p, `#/site/${sid}`, '.kv');
  await shot(p, tag, '06-site');
  await go(p, '#/owners', '.owner');
  await shot(p, tag, '07-owners');
  const ownersText = await p.innerText('main');
  ok(`${tag}: Owners: needs you, policies, owner cards`, /Needs you/.test(ownersText) && /League policy 2027/.test(ownersText) && textOk(ownersText));
  ok(`${tag}: Owners: a Contacts section on every owner card, "Contact needed" where there is none`,
    (await p.locator('.owner .contacts').count()) === (await p.locator('.owner').count()) && /Contact needed/.test(ownersText)
    && (await p.locator('.owner .contacts a[href^="mailto:"]').count()) > 0);
  ok(`${tag}: Owners fits the phone (no sideways scroll)`, await noSideways(p));
  await p.locator('.owner .contacts').first().scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, -90));
  await shot(p, tag, '07b-owner-contacts');
  await p.click('.owner [data-ins]');
  await p.waitForSelector('.sheet');
  await shot(p, tag, '08-owner-insurance');
  await p.click('#cancel');
  await go(p, '#/needs', '.need');
  await shot(p, tag, '09-needs');
  await p.click('.need');
  await p.waitForSelector('.sheet');
  await shot(p, tag, '10-need');
  await p.click('#cancel');
  await go(p, '#/more', '#edits');
  await shot(p, tag, '11-more');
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

  // edit a field: tick "Lights checked"
  await go(p, `#/field/${fid}`, '#edit');
  const before = (await q(`select lights_confirmed from fs.fields where id = $1`, [fid]))[0].lights_confirmed;
  await p.click('#edit');
  await p.waitForSelector('.sheet [data-k="lights_confirmed"]');
  await shot(p, '390-light', '12-edit-field');
  await p.setChecked('.sheet [data-k="lights_confirmed"]', !before);
  await p.click('#save');
  await p.waitForSelector('.toast');
  await p.waitForSelector('#facts');
  const after = (await q(`select lights_confirmed from fs.fields where id = $1`, [fid]))[0].lights_confirmed;
  const logged = await q(`select l.detail from fs.log l join fs.people p on p.id = l.person_id
    where l.action = 'field_edited' and l.subject = $1 and lower(p.email::text) = 'scheduler@blslittleleague.org'`, [fid]);
  ok('Edit field: the change is saved', after === !before);
  ok('Edit field: logged with who, before and after', logged.length === 1 && logged[0].detail.before.lights_confirmed === before && logged[0].detail.after.lights_confirmed === !before);
  ok('Edit field: the page shows the change under "Last changes"', /Last changes/.test(await p.innerText('main')));
  await shot(p, '390-light', '13-field-after-edit');

  // gear: one item
  await p.click('#gear');
  await p.waitForSelector('.sheet .gearrow');
  await shot(p, '390-light', '14-edit-gear');
  await p.fill('.sheet .gearrow:nth-child(1) [data-k="kept_in"]', 'Job box 1');
  await p.click('#save');
  await p.waitForSelector('.toast');
  ok('Edit gear: one item saved and logged', (await q(`select count(*)::int n from fs.log where action = 'gear_edited' and subject = $1`, [fid]))[0].n === 1);

  // work a need: Doing
  await go(p, '#/needs', '.need');
  const needId = await p.getAttribute('.need', 'data-need');
  await p.click('.need');
  await p.waitForSelector('.sheet [data-a="doing"]');
  await p.click('.sheet [data-a="doing"]');
  await p.waitForSelector('.toast');
  ok('a need marked Doing', (await q(`select status from fs.needs where id = $1`, [needId]))[0].status === 'doing');

  // add a need
  await p.click('#add');
  await p.waitForSelector('.sheet #t');
  await p.fill('.sheet #t', 'Count the chalk bags in the job boxes');
  await p.click('.sheet #k [data-v="gear"]');
  await shot(p, '390-light', '15-add-need');
  await p.click('.sheet #save');
  await p.waitForSelector('.toast');
  ok('Add a need', (await q(`select count(*)::int n from fs.needs where title = 'Count the chalk bags in the job boxes'`))[0].n === 1);

  // an owner contact: add one where none is on file, as the Scheduler
  await go(p, '#/owners', '[data-add-contact]');
  const ownerWithNone = await p.evaluate(() => [...document.querySelectorAll('.owner')].find((o) => /Contact needed/.test(o.textContent))?.id.slice(2));
  await p.evaluate(() => import('/fields/league/js/ui.js').then((m) => m.toast('Saved')));
  const toastUp = (await p.locator('.toast').count()) === 1;
  await p.click(`#o-${ownerWithNone} [data-add-contact]`);
  await p.waitForSelector('.sheet [data-k="name"]');
  ok('a toast still showing is gone when a sheet opens (never over Save)', toastUp && (await p.locator('.toast').count()) === 0);
  await p.fill('.sheet [data-k="name"]', 'Field Desk Test');
  await p.fill('.sheet [data-k="role"]', 'Bookings');
  await p.fill('.sheet [data-k="email"]', 'field.desk@example.org');
  await shot(p, '390-light', '18-add-contact');
  await p.click('.sheet #save');
  await p.waitForSelector('.toast');
  await p.waitForSelector(`#o-${ownerWithNone} .contact`);
  const ct = await q(`select c.name, c.made_by, p.email from fs.owner_contacts c join fs.people p on p.id = c.made_by where c.owner_id = $1`, [ownerWithNone]);
  ok('Add contact: saved on that owner, made by the Scheduler, shown on the card', ct.length === 1 && ct[0].name === 'Field Desk Test'
    && ct[0].email === 'scheduler@blslittleleague.org' && !(await p.innerText(`#o-${ownerWithNone}`)).includes('Contact needed'));
  ok('Add contact: logged', (await q(`select count(*)::int n from fs.log where action = 'contact_added'`))[0].n === 1);
  await p.locator(`#o-${ownerWithNone} .contacts`).scrollIntoViewIfNeeded();
  await shot(p, '390-light', '19-contact-added');

  // a request's status, from Owners
  await go(p, '#/owners', '[data-permit]');
  await p.click('[data-permit]');
  await p.waitForSelector('.sheet .seg[data-k="status"]');
  await shot(p, '390-light', '16-request');
  await p.click('#cancel');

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
  await go(p, `#/field/${fid}`, '#facts');
  await shot(p, '390-light', '17-viewer-field');
  ok('a viewer sees no Edit on a field', !(await p.isVisible('#edit')) && !(await p.isVisible('#gear')));
  await go(p, '#/owners', '.owner');
  ok('a viewer sees no Edit on owners', (await p.locator('[data-edit-owner]').count()) === 0);
  ok('a viewer reads the contacts but cannot add or change one', (await p.locator('.owner .contacts').count()) > 0
    && (await p.locator('[data-add-contact], [data-contact]').count()) === 0);
  await go(p, '#/needs', '.need');
  ok('a viewer cannot add a need', !(await p.isVisible('#add')));
  await go(p, '#/more', '#edits');
  ok('a viewer is told they can read everything', /read everything/.test(await p.innerText('#edits')));
  await ctx.close();
}
{
  const { ctx, p } = await page(390, 'dark');
  await signIn(p, 'crew.test@example.org');
  await p.waitForSelector('.hero');
  await go(p, `#/field/${fid}`, '#edit');
  ok('the crew sees Edit on a field', await p.isVisible('#edit'));
  await go(p, '#/owners', '.owner');
  ok('the crew sees no Edit on owners', (await p.locator('[data-edit-owner]').count()) === 0);
  ok('the crew may add and change contacts', (await p.locator('[data-add-contact]').count()) > 0 && (await p.locator('[data-contact]').count()) > 0);
  await p.locator('.owner .contacts').first().scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, -90));
  await shot(p, '390-dark', '20-crew-contacts');
  await ctx.close();
}

ok('no page error and nothing blocked by the script policy', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
await browser.close();
await pv.close();
console.log(`pictures: ${SHOTS}`);
rep.done();
