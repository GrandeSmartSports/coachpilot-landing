// The shop: the first screen, in a real browser at phone width.
// Run: node tests/rigs-shop.smoke.mjs
//
// What this guards: the bare address opens in the shop, a realistic
// painting of Coach's own garage (Task 3R: four pictures for the eight
// skies, swapped by the sky's own flag with no repaint), with six labelled
// ways in (the kayaks Trips, the rods Learn, the corkboard Crew, the
// pegboard Gear, the chest Catches, the calendar Seasons) and the three
// lines under it (Today, Learn, Get ready) from the same forecast Hot Trips
// reads. The shop stands at once while the forecast loads, says something
// true offline, and still stands when one line throws, when shop.js is
// missing or when the picture cannot load. The picture fits between the
// dock and the card at every size (the six things in full view, the card
// as tall as its rows, no blank band); tap areas are thumb-sized and never
// share ground; plates are small, sit by their things and never on a key
// shape; every word reads under all eight skies; in landscape the card sits
// below and the page scrolls; on short phones nothing lies under the card;
// the four pictures work offline. Behaviour kept from Task 3: opening the
// shop signed in asks the crew for fresh state; a trip in progress shows on
// the sky band without a bar over the lines; the sky follows the forecast
// when it lands; Today's eyebrow says This week over another day's pick;
// one forecast load is shared; the sky button is named on every screen;
// opening a knot or cast moves Learn on; after "The forecast did not load"
// the shop asks again when signal returns; a throw while it opens never
// stops the boot; the forecast landing moves nothing and keeps the key; the
// trip chip is tabbed first and holds still under a press.
// Nothing here reaches a real server (the weather is faked, the crew is
// stubbed).
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./helpers/rigs-server.mjs";
import { SKIES, fake, unreadable, decodePng, contrast } from "./helpers/rigs-look-kit.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8881;
let pass = 0, fail = 0;
const ok = (c, m, extra) => {
  if (c) { pass++; console.log("ok  ", m); }
  else { fail++; console.log("FAIL", m, extra === undefined ? "" : String(typeof extra === "string" ? extra : JSON.stringify(extra)).slice(0, 700)); }
};
const watchdog = setTimeout(() => { console.log("FAIL watchdog\n\n" + pass + " passed, " + (fail + 1) + " failed"); process.exit(1); }, 600000);
watchdog.unref?.();

// 2026-11-27, the day after Thanksgiving, noon: Task 2's fixture day
// (steelhead opens Dec 1, so Get ready has a line).
const NOW = new Date("2026-11-27T12:00:00-08:00");
const DAYS = ["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"];
// 2027-01-15: every season already running, so nothing starts within 30 days.
const JAN = new Date("2027-01-15T12:00:00-08:00");
// 2026-12-01, noon: the day steelhead opens (a season that opens today is the next season).
const DEC1 = new Date("2026-12-01T12:00:00-08:00");
const DEC1_DAYS = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"];
const JAN_DAYS = ["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18", "2027-01-19", "2027-01-20", "2027-01-21"];
// 10 PM the same day: night. 3:30 PM: the forecast's sky is overcast (90%
// cloud), the engine's guess before it lands is golden hour.
const NIGHT_AT = new Date("2026-11-27T22:00:00-08:00");
const LATE_DAY = new Date("2026-11-27T15:30:00-08:00");
const SPOTS = ["kayaks", "rods", "board", "pegboard", "chest", "calendar"];
const WANT = { kayaks: ["Trips", "#/trips"], rods: ["Learn", "#/learn"], board: ["Crew", "#/crew"], pegboard: ["Gear", "#/gear"], chest: ["Catches", "#/catches"], calendar: ["Seasons", "#/learn/guides/year"] };

const server = await startServer(ROOT, PORT);
const base = `http://127.0.0.1:${PORT}/rigs/`;
let browser;
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
  if (!o.noFake) await fake(ctx, { days: o.days || DAYS, now: o.now || NOW });
  const page = await ctx.newPage();
  watchPics(page);
  await page.clock.setFixedTime(o.now || NOW);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { ctx, page, errors };
}
// One sky at a time: the engine answers with the sky we name, and a change
// of address redraws under it.
async function sky(page, id, hash = "#/") {
  await page.evaluate(([i, h]) => {
    const p = RIG.sky.palettes[i];
    RIG.sky.resolve = () => ({ id: i, forced: false, p, skyName: p.name });
    location.hash = "#/learn"; location.hash = h;
  }, [id, hash]);
  await page.waitForFunction((i) => document.documentElement.getAttribute("data-sky") === i, id);
  await page.waitForSelector('[data-view="shop"] [data-spot-label]');
  await page.waitForTimeout(80);
}
const rows = (page) => page.evaluate(() => [...document.querySelectorAll("[data-shop-lines] [data-shop-line]")].map((r) => ({
  k: r.getAttribute("data-shop-line"), href: r.getAttribute("href"), text: r.textContent.replace(/\s+/g, " ").trim(),
  head: (r.querySelector("[data-line-head]") || {}).textContent || "", line: (r.querySelector("[data-line-text]") || {}).textContent || "" })));
// The layout at one size: every tap area's box, every label's box, each
// thing's own rect and key shapes from the picture (mapped to the screen by
// the picture's own matrix), the dock and the lines.
const boxes = (page) => page.evaluate(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const v = document.querySelector('[data-view="shop"]'), art = v && v.querySelector("svg.shop-art"), M = art && art.getScreenCTM ? art.getScreenCTM() : null;
  const map = (q) => { const x = M.a * q[0] + M.e, y = M.d * q[1] + M.f, rr = M.a * q[2] + M.e, bb = M.d * q[3] + M.f; return { x, y, r: rr, b: bb, w: rr - x, h: bb - y }; };
  const spots = v ? [...v.querySelectorAll("svg.shop-art a rect[data-spot]")].map((e) => ({ id: e.getAttribute("data-spot"), href: e.closest("a").getAttribute("href"), box: r(e) })) : [];
  const room = window.RIG && RIG.shop && RIG.shop.room;
  const things = M && room ? Object.keys(room.things).map((id) => ({ id, box: map(room.things[id].rect), keys: room.things[id].key.map(map) })) : [];
  const labels = v ? [...v.querySelectorAll("[data-spot-label]")].map((l) => ({ id: l.getAttribute("data-spot-label"), box: r(l), t: l.textContent.trim(), fs: parseFloat(getComputedStyle(l).fontSize), lines: l.querySelector("[data-plate-sub]") ? 2 : 1 })) : [];
  const dock = document.querySelector(".dock"), lines = document.querySelector("[data-shop-lines]"), shop = document.querySelector("[data-shop]");
  return { spots, things, labels, dock: dock ? r(dock) : null, lines: lines ? r(lines) : null, shop: shop ? r(shop) : null, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
});
const over = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
const gap = (a, b) => Math.hypot(Math.max(0, a.x - b.r, b.x - a.r), Math.max(0, a.y - b.b, b.y - a.b));
// pixels off a screenshot
const L4 = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const pxs = (img, b, k = 1) => { const o = []; for (let y = Math.max(0, Math.round(b.y * k)); y < Math.min(img.h, Math.round(b.b * k)); y++) for (let x = Math.max(0, Math.round(b.x * k)); x < Math.min(img.w, Math.round(b.r * k)); x++) { const i = (y * img.w + x) * img.bpp; o.push([img.px[i], img.px[i + 1], img.px[i + 2]]); } return o; };
const avg = (a) => { const t = [0, 0, 0]; a.forEach((c) => { t[0] += c[0]; t[1] += c[1]; t[2] += c[2]; }); return t.map((v) => v / (a.length || 1)); };
const hitBox = (b1, b2) => b1.x < b2.r - 0.5 && b2.x < b1.r - 0.5 && b1.y < b2.b - 0.5 && b2.y < b1.b - 0.5;
// Every shop picture a page asks the network for, and each that has come
// in (watched from the browser's side, so nothing on the page can hide one).
const PICS = new WeakMap();
const picOf = (u) => { const m = /\/img\/(shop-[a-z]+\.webp)/.exec(u); return m ? "img/" + m[1] : null; };
function watchPics(page) {
  if (PICS.has(page)) return PICS.get(page);
  const w = { asked: [], done: new Set() };
  page.on("request", (r) => { const f = picOf(r.url()); if (f && w.asked.indexOf(f) === -1) w.asked.push(f); });
  page.on("requestfinished", (r) => { const f = picOf(r.url()); if (f) w.done.add(f); });
  PICS.set(page, w);
  return w;
}
// The picture the shop shows now: the file in the picture's own background,
// the one the sky asks for, and every picture the page has asked for.
const picNow = async (page) => {
  const p = await page.evaluate(() => {
    const a = document.querySelector('[data-view="shop"] svg.shop-art'), bg = a ? getComputedStyle(a).backgroundImage : "", sky = document.documentElement.getAttribute("data-sky");
    const m = /img\/(shop-[a-z]+\.webp)/.exec(bg);
    return { file: m ? "img/" + m[1] : null, sky, want: window.RIG && RIG.shop && RIG.shop.pictures ? RIG.shop.pictures[sky] : null };
  });
  p.asked = watchPics(page).asked.slice();
  return p;
};
// Wait until the sky's picture has come in, then a moment for it to be painted.
const picReady = async (page) => {
  const w = watchPics(page);
  for (let i = 0; i < 80; i++) {
    const want = await page.evaluate(() => { const s = document.documentElement.getAttribute("data-sky"); return window.RIG && RIG.shop && RIG.shop.pictures ? RIG.shop.pictures[s] : null; });
    if (want && w.done.has(want)) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(250);
};
// How far the white kayak stands off the plain wall: the screen with the
// picture against the same screen with the picture taken away (plates hidden).
const picLift = async (page) => {
  const box = await page.evaluate(() => { const a = document.querySelector('[data-view="shop"] svg.shop-art'); if (!a) return null; const m = a.getScreenCTM(); const x0 = m.a * 330 + m.e, y0 = m.d * 690 + m.f, x1 = m.a * 620 + m.e, y1 = m.d * 770 + m.f; return { x: Math.max(0, x0), y: Math.max(0, y0), width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) }; });
  if (!box) return 0;
  const quiet = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label],[data-view="shop"] [data-shop-going]{visibility:hidden!important}' });
  const on = decodePng(await page.screenshot({ clip: box }));
  const bare = await page.addStyleTag({ content: '[data-view="shop"] svg.shop-art{background-image:none!important}' });
  const off = decodePng(await page.screenshot({ clip: box }));
  await bare.evaluate((n) => n.remove()); await quiet.evaluate((n) => n.remove());
  return Math.abs(L4(avg(pxs(on, { x: 0, y: 0, r: on.w, b: on.h }))) - L4(avg(pxs(off, { x: 0, y: 0, r: off.w, b: off.h }))));
};
// The longest real pick: the longest plan name trips.js has (as lines() says
// it), on another day's line, and Get ready's own longer form.
const longest = (page) => page.evaluate(() => {
  const head = RIG.trips.plans.map((p) => String(p.name).replace(/ at /, ", ")).sort((a, b) => b.length - a.length)[0], L = RIG.shop.line;
  RIG.shop.line = function (k) {
    if (k === "today") return { head, line: "Tomorrow evening: Go, best 5:00 to 6:30 PM", lead: "Tomorrow evening: ", href: "#/trips", when: "This week", day: "2026-11-28" };
    if (k === "ready") return { head: "Get ready", line: "Next up: steelhead, Dec 1. You have the gear.", href: "#/trips" };
    return L.apply(this, arguments);
  };
  location.hash = "#/learn"; location.hash = "#/";
  return head;
});
// (fix round 2) The Today read's time window ("5:00 to 6:30 PM") and
// whether all of it shows: inside the read's own box and every box between
// them (a one-line read cut with a dot dot dot lays its end out past its
// box). lines: how many lines the read takes.
const timeShown = (page) => page.evaluate(() => {
  const rd = document.querySelector('[data-shop-line="today"] [data-line-text]');
  if (!rd) return { read: null, cut: ["no read"] };
  const text = rd.textContent, m = /\d{1,2}(?::\d\d)?(?: [AP]M)? to \d{1,2}(?::\d\d)? [AP]M|until \d{1,2}(?::\d\d)? [AP]M/.exec(text);
  if (!m) return { read: text, cut: ["no time window"] };
  const w = document.createTreeWalker(rd, NodeFilter.SHOW_TEXT);
  let n, pos = 0, start = null, end = null;
  while ((n = w.nextNode())) {
    if (!start && m.index < pos + n.data.length) start = [n, m.index - pos];
    if (start && m.index + m[0].length <= pos + n.data.length) { end = [n, m.index + m[0].length - pos]; break; }
    pos += n.data.length;
  }
  const r = document.createRange(); r.setStart(start[0], start[1]); r.setEnd(end[0], end[1]);
  const t = r.getBoundingClientRect(), cut = [];
  for (let e = start[0].parentElement; e && e !== rd.parentElement; e = e.parentElement) {
    const b = e.getBoundingClientRect();
    if (t.left < b.left - 0.5 || t.right > b.right + 0.5 || t.top < b.top - 0.5 || t.bottom > b.bottom + 0.5) cut.push((e.className || e.tagName) + " to " + Math.round(b.right) + ", the time to " + Math.round(t.right));
  }
  return { read: text, time: m[0], cut, lines: Math.round(rd.getBoundingClientRect().height / (parseFloat(getComputedStyle(rd).lineHeight) || 19)) };
});
// (fix round 3) Today's read as it shows: the words drawn (a word that has
// stepped down is not drawn; the day's short name is), which of its boxes
// are cut short, and its step. A box is cut short when its words reach past
// it by any amount (a box a sliver short draws its dot dot dot), when it
// reaches past the read, or when the read has a line past its clamp.
const readNow = (page) => page.evaluate(() => {
  const rd = document.querySelector('[data-shop-line="today"] [data-line-text]');
  if (!rd) return { shown: "", cut: ["no read"] };
  let shown = "";
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) shown += c.data;
      else if (c.nodeType === 1 && getComputedStyle(c).display !== "none") {
        const b = getComputedStyle(c, "::before").content;
        if (b && b !== "none" && b !== "normal") shown += b.replace(/^["']|["']$/g, "");
        walk(c);
      }
    }
  };
  walk(rd);
  const row = rd.getBoundingClientRect(), cut = [];
  if (rd.scrollHeight > rd.clientHeight + 1) cut.push("the read, a line past its clamp");
  for (const e of [rd, ...rd.querySelectorAll("*")]) {
    const b = e.getBoundingClientRect();
    if (!b.width) continue;
    const r = document.createRange(); r.selectNodeContents(e);
    if (!r.getClientRects().length) continue;
    const t = r.getBoundingClientRect();
    if (t.right > b.right + 0.005 || t.left < b.left - 0.005 || b.right > row.right + 0.005) cut.push((e.className || e.tagName) + " words " + t.left.toFixed(2) + " to " + t.right.toFixed(2) + " in " + b.left.toFixed(2) + " to " + b.right.toFixed(2));
  }
  return { line: rd.textContent, shown: shown.replace(/\s+/g, " ").trim(), cut, step: rd.getAttribute("data-read-step") };
});
// Today's line as given (the rest as they are), drawn again.
const readAs = async (page, v) => {
  await page.evaluate((v) => {
    if (!window.__shopLine) window.__shopLine = RIG.shop.line;
    const L = window.__shopLine;
    RIG.shop.line = function (k) { return k === "today" ? Object.assign({ href: "#/trips" }, v) : L.apply(this, arguments); };
    location.hash = "#/learn"; location.hash = "#/";
  }, v);
  await page.waitForFunction((t) => { const e = document.querySelector('[data-shop-line="today"] [data-line-text]'); return e && e.textContent === t; }, v.line);
  await page.waitForTimeout(150);
};
// A river pick with no gauge reading for its day: read.js says "No river
// reading yet, " then its hours (read.js, a river trip with flow unknown).
// Today's own and another day's, the hours across noon too, and a Go across
// noon tomorrow. day: the day's words must show (null: none to show, or
// shown whole where its short name fits).
const NOREAD = [
  { name: "today, no river reading", v: { head: "Steelhead, Tokul Creek", line: "No river reading yet, best 5:00 to 6:30 PM", lead: "", when: "Today", day: "2026-11-27" }, say: /^No (river )?reading/, day: null },
  { name: "today, no river reading, across noon", v: { head: "Steelhead, Tokul Creek", line: "No river reading yet, 10:30 AM to 12:30 PM", lead: "", when: "Today", day: "2026-11-27" }, say: /^No (river )?reading/, day: null },
  { name: "Wednesday, no river reading", v: { head: "Steelhead, Tokul Creek", line: "Wednesday evening, No river reading yet, best 5:00 to 6:30 PM", lead: "Wednesday evening, ", when: "This week", day: "2026-12-02" }, say: /No (river )?reading/, day: /^Wed/ },
  { name: "tomorrow, Go across noon", v: { head: "Squid, Redondo", line: "Tomorrow morning, Go, best 10:30 AM to 12:30 PM", lead: "Tomorrow morning, ", when: "This week", day: "2026-11-28" }, say: /\bGo\b/, day: /^(Tomorrow|Sat)\b/ },
  { name: "Wednesday, no river reading, across noon", v: { head: "Steelhead, Tokul Creek", line: "Wednesday afternoon, No river reading yet, best 10:30 AM to 12:30 PM", lead: "Wednesday afternoon, ", when: "This week", day: "2026-12-02" }, say: /No (river )?reading/, day: null }
];
// A trip in progress on this phone: two cards in it (rig.trip.v1).
const tripGoing = (ctx) => ctx.addInitScript(() => { try { localStorage.setItem("rig.trip.v1", JSON.stringify({ cards: ["squid-gear", "squid-regs"] })); } catch (e) { /* none */ } });
// The crew server, stubbed, behind the real crew.js: state answers with the
// trips the test says the server has now. Anything else asked of Supabase is
// listed in calls.other (the test wants it empty).
const COACH = { id: "u-coach", name: "Coach" }, CREWROW = { id: "c1", name: "ZZTEST crew", role: "owner" };
const SESSION = { token: "tok-123", refresh: "ref-123", at: Date.now() + 36e5, userId: "u-coach" };
async function crewServer(ctx, trips) {
  const calls = { state: 0, fn: [], other: [] };
  const answer = (r, status, body) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  // (the lakes and rules feeds are the forecast's, faked by fake(): left to it)
  await ctx.route(/geigvuysptjvvqanumld\.supabase\.co/, (r) => { if (/castai-(waters|rules)/.test(r.request().url())) return r.fallback(); calls.other.push(r.request().method() + " " + r.request().url()); return answer(r, 404, { error: "not stubbed" }); });
  await ctx.route(/functions\/v1\/castai-crew/, (r) => {
    const b = JSON.parse(r.request().postData() || "{}");
    calls.fn.push(b.action);
    if (b.action === "state") { calls.state++; return answer(r, 200, { me: COACH, crew: CREWROW, members: [{ id: "u-coach", name: "Coach", role: "owner", alerts: false, signIn: "code" }], trips: trips(), sms: true }); }
    if (b.action === "hello") return answer(r, 200, { ok: true, sms: true, vapidKey: "BKey" });
    return answer(r, 200, { ok: true });
  });
  return calls;
}
// Signed in on this phone, with the crew's state as it was last saved.
const signedIn = (ctx, savedTrips) => ctx.addInitScript(([ses, saved]) => {
  if (sessionStorage.getItem("seeded")) return;
  localStorage.setItem("rig.session.v1", JSON.stringify(ses));
  localStorage.setItem("rig.crew.v1", JSON.stringify(saved));
  sessionStorage.setItem("seeded", "1");
}, [SESSION, { me: COACH, crew: CREWROW, members: [], trips: savedTrips, sms: true, at: NOW.getTime() - 6e5 }]);
// A point a thumb can press on a thing itself: inside its own rect in the
// picture, where nothing lies on top of its tap (not a plate, not the chip).
const onThing = (page, id) => page.evaluate((id) => {
  const e = document.querySelector('[data-view="shop"] svg.shop-art rect[data-spot="' + id + '"]'), room = window.RIG && RIG.shop && RIG.shop.room;
  if (!e || !room) return null;
  const M = e.ownerSVGElement.getScreenCTM(), q = room.things[id].rect;
  const u = { x: Math.max(0, M.a * q[0] + M.e), y: Math.max(0, M.d * q[1] + M.f), r: Math.min(innerWidth, M.a * q[2] + M.e), b: Math.min(innerHeight, M.d * q[3] + M.f) };
  for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
    const x = u.x + (u.r - u.x) * fx, y = u.y + (u.b - u.y) * fy;
    if (document.elementFromPoint(x, y) === e) return { x, y, el: "its picture" };
  }
  return null;
}, id);

try {
  browser = await chromium.launch();

  // ---- the shop is the first screen ----------------------------------------
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"]', { timeout: 8000 }).catch(() => {});
    const s = await page.evaluate(() => {
      const v = document.querySelector('[data-view="shop"]'), pics = v ? v.querySelectorAll("[data-shop] svg.shop-art") : [];
      const groups = v ? [...v.querySelectorAll("svg.shop-art a rect[data-spot]")].map((g) => {
        const a = g.closest("a");
        return { id: g.getAttribute("data-spot"), href: a && (a.getAttribute("href") || a.getAttribute("xlink:href")), w: g.getBoundingClientRect().width };
      }) : [];
      // (the plate's own name: Task 5 may put a short second line under it)
      const labels = v ? [...v.querySelectorAll("[data-spot-label]")].map((l) => ({ id: l.getAttribute("data-spot-label"), text: [...l.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim(), href: l.getAttribute("href"), tag: l.tagName,
        vis: !!(l.offsetWidth && l.offsetHeight) && getComputedStyle(l).visibility !== "hidden" })) : [];
      return { view: !!v, pics: pics.length, groups, labels, spots: RIG.shop && RIG.shop.spots };
    });
    ok(s.view, "the bare address opens the shop ([data-view=shop])", s);
    ok(s.pics === 1, "the shop is one picture", s.pics);
    ok(s.groups.length === 6 && SPOTS.every((id) => s.groups.some((g) => g.id === id && g.href === WANT[id][1] && g.w > 20)),
      "six tap areas on the picture, each a link to its place: kayaks Trips, rods Learn, board Crew, pegboard Gear, chest Catches, calendar Seasons", s.groups);
    ok(s.labels.length === 6 && SPOTS.every((id) => s.labels.some((l) => l.id === id && l.text === WANT[id][0] && l.href === WANT[id][1] && l.tag === "A" && l.vis)),
      "each spot has its visible label, a link with the same place", s.labels);
    ok(Array.isArray(s.spots) && s.spots.length === 6 && SPOTS.every((id) => s.spots.some((x) => x.id === id && x.label === WANT[id][0] && x.href === WANT[id][1])),
      "RIG.shop.spots lists the six with label and href", s.spots);
    await page.goto(base + "#/", { waitUntil: "load" });
    ok(await page.locator('[data-view="shop"]').count() === 1, "#/ is the shop too");
    await page.goto(base + "#/trips", { waitUntil: "load" });
    await page.waitForSelector('[data-view="trips"] [data-call]', { timeout: 8000 }).catch(() => {});
    ok(await page.locator('[data-view="trips"] [data-call]').count() === 1 && await page.locator('[data-view="shop"]').count() === 0, "Hot Trips stays at #/trips");
    ok(!errors.length, "no page errors opening the shop", errors);
    await ctx.close();
  }

  // ---- the shop is a picture: Coach's garage, painted, for the sky ---------
  // Noon on 11/27 under a grey forecast: one sky from first paint to the
  // forecast landing, so one picture. Only that one is asked for; it is
  // really painted; none of the old drawn room is left.
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await picReady(page);
    const p = await picNow(page);
    ok(!!p.sky && !!p.want && p.file === p.want, "the shop is a picture: under the " + p.sky + " sky it shows " + p.want + " (" + p.file + ")", p);
    ok(p.asked.length === 1 && p.asked[0] === p.want, "on the first open only that sky's picture is asked for (" + p.asked.join(", ") + ")", p.asked);
    const lift = await picLift(page);
    ok(lift >= 20, "and it is painted: the white kayak stands " + lift.toFixed(1) + " off the plain wall it sits on without the picture", lift);
    const old = await page.evaluate(() => {
      const v = document.querySelector('[data-view="shop"]');
      return [...v.querySelectorAll(".sh-wall,.sh-door,.sh-k1,.sh-k2,.sh-deck,.sh-chest,.sh-chlid,.sh-peg,.sh-pegf,.sh-rack,.sh-blank,.sh-reel,.sh-cork,.sh-mat,.sh-bulb,.sh-strip,.sh-cone,.sh-wet,.sh-header,.sh-floor,.sh-paper,.sh-caltext," +
        "[data-kayak],[data-rod],[data-prop],[data-pin],[data-pin-card],[data-month],[data-lamp],[data-shop-light],svg text,svg image")].map((e) => (e.getAttribute("class") || "") + " " + e.tagName);
    });
    ok(!old.length, "none of the old drawn room is there: no walls, door, kayaks, rack, rods, chest, pegboard, mat, lamps, strips, rain, calendar words or pin", old.slice(0, 8));
    const words = await page.evaluate(() => document.querySelector('[data-view="shop"] [data-shop]').textContent);
    ok(!/Shimano|Scimitar|Abu|Garcia|Black Max|Valor|Ascend|Ryobi|Yeti|YETI|GRANDE|TORTILLA|jersey/i.test(words), "no brand, model or jersey words on the shop", words);
    ok(!errors.length, "no page errors showing the picture", errors);
    await ctx.close();
  }

  // ---- sky swap without repaint: night to golden and back -----------------
  // The sky engine's flag changes the picture (CSS): the same svg and the
  // same plates stay, nothing is painted again, and the golden picture is
  // asked for only when its sky comes.
  {
    const { ctx, page, errors } = await open({ now: NIGHT_AT });
    await ctx.addInitScript(() => {
      window.__paints = 0;
      const R = (window.RIG = window.RIG || {}); let s;
      Object.defineProperty(R, "shop", { configurable: true, get() { return s; }, set(v) { if (v && v.paint) { const p = v.paint; v.paint = function () { window.__paints++; return p.apply(this, arguments); }; } s = v; } });
    });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => document.documentElement.getAttribute("data-sky") === "night", null, { timeout: 8000 }).catch(() => {});
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await picReady(page);
    await page.evaluate(() => { window.__pic = document.querySelector('[data-view="shop"] svg.shop-art'); window.__plate = document.querySelector('[data-view="shop"] [data-spot-label="kayaks"]'); window.__p0 = window.__paints; });
    const n0 = await picNow(page), l0 = await picLift(page);
    ok(n0.sky === "night" && n0.file === "img/shop-night.webp" && n0.asked.join() === "img/shop-night.webp", "10 PM: the night picture, and only it asked for", n0);
    const turn = async (id) => {
      await page.evaluate((i) => { const p = RIG.sky.palettes[i]; RIG.sky.resolve = () => ({ id: i, forced: false, p, skyName: p.name }); }, id);
      await page.click(".dock [data-skymode]");
      await page.waitForFunction((i) => document.documentElement.getAttribute("data-sky") === i, id, { timeout: 5000 }).catch(() => {});
      await picReady(page);
      return page.evaluate(() => ({ same: document.querySelector('[data-view="shop"] svg.shop-art') === window.__pic, plate: document.querySelector('[data-view="shop"] [data-spot-label="kayaks"]') === window.__plate,
        paints: window.__paints - window.__p0, hash: location.hash }));
    };
    const g = await turn("golden"), n1 = await picNow(page), l1 = await picLift(page);
    ok(n1.sky === "golden" && n1.file === "img/shop-golden.webp" && n1.asked.indexOf("img/shop-golden.webp") !== -1, "the sky turns golden: the golden picture shows, asked for only now (" + n1.asked.join(", ") + ")", n1);
    ok(g.same && g.plate && g.paints === 0 && (g.hash === "" || g.hash === "#/"), "and nothing is painted again: the same svg, the same plates, no paint (" + g.paints + ")", g);
    const b = await turn("night"), n2 = await picNow(page), l2 = await picLift(page);
    ok(n2.sky === "night" && n2.file === "img/shop-night.webp" && b.same && b.plate && b.paints === 0, "and back to night: the night picture again on the same svg, no paint", [n2, b]);
    ok(Math.abs(l1 - l0) >= 8 && Math.abs(l2 - l0) <= 4, "the painted pixels follow (white kayak off the wall: night " + l0.toFixed(1) + ", golden " + l1.toFixed(1) + ", night again " + l2.toFixed(1) + ")", [l0, l1, l2]);
    ok(!errors.length, "no page errors swapping the sky", errors);
    await ctx.close();
  }

  // ---- the three lines -----------------------------------------------------
  {
    const { ctx, page, errors } = await open();
    await page.goto(base + "#/trips", { waitUntil: "load" });
    await page.waitForSelector("[data-call] [data-call-go]");
    const callHref = await page.getAttribute("[data-call] [data-call-go]", "href");
    await page.evaluate(() => { location.hash = "#/"; });
    await page.waitForSelector('[data-shop-lines] [data-shop-line="today"]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    const r = await rows(page);
    const want = await page.evaluate(() => {
      const c = RIG.trips.cached(), n = new Date();
      const L = RIG.shop.lines({ today: "2026-11-27", nowHour: n.getHours() + n.getMinutes() / 60, wx: c.wx, tides: c.tides, flow: c.flow, waters: c.waters, saved: c, seen: [] });
      const run = RIG.trips.runs["steelhead-tokul"], need = run.gear.filter((g) => g.s === "need" || g.s === "check").length;
      return { L, need, names: RIG.shop.learnFirst().map((x) => x.name) };
    });
    ok(r.map((x) => x.k).join(",") === "today,learn,ready", "three rows in order: Today, Learn, Get ready", r);
    const t = r.find((x) => x.k === "today"), l = r.find((x) => x.k === "learn"), g = r.find((x) => x.k === "ready");
    ok(t && t.head === want.L.today.head && t.line === want.L.today.line && t.href === want.L.today.href, "Today is lines().today over the forecast Hot Trips draws from", [t, want.L.today]);
    ok(t && t.href === callHref, "Today names the same trip as Hot Trips' call", [t && t.href, callHref]);
    ok(l && want.names.indexOf(l.line) !== -1 && l.line === want.L.learn.line && l.href === want.L.learn.href, "Learn is the day's pick from Learn these first", [l, want.L.learn]);
    ok(g && g.line === "Steelhead, Dec 1: " + want.need + " things" && g.href === "#/trips/~steelhead-tokul/gear", "Get ready: Task 2's fixture day, steelhead opens Dec 1", [g, want.need]);
    ok(r.every((x) => /^(Today|This week|Learn|Get ready)/.test(x.text)), "each row says which line it is", r.map((x) => x.text));
    // Today's eyebrow: "Today" only over a pick for today. On 11/27 at noon
    // the week's best is another day (Task 2's fixture), so it says This week.
    const when = await page.evaluate(() => { const e = document.querySelector('[data-shop-line="today"] [data-line-when]'); return e ? e.textContent.trim() : null; });
    ok(want.L.today.day && want.L.today.day !== "2026-11-27" && when === "This week" && when === want.L.today.when,
      "Today's row over a pick for " + want.L.today.day + ": its eyebrow reads This week, not Today", [when, want.L.today.day, want.L.today.when]);
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ now: JAN, days: JAN_DAYS });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-shop-lines] [data-shop-line="learn"]');
    const r = await rows(page);
    ok(r.length === 2 && !r.some((x) => x.k === "ready") && r[0].k === "today" && r[1].k === "learn", "no season within 30 days (Jan 15): no Get ready row", r);
    await ctx.close();
  }

  // ---- Today while the forecast loads, and offline -------------------------
  {
    // The weather never answers until we say so.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    let release; const gate = new Promise((r) => { release = r; });
    await ctx.route(/api\.open-meteo\.com/, async (route) => { await gate; await route.fallback(); });
    // every paint of the picture is counted (round 3: a stray paint while
    // the lines fill replaces every plate, so focus and a held press are lost)
    await ctx.addInitScript(() => {
      window.__paints = 0;
      const R = (window.RIG = window.RIG || {});
      let s;
      Object.defineProperty(R, "shop", { configurable: true, get() { return s; }, set(v) { if (v && v.paint) { const p = v.paint; v.paint = function () { window.__paints++; return p.apply(this, arguments); }; } s = v; } });
    });
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const at0 = await page.evaluate(() => ({ labels: document.querySelectorAll("[data-spot-label]").length,
      today: (document.querySelector('[data-shop-line="today"]') || {}).textContent || "" }));
    ok(at0.labels === 6 && /Checking the water/.test(at0.today), "no forecast yet: the shop and its six labels draw at once, Today says it is checking", at0);
    await page.waitForTimeout(400);
    const paintState = () => page.evaluate(() => { const el = document.querySelector("[data-shop]"); return { paints: window.__paints, painted: el.getAttribute("data-painted"), box: el.clientWidth + "x" + el.clientHeight, focus: document.activeElement.getAttribute("data-spot-label") || document.activeElement.tagName }; });
    const p0 = await paintState();
    ok(p0.painted === p0.box, "the picture records the box it was painted for (" + p0.painted + " for " + p0.box + "), so a same-size check never repaints it", p0);
    // a keyboard user is on the Seasons plate when the forecast lands
    await page.focus('[data-view="shop"] [data-spot-label="calendar"]');
    release();
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
    const p1 = await paintState();
    ok(p1.box === p0.box && p1.paints === p0.paints, "the forecast landing at the same size does not repaint the picture (" + p0.paints + " paints, then " + p1.paints + ")", [p0, p1]);
    ok(p1.focus === "calendar", "and focus on the Seasons plate stays there when the forecast lands (" + p1.focus + ")", p1);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.waitForTimeout(200);
    const p2 = await paintState();
    ok(p2.paints === p1.paints && p2.focus === "calendar", "a resize event that changes nothing repaints nothing (" + p2.paints + " paints)", p2);
    const at1 = await rows(page);
    ok(at1[0] && at1[0].k === "today" && at1[0].head !== "Today" && !/Checking/.test(at1[0].text), "then it fills when the forecast lands", at1[0]);
    ok(!errors.length, "no page errors while loading", errors);
    await ctx.close();
  }
  {
    // Offline with nothing saved: never "Checking" forever.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await ctx.route(/open-meteo|tidesandcurrents|water\.noaa|castai-/, (r) => r.abort());
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => !/Checking/.test((document.querySelector('[data-shop-line="today"]') || {}).textContent || "Checking"), null, { timeout: 12000 }).catch(() => {});
    const r = await rows(page);
    ok(r[0] && r[0].k === "today" && !/Checking/.test(r[0].text) && r[0].text.length > 5 && r[0].text.length < 60 && r[0].href === "#/trips",
      "offline with nothing saved: Today says something true and short, not checking forever", r[0]);
    ok(await page.locator("[data-spot-label]").count() === 6, "and the shop still stands");
    // The fallback follows the line's loading state, not its words: with
    // Task 2's "Checking" said another way, offline still says something true.
    await page.evaluate(() => {
      const real = RIG.shop.line;
      RIG.shop.line = (k, o) => { const v = real(k, o); return k === "today" && v && v.line === "Checking the water" ? Object.assign({}, v, { line: "Looking at the water" }) : v; };
      location.hash = "#/learn"; location.hash = "#/";
    });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="today"]');
    await page.waitForFunction(() => !/Looking|Checking/.test((document.querySelector('[data-shop-line="today"]') || {}).textContent || "Looking"), null, { timeout: 8000 }).catch(() => {});
    const r2 = await rows(page);
    ok(r2[0] && !/Looking|Checking/.test(r2[0].text) && r2[0].line === r[0].line, "the offline line follows the loading state, not Task 2's words for it", [r[0], r2[0]]);
    ok(!errors.length, "no page errors offline", errors);
    await ctx.close();
  }
  {
    // Offline with yesterday's forecast saved: the last saved read.
    const { ctx, page } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 12000 }).catch(() => {});
    const before = await rows(page);
    // the saved copy is older than three hours now, and the network is gone
    await page.evaluate(() => { const c = JSON.parse(localStorage.getItem("rig.wx.v1")); c.at -= 4 * 3600e3; localStorage.setItem("rig.wx.v1", JSON.stringify(c)); });
    await ctx.route(/open-meteo|tidesandcurrents|water\.noaa/, (r) => r.abort());
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector('[data-shop-lines] [data-shop-line="today"]');
    await page.waitForTimeout(2500);
    const after = await rows(page);
    ok(after[0] && before[0] && after[0].head === before[0].head && after[0].head !== "Today" && !/Checking/.test(after[0].text), "offline with a saved forecast: Today shows the last saved read", [before[0], after[0]]);
    await ctx.close();
  }

  // ---- one line throwing hides only that line; shop.js missing ------------
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-shop-line="ready"]');
    await page.evaluate(() => { RIG.trips.season = () => { throw new Error("season broke"); }; location.hash = "#/learn"; location.hash = "#/"; });
    await page.waitForSelector('[data-view="shop"] [data-shop-lines]');
    let r = await rows(page);
    ok(r.map((x) => x.k).join(",") === "today,learn" && await page.locator("[data-spot-label]").count() === 6, "Get ready throws: only that line is hidden, the shop and the other two stand", r);
    await page.evaluate(() => { Object.defineProperty(RIG.library, "firstKnots", { get() { throw new Error("library broke"); }, configurable: true }); location.hash = "#/learn/knots"; location.hash = "#/"; });
    await page.waitForSelector('[data-view="shop"] [data-shop-lines]');
    r = await rows(page);
    ok(r.some((x) => x.k === "today") && !r.some((x) => x.k === "learn"), "Learn throws: only Learn is hidden", r);
    ok(errors.every((e) => !/season broke|library broke/.test(e)), "the throws are caught, not page errors", errors);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open();
    await ctx.route(/\/rigs\/shop\.js/, (r) => r.abort());
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"]', { timeout: 8000 }).catch(() => {});
    const s = await page.evaluate(() => ({ view: !!document.querySelector('[data-view="shop"]'),
      labels: [...document.querySelectorAll("[data-spot-label]")].map((l) => [l.getAttribute("data-spot-label"), l.textContent.trim(), l.getAttribute("href")]),
      today: (document.querySelector('[data-shop-line="today"]') || {}).textContent || "" }));
    ok(s.view && s.labels.length === 6 && s.labels.every(([id, t, h]) => WANT[id] && WANT[id][0] === t && WANT[id][1] === h) && s.today, "shop.js missing: the first screen still stands with its six ways in and Today", s);
    ok(/^This week/.test(s.today) && !/week.*week/i.test(s.today), "and Today says This week once, not twice (" + s.today + ")", s.today);
    ok(!errors.length, "no page errors without shop.js", errors);
    await ctx.close();
  }

  // ---- tap areas and labels at 320x568, 360, 390x664, 390x844, 768 and 1280 ----
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(150);
    const b = await boxes(page), tag = vp.width + "x" + vp.height;
    ok(b.spots.length === 6 && b.spots.every((s) => s.box.w >= 44 - 0.01 && s.box.h >= 44 - 0.01), tag + ": every tap area is at least 44 by 44", b.spots.map((s) => s.id + " " + s.box.w.toFixed(1) + "x" + s.box.h.toFixed(1)));
    const share = [];
    for (let i = 0; i < b.spots.length; i++) for (let j = i + 1; j < b.spots.length; j++) if (over(b.spots[i].box, b.spots[j].box)) share.push(b.spots[i].id + "/" + b.spots[j].id);
    ok(!share.length, tag + ": no two tap areas share ground", share);
    // (at most 2 px of a thing's edge may go to a neighbour's thumb square: at 320 wide the corkboard and the calendar have 43 px between the bows and the pegboard)
    const hold = b.things.filter((t) => { const s = b.spots.find((x) => x.id === t.id); return !s || s.box.x > t.box.x + 2.5 || s.box.y > t.box.y + 2.5 || s.box.r < t.box.r - 2.5 || s.box.b < t.box.b - 2.5; }).map((t) => t.id);
    ok(b.things.length === 6 && !hold.length, tag + ": each tap area holds its thing in the picture (all but 2 px of an edge at most)", hold);
    // the six things in full view: under the dock, over the card, inside the screen
    const hid = b.things.filter((t) => t.box.y < b.dock.b - 0.5 || t.box.b > b.lines.y + 0.5 || t.box.x < -0.5 || t.box.r > b.vw + 0.5).map((t) => t.id + " " + [t.box.x, t.box.y, t.box.r, t.box.b].map(Math.round).join(","));
    ok(!hid.length, tag + ": the six things are in full view, between the dock and the card", hid);
    const clash = [];
    for (let i = 0; i < b.labels.length; i++) for (let j = i + 1; j < b.labels.length; j++) if (over(b.labels[i].box, b.labels[j].box)) clash.push(b.labels[i].id + "/" + b.labels[j].id);
    ok(b.labels.length === 6 && !clash.length, tag + ": no label covers another", clash);
    ok(b.labels.every((l) => l.box.y >= b.dock.b && l.box.b <= b.lines.y && l.box.x >= 0 && l.box.r <= b.vw), tag + ": every label is in plain view, under the dock and over the lines", b.labels.map((l) => l.id + " " + Math.round(l.box.y) + "-" + Math.round(l.box.b)));
    // each label by its own thing: within 16 px of it and nearer it than any other thing
    const far = b.labels.filter((l) => { const own = b.things.find((t) => t.id === l.id); if (!own) return true; const d = gap(l.box, own.box); return d > 16 || b.things.some((t) => t.id !== l.id && gap(l.box, t.box) < d); })
      .map((l) => l.id + " " + b.things.map((t) => t.id + ":" + Math.round(gap(l.box, t.box))).join(" "));
    ok(!far.length, tag + ": each label sits by its own thing, nearer it than any other", far);
    // and never on a key shape: the hulls, the chest's face, the calendar sheet, the corkboard face, the pegboard face, the reels
    const onKey = [];
    b.labels.forEach((l) => b.things.forEach((t) => t.keys.forEach((k) => { if (over(l.box, k)) onKey.push(l.id + " on the " + t.id); })));
    ok(!onKey.length, tag + ": no label lies on a thing's key shape", onKey);
    // (Task 5: the Catches and Gear plates may carry a second short line)
    ok(b.labels.every((l) => l.fs >= 10 && l.fs <= 12 && l.box.h <= 22 * l.lines), tag + ": the plates are small: 10 to 12 px type, no taller than 22 a line", b.labels.map((l) => l.id + " " + l.fs + "px " + Math.round(l.box.h) + (l.lines > 1 ? " (2 lines)" : "")));
    // the keyboard walks the labels the way the eye reads the picture: top to bottom, left to right
    const order = await page.evaluate(() => {
      const ls = [...document.querySelectorAll('[data-view="shop"] [data-spot-label]')].map((l) => { const b = l.getBoundingClientRect(); return { id: l.getAttribute("data-spot-label"), x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height }; });
      const read = ls.slice().sort((a, b) => (Math.abs(a.y - b.y) < a.h ? a.x - b.x : a.y - b.y));
      return { dom: ls.map((l) => l.id), read: read.map((l) => l.id) };
    });
    ok(order.dom.join() === order.read.join(), tag + ": the keyboard order follows the picture (" + order.dom.join(", ") + ")", order);
    ok(b.lines.b <= b.vh, tag + ": the three lines are inside the first screen", [b.lines, b.vh]);
    ok(b.sw <= b.vw, tag + ": nothing runs off the side", b.sw);
    // the dock still holds the four tabs and the sky button, none cut
    const dock = await page.evaluate(() => [...document.querySelectorAll(".dock [data-tab], .dock [data-skymode], .dock [data-home]")].map((e) => ({ t: e.textContent.trim(), cut: e.scrollWidth > e.clientWidth + 1, w: e.getBoundingClientRect().width })));
    ok(dock.length === 6 && dock.every((d) => !d.cut && d.w >= 44), tag + ": the dock fits: home, four tabs, the sky, none cut, each at least 44 wide (" + dock.map((d) => (d.t || "home") + " " + d.w.toFixed(1)).join(", ") + ")", dock);
    ok(!errors.length, tag + ": no page errors", errors);
    await ctx.close();
  }

  // ---- each thing opens its own place wherever it shows, at every size ------
  // Sampled every 3 px over each thing's own rect in the picture: what takes
  // a tap there must be its own tap area or its own plate, never a
  // neighbour's. Then a thumb's square for each way in: every 2 px of the
  // screen is asked what a tap there opens; for each, the largest square
  // whose every point opens its place (the thing or its plate) is at least 44.
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(150);
    const tag = vp.width + "x" + vp.height;
    const o = await page.evaluate(() => {
      const art = document.querySelector('[data-view="shop"] svg.shop-art'), M = art.getScreenCTM(), room = RIG.shop.room, out = {};
      const owner = (e) => { if (!e) return "none"; const l = e.closest("[data-spot-label]"); if (l) return "label:" + l.getAttribute("data-spot-label"); const r = e.closest("svg.shop-art a") && e.closest("svg.shop-art a").querySelector("[data-spot]"); if (r) return r.getAttribute("data-spot"); if (e.closest("[data-shop-going]")) return "trip chip"; if (e.closest(".dock")) return "dock"; if (e.closest("[data-shop-lines]")) return "lines"; return "nothing"; };
      Object.keys(room.things).forEach((id) => {
        const q = room.things[id].rect, u = { x: M.a * q[0] + M.e, y: M.d * q[1] + M.f, r: M.a * q[2] + M.e, b: M.d * q[3] + M.f }, r = { n: 0, lost: {} };
        // (its outermost 2.5 px left out: a thumb square next door may take up to 2 px of an edge)
        for (let y = Math.max(0, Math.ceil(u.y) + 2.5); y < Math.min(innerHeight, u.b - 2.5); y += 3) for (let x = Math.max(0, Math.ceil(u.x) + 2.5); x < Math.min(innerWidth, u.r - 2.5); x += 3) {
          r.n++; const t = owner(document.elementFromPoint(x, y)); if (t !== id && t !== "label:" + id) r.lost[t] = (r.lost[t] || 0) + 1;
        }
        out[id] = r;
      });
      return out;
    });
    const bad = SPOTS.filter((id) => { const r = o[id]; return !r || r.n < 20 || Object.keys(r.lost).length; });
    ok(!bad.length, tag + ": every thing opens its own place wherever it shows (" + SPOTS.map((id) => id + " " + (o[id] ? o[id].n : 0) + " points" + (o[id] && Object.keys(o[id].lost).length ? " lost to " + JSON.stringify(o[id].lost) : "")).join(", ") + ")", o);
    const sq = await page.evaluate((HREF) => {
      const step = 2, W = Math.ceil(innerWidth / step), H = Math.ceil(innerHeight / step), out = {};
      const key = (e) => { const a = e && e.closest("a"); return a ? (a.getAttribute("href") || a.getAttribute("xlink:href")) + (a.closest("svg") || a.matches("[data-spot-label]") ? "@shop" : "") : ""; };
      const map = [];
      for (let j = 0; j < H; j++) { const row = []; for (let i = 0; i < W; i++) row.push(key(document.elementFromPoint(i * step + 1, j * step + 1))); map.push(row); }
      for (const [id, href] of Object.entries(HREF)) {
        const want = href + "@shop"; let best = 0, prev = new Array(W).fill(0);
        for (let j = 0; j < H; j++) { const cur = new Array(W).fill(0); for (let i = 0; i < W; i++) if (map[j][i] === want) { cur[i] = 1 + (i ? Math.min(prev[i], cur[i - 1], prev[i - 1]) : 0); if (cur[i] > best) best = cur[i]; } prev = cur; }
        out[id] = best * step;
      }
      return out;
    }, Object.fromEntries(SPOTS.map((id) => [id, WANT[id][1]])));
    ok(SPOTS.every((id) => sq[id] >= 44), tag + ": each way in has a thumb's square: the largest square that opens it, thing or plate, is at least 44 px (" + SPOTS.map((id) => id + " " + sq[id]).join(", ") + ")", sq);
    // the Seasons plate sits under the calendar, never off toward Trips
    const cal = await page.evaluate(() => { const M = document.querySelector('[data-view="shop"] svg.shop-art').getScreenCTM(), q = RIG.shop.room.things.calendar.rect, p = document.querySelector('[data-view="shop"] [data-spot-label="calendar"]').getBoundingClientRect();
      return { sheet: { x: M.a * q[0] + M.e, r: M.a * q[2] + M.e, b: M.d * q[3] + M.f }, plate: { x: p.left, r: p.right, y: p.top } }; });
    const pcx = (cal.plate.x + cal.plate.r) / 2;
    ok(pcx >= cal.sheet.x && pcx <= cal.sheet.r && cal.plate.y >= cal.sheet.b - 1, tag + ": the Seasons plate sits under the calendar (plate centre " + Math.round(pcx) + ", calendar " + Math.round(cal.sheet.x) + " to " + Math.round(cal.sheet.r) + ")", cal);
    ok(!errors.length, tag + ": no page errors tapping the things", errors);
    await ctx.close();
  }
  // ---- round 3: the longest real pick still leaves the shop and its three
  // lines one screen. Today's head is the longest plan name trips.js has
  // (titleName'd, as lines() says it), on another day's line, and Get ready
  // is readyLine's own longer form ----
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 390, height: 664 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="today"]');
    const longest = await page.evaluate(() => {
      const head = RIG.trips.plans.map((p) => String(p.name).replace(/ at /, ", ")).sort((a, b) => b.length - a.length)[0];
      const L = RIG.shop.line;
      RIG.shop.line = function (k) {
        if (k === "today") return { head, line: "Tomorrow evening: Go, best 5:00 to 6:30 PM", href: "#/trips", when: "This week", day: "2026-11-28" };
        if (k === "ready") return { head: "Get ready", line: "Next up: steelhead, Dec 1. You have the gear.", href: "#/trips" };
        return L.apply(this, arguments);
      };
      location.hash = "#/learn"; location.hash = "#/";
      return head;
    });
    await page.waitForFunction((h) => { const e = document.querySelector('[data-shop-line="today"] [data-line-head]'); return e && e.textContent === h; }, longest);
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => ({ vh: innerHeight, sh: document.documentElement.scrollHeight, sy: scrollY,
      rows: [...document.querySelectorAll("[data-shop-line]")].map((e) => { const b = e.getBoundingClientRect(); return { k: e.getAttribute("data-shop-line"), top: Math.round(b.top), bottom: Math.round(b.bottom) }; }),
      head: (() => { const e = document.querySelector('[data-shop-line="today"] [data-line-head]'), b = e.getBoundingClientRect(); return { h: Math.round(b.height), lines: Math.round(b.height / parseFloat(getComputedStyle(e).lineHeight || 30)), fs: parseFloat(getComputedStyle(e).fontSize) }; })(),
      labels: [...document.querySelectorAll('[data-view="shop"] [data-spot-label]')].map((l) => l.getBoundingClientRect().bottom), lines: document.querySelector("[data-shop-lines]").getBoundingClientRect().top }));
    const tag = vp.width + "x" + vp.height;
    ok(m.sh <= m.vh + 1 && m.rows.length === 3 && m.rows.every((r) => r.bottom <= m.vh), tag + ": with the longest pick (" + longest + ") the shop and all three lines are still the first screen (page " + m.sh + " in " + m.vh + "; " + m.rows.map((r) => r.k + " " + r.top + "-" + r.bottom).join(", ") + ")", m);
    ok(m.labels.every((b) => b <= m.lines + 0.5), tag + ": and no plate slips under the lines card", m);
    ok(!errors.length, tag + ": no page errors with the longest pick", errors);
    await ctx.close();
  }

  // the dock on Hot Trips at 320: the home button costs the tabs nothing
  {
    const { ctx, page, errors } = await open({ viewport: { width: 320, height: 568 } });
    await page.goto(base + "#/trips", { waitUntil: "load" });
    await page.waitForSelector(".dock [data-home]");
    const d = await page.evaluate(() => [...document.querySelectorAll(".dock [data-tab], .dock [data-skymode], .dock [data-home]")].map((e) => ({ t: e.textContent.trim() || "home", cut: e.scrollWidth > e.clientWidth + 1, w: +e.getBoundingClientRect().width.toFixed(1) })));
    ok(d.length === 6 && d.every((x) => !x.cut && x.w >= 44), "320x568 on Hot Trips: home, the four tabs and the sky each at least 44 wide, no word cut (" + d.map((x) => x.t + " " + x.w).join(", ") + ")", d);
    ok(!errors.length, "no page errors on Hot Trips at 320", errors);
    await ctx.close();
  }

  // ---- plates legible: every word reads under all eight skies (four pictures) ----
  // Each label, each word of the three lines and the trip's few words on the
  // sky band, measured at its own rendered size against what is painted
  // behind it (tests/helpers/rigs-look-kit.mjs), once that sky's picture has
  // come in. 4.5 to 1 for small type.
  {
    const { ctx, page, errors } = await open();
    await tripGoing(ctx); // so the trip's few words on the sky are read under every sky too
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    const shown = {};
    for (const id of SKIES) {
      await sky(page, id);
      await picReady(page);
      shown[id] = (await picNow(page)).file;
      const want = await page.evaluate(() => {
        const v = document.querySelector('[data-view="shop"]'), out = [];
        const walk = document.createTreeWalker(v, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (!n.nodeValue.trim() || n.parentElement.closest(".vh,[hidden]")) continue;
          const r = document.createRange(); r.selectNodeContents(n);
          for (const b of r.getClientRects()) if (b.width >= 3 && b.height >= 3) out.push({ t: n.nodeValue.trim().slice(0, 28), svg: !!n.parentElement.closest("svg") });
        }
        return out;
      });
      const u = await unreadable(page, '[data-view="shop"]', { svg: true });
      const key = (x) => x.t + (x.svg ? "@svg" : "");
      const missed = want.map(key).filter((k) => !u.seen.some((x) => key(x) === k));
      ok(want.length >= 6 + 6 + 1 && want.some((x) => x.t === "2 cards in this trip") && SPOTS.every((s) => want.some((x) => x.t === WANT[s][0])) && u.n === want.length && !missed.length,
        id + ": every label, every word of the three lines and the trip's words are measured (" + u.n + " of " + want.length + ")", { missed });
      ok(!u.bad.length, id + " (" + shown[id] + "): and every one can be read", u.bad);
    }
    ok([...new Set(Object.values(shown))].sort().join() === "img/shop-bright.webp,img/shop-golden.webp,img/shop-night.webp,img/shop-rain.webp", "the eight skies showed all four pictures", shown);
    ok(!errors.length, "no page errors across the skies", errors);
    await ctx.close();
  }
  // and at the smallest phone, where the picture and its plates are smallest, under each of the four pictures
  {
    const { ctx, page, errors } = await open({ viewport: { width: 320, height: 568 } });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    for (const id of ["night", "golden", "bright", "rain"]) {
      await sky(page, id);
      await picReady(page);
      const u = await unreadable(page, '[data-view="shop"] [data-shop]', { svg: true, width: 320, height: 568 });
      ok(u.n >= 6 && !u.bad.length, "320x568 " + id + ": every plate reads (" + u.n + " measured)", u.bad);
    }
    ok(!errors.length, "no page errors reading the small size", errors);
    await ctx.close();
  }
  // a focused plate's ring reads at 3 to 1 against the picture round it, by day and night
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const rings = [];
    for (const id of ["night", "golden", "bright", "rain"]) {
      await sky(page, id);
      await picReady(page);
      const flat = decodePng(await page.screenshot());
      for (const p of SPOTS) {
        await page.focus('[data-view="shop"] [data-spot-label="' + p + '"]');
        const r = await page.evaluate(() => { const l = document.activeElement, cs = getComputedStyle(l), b = l.getBoundingClientRect(); const cx = document.createElement("canvas").getContext("2d"); const rgb = (c) => { cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const sh = /((?:rgba?|color|oklab|oklch|lab|lch)\([^)]*\)|#[0-9a-f]+)[^,]*?0px 0px 0px (\d+(?:\.\d+)?)px/i.exec(cs.boxShadow) || /0px 0px 0px (\d+(?:\.\d+)?)px ((?:rgba?|color|oklab|oklch|lab|lch)\([^)]*\))/i.exec(cs.boxShadow);
          return { fv: l.matches(":focus-visible"), outline: rgb(cs.outlineColor), ow: parseFloat(cs.outlineWidth), off: parseFloat(cs.outlineOffset), halo: sh ? rgb(/^\d/.test(sh[1]) ? sh[2] : sh[1]) : null, box: { x: b.left, y: b.top, r: b.right, b: b.bottom } }; });
        const o = r.off + r.ow + 2;
        const sides = [[r.box.x - o - 5, r.box.y, r.box.x - o, r.box.b], [r.box.r + o, r.box.y, r.box.r + o + 5, r.box.b], [r.box.x, r.box.y - o - 5, r.box.r, r.box.y - o], [r.box.x, r.box.b + o, r.box.r, r.box.b + o + 5]].map(([x, y, rr, bb]) => avg(pxs(flat, { x, y, r: rr, b: bb })));
        const worst = Math.min(...sides.map((c) => Math.max(contrast(r.outline, c), r.halo ? contrast(r.halo, c) : 0)));
        rings.push({ sky: id, p, ok: r.fv && r.ow >= 3 && worst >= 3 && (!r.halo || contrast(r.outline, r.halo) >= 3), worst: +worst.toFixed(2) });
      }
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
    }
    const weak = rings.filter((x) => !x.ok);
    ok(rings.length === 24 && !weak.length, "a focused plate's ring reads at 3 to 1 against the picture round it under all four pictures (worst " + Math.min(...rings.map((x) => x.worst)) + ")", weak.length ? weak : rings.map((x) => x.sky + " " + x.p + " " + x.worst));
    ok(!errors.length, "no page errors focusing the plates", errors);
    await ctx.close();
  }

  // ---- the home button ------------------------------------------------------
  {
    const { ctx, page, errors } = await open();
    await page.goto(base + "#/trips", { waitUntil: "load" });
    await page.waitForSelector(".dock [data-home]");
    const h = await page.evaluate(() => {
      const a = document.querySelector(".dock [data-home]"), svg = a && a.querySelector("svg"), tabs = document.querySelector(".dock .tabs");
      const shapes = svg ? [...svg.querySelectorAll("path,rect,polygon,circle")] : [];
      return { href: a && a.getAttribute("href"), label: a && a.getAttribute("aria-label"), svg: !!svg, before: !!(a && tabs && (a.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING)),
        filled: shapes.length >= 3 && shapes.every((s) => { const cs = getComputedStyle(s); return cs.fill !== "none" && (cs.stroke === "none" || !cs.stroke); }),
        current: a && a.getAttribute("aria-current") };
    });
    ok(h.href === "#/" && h.label === "Home" && h.svg && h.before, "on Hot Trips the dock's home button is there, before the tabs, going to #/", h);
    ok(h.filled, "its garage door is drawn with fills, not an outline", h);
    ok(h.current !== "page", "and it is not lit on Hot Trips", h);
    await page.click(".dock [data-home]");
    await page.waitForSelector('[data-view="shop"]', { timeout: 5000 }).catch(() => {});
    ok(/#\/$/.test(page.url()) && await page.locator('[data-view="shop"]').count() === 1, "tapping it goes home to the shop", page.url());
    ok(await page.getAttribute(".dock [data-home]", "aria-current") === "page", "on the shop the home button is lit");
    // a tap spot goes where it says
    await page.click('[data-view="shop"] [data-spot-label="rods"]');
    await page.waitForSelector('[data-view="learn"]', { timeout: 5000 }).catch(() => {});
    ok(/#\/learn$/.test(page.url()), "tapping Learn opens Learn", page.url());
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] svg.shop-art a');
    const k = await onThing(page, "kayaks");
    await page.mouse.click(k ? k.x : 0, k ? k.y : 0);
    await page.waitForSelector('[data-view="trips"]', { timeout: 5000 }).catch(() => {});
    ok(/#\/trips$/.test(page.url()), "tapping the kayaks themselves opens Trips", page.url());
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // ---- signed in: opening the shop asks the crew for fresh state ------------
  // (Task 3R: the corkboard is part of the painting and pins nothing; the
  // fresh state still comes in, for Crew and Catches.)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    // Saved on the phone: the Sat 28 idea. Since then the crew called it off
    // and planned Sunday the 29th.
    let server = [{ id: "t1", date: "2026-11-28", status: "done", title: "Chum on the Green", going: [] }, { id: "t2", date: "2026-11-29", status: "planned", title: "Coho on the Green", from: 7, going: [] }];
    const calls = await crewServer(ctx, () => server);
    await signedIn(ctx, [{ id: "t1", date: "2026-11-28", status: "idea", title: "Chum on the Green", going: [] }]);
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { try { const c = JSON.parse(localStorage.getItem("rig.crew.v1") || "{}"); return (c.trips || []).some((t) => t.id === "t2"); } catch (e) { return false; } }, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    const saved = () => page.evaluate(() => { try { return (JSON.parse(localStorage.getItem("rig.crew.v1") || "{}").trips || []).map((t) => t.id + ":" + t.status).join(","); } catch (e) { return ""; } });
    let st = await saved();
    ok(calls.state === 1 && /t2:planned/.test(st), "opening the shop asks the crew for fresh state once, and the phone keeps what the crew has now (" + st + ")", { asked: calls.state, st });
    // Back from Messages while on the shop: what the crew did meanwhile is asked for.
    server = [{ id: "t2", date: "2026-11-29", status: "done", title: "Coho on the Green", going: [] }, { id: "t3", date: "2026-11-30", status: "idea", title: "Squid at Redondo", from: 18, going: [] }];
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForFunction(() => { try { return (JSON.parse(localStorage.getItem("rig.crew.v1") || "{}").trips || []).some((t) => t.id === "t3"); } catch (e) { return false; } }, null, { timeout: 5000 }).catch(() => {});
    st = await saved();
    ok(calls.state === 2 && /t3:idea/.test(st), "back on the shop from another app: the crew is asked again (" + st + ")", { asked: calls.state, st });
    ok(await page.locator('[data-view="shop"] [data-spot-label]').count() === 6 && await page.locator('[data-view="shop"] svg.shop-art').count() === 1, "and the shop still stands, its picture and six plates");
    ok(!calls.other.length, "nothing else is asked of the crew servers", calls.other);
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // ---- a trip in progress: nothing covers the three lines -------------------
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await tripGoing(ctx);
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"]');
    await page.waitForTimeout(150);
    const tag = vp.width + "x" + vp.height;
    const t = await page.evaluate(() => {
      const row = document.querySelector('[data-shop-line="ready"]'), lines = document.querySelector("[data-shop-lines]"), bar = document.querySelector(".tripbar");
      const r = row.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { row: [Math.round(r.top), Math.round(r.bottom)], lines: Math.round(lines.getBoundingClientRect().bottom), bar: bar ? [Math.round(bar.getBoundingClientRect().top), Math.round(bar.getBoundingClientRect().bottom)] : null,
        onRow: !!(hit && hit.closest('[data-shop-line="ready"]')), hit: hit ? hit.className || hit.tagName : null, vh: innerHeight, sh: document.documentElement.scrollHeight };
    });
    ok(t.onRow && t.lines <= t.vh && !t.bar, tag + " with a trip going: Get ready is in plain view and its tap is its own (no bar over it)", t);
    ok(t.sh <= t.vh + 1, tag + " with a trip going: the shop and its three lines are still the whole first screen", t);
    // the shop says the trip is going: a few words on the sky, clear of everything
    const go = await page.evaluate(() => {
      const v = document.querySelector('[data-view="shop"]'), e = v.querySelector("[data-shop-going]");
      if (!e) return null;
      const R = (x) => { const b = x.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; }, b = R(e);
      const hit = document.elementFromPoint((b.x + b.r) / 2, (b.y + b.b) / 2);
      const others = [...v.querySelectorAll("[data-spot-label], [data-shop-lines]")].map(R);
      const dock = document.querySelector(".dock");
      return { text: e.textContent.replace(/\s+/g, " ").trim(), href: e.getAttribute("href"), box: b, own: !!(hit && e.contains(hit)), vw: innerWidth, vh: innerHeight,
        clash: others.filter((o) => b.x < o.r - 0.5 && o.x < b.r - 0.5 && b.y < o.b - 0.5 && o.y < b.b - 0.5).length,
        dock: Math.round(dock.getBoundingClientRect().bottom), band: (() => { const k = v.querySelector("svg.shop-sky"); return k ? Math.round(k.getBoundingClientRect().bottom) : null; })() };
    });
    ok(go && go.text === "2 cards in this trip" && go.href === "#/trips" && go.own && go.box.x >= 0 && go.box.r <= go.vw && go.box.y >= go.dock && !go.clash,
      tag + " with a trip going: the shop says so under the dock, over the picture's top, covering no plate or line", go);
    ok(go && go.band != null && (go.band - go.dock < 44 || go.box.b <= go.band + 1), tag + " with a trip going: where the sky band has room for it, the chip is on the sky (band " + (go && go.dock) + " to " + (go && go.band) + ")", go);
    await page.click('[data-shop-line="ready"]', { timeout: 4000 }).catch(() => {});
    await page.waitForFunction(() => /#\/trips\/~/.test(location.hash), null, { timeout: 5000 }).catch(() => {});
    ok(/#\/trips\/~steelhead-tokul\/gear$/.test(page.url()), tag + " with a trip going: tapping Get ready opens its gear", page.url());
    if (vp.width === 390 && vp.height === 664) {
      await page.goto(base, { waitUntil: "load" });
      await page.waitForSelector('[data-view="shop"] [data-shop-going]', { timeout: 4000 }).catch(() => {});
      await page.click('[data-view="shop"] [data-shop-going]', { timeout: 4000 }).catch(() => {});
      await page.waitForSelector('[data-view="trips"]', { timeout: 5000 }).catch(() => {});
      ok(/#\/trips$/.test(page.url()) && await page.locator(".tripbar [data-mode-field]").count() === 1, "tapping it opens Hot Trips, where the trip's bar and Field mode are", page.url());
    }
    ok(!errors.length, tag + " with a trip going: no page errors", errors);
    await ctx.close();
  }

  // ---- every way in, tapped for real: six things, six labels, with and without a trip ----
  for (const going of [false, true]) {
    const { ctx, page, errors } = await open();
    if (going) await tripGoing(ctx);
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const home = async () => {
      await page.evaluate(() => { location.hash = "#/"; });
      await page.waitForSelector('[data-view="shop"] [data-spot-label]');
      await page.waitForTimeout(60);
    };
    const went = [], missed = [];
    for (const id of SPOTS) {
      await home();
      await page.click('[data-view="shop"] [data-spot-label="' + id + '"]', { timeout: 4000 }).catch(() => {});
      await page.waitForFunction((h) => location.hash === h, WANT[id][1], { timeout: 4000 }).catch(() => {});
      const h1 = await page.evaluate(() => location.hash);
      (h1 === WANT[id][1] ? went : missed).push("label " + id + " -> " + h1);
      await home();
      const at = await onThing(page, id);
      if (!at) { missed.push("thing " + id + ": no point on it"); continue; }
      await page.mouse.click(at.x, at.y);
      await page.waitForFunction((h) => location.hash === h, WANT[id][1], { timeout: 4000 }).catch(() => {});
      const h2 = await page.evaluate(() => location.hash);
      (h2 === WANT[id][1] ? went : missed).push("thing " + id + " (" + at.el + ") -> " + h2);
    }
    ok(went.length === 12 && !missed.length, (going ? "with a trip going" : "no trip") + ": each of the twelve ways in (six things, six labels) opens its place when tapped", missed.length ? missed : went);
    ok(!errors.length, "no page errors tapping every way in", errors);
    await ctx.close();
  }

  // ---- a fresh phone: the sky follows the forecast when it lands -----------
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: LATE_DAY });
    let release; const gate = new Promise((r) => { release = r; });
    await ctx.route(/api\.open-meteo\.com/, async (route) => { await gate; await route.fallback(); });
    const page = await ctx.newPage(); await page.clock.setFixedTime(LATE_DAY);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const before = await page.evaluate(() => document.documentElement.getAttribute("data-sky"));
    release();
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return !!t; }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => {
      const c = RIG.trips.cached(), w = c && c.wx && (c.wx.redondo || c.wx[Object.keys(c.wx)[0]]), hr = w && w.hours.filter((x) => x.t.slice(0, 13) === "2026-11-27T15")[0];
      return { sky: document.documentElement.getAttribute("data-sky"), want: RIG.sky.resolve(15.5, w && w.sun && w.sun["2026-11-27"], { clouds: hr ? hr.clouds : null, rain: 0 }, "auto").id,
        theme: document.querySelector('meta[name="theme-color"]').getAttribute("content"), filled: !!document.querySelector('[data-shop-line="today"] [data-line-head]') };
    });
    ok(before === "golden" && after.want === "overcast", "3:30 PM on a fresh phone: the sky starts on the engine's guess (golden), the forecast says overcast", [before, after]);
    ok(after.filled && after.sky === after.want, "when the forecast lands the shop takes the real sky at once (" + after.sky + "), with no wait for the ten-minute tick", after);
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // ---- one forecast load: a quick tap from the shop to Trips shares it ----
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    let release; const gate = new Promise((r) => { release = r; });
    const asked = [];
    await ctx.route(/api\.open-meteo\.com/, async (route) => { const u = new URL(route.request().url()); if (u.hostname === "api.open-meteo.com") asked.push(u.pathname); await gate; await route.fallback(); });
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label="kayaks"]');
    await page.click('[data-view="shop"] [data-spot-label="kayaks"]');
    await page.waitForSelector('[data-view="trips"]');
    await page.waitForTimeout(200);
    release();
    await page.waitForSelector('[data-view="trips"] [data-call]', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
    ok(asked.length === 1, "the shop then a quick tap to Trips: the weather is asked for once, not twice (" + asked.length + ")", asked);
    ok(await page.locator('[data-view="trips"] [data-call]').count() === 1, "and Hot Trips draws from that one load");
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // ---- the sky button is named on every screen, even with its word hidden ----
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await ctx.route(/open-meteo|tidesandcurrents|water\.noaa|castai-/, (r) => r.abort());
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    const named = () => page.evaluate(() => [...document.querySelectorAll("[data-skymode]")].map((b) => ({ label: b.getAttribute("aria-label"), word: getComputedStyle(b.querySelector("[data-skylabel]")).display })));
    const seen = {};
    for (const h of ["#/", "#/trips", "#/water", "#/fish", "#/learn", "#/crew"]) {
      await page.goto("about:blank");
      await page.goto(base + h, { waitUntil: "load" });
      await page.waitForSelector("[data-skymode]");
      seen[h] = await named();
    }
    // Hot Trips with no signal: Try again draws the screen again, and the forecast still does not come
    await page.goto("about:blank");
    await page.goto(base + "#/trips", { waitUntil: "load" });
    await page.waitForSelector("[data-week] [data-refresh]", { timeout: 12000 }).catch(() => {});
    await page.click("[data-week] [data-refresh]", { timeout: 4000 }).catch(() => {});
    await page.waitForSelector("[data-week] [data-refresh]", { timeout: 12000 }).catch(() => {});
    seen["#/trips after Try again"] = await named();
    const bad = Object.entries(seen).filter(([, v]) => !(v.length === 1 && v[0].word === "none" && /sky/i.test(v[0].label || "")));
    ok(Object.keys(seen).length === 7 && !bad.length, "360 wide: the sky button shows its coin alone, and on every screen its aria-label still names it", bad.length ? bad : seen);
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // ---- opening a knot or a cast marks it seen, and Learn moves on ----------
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="learn"]');
    const read = () => page.evaluate(() => { const a = document.querySelector('[data-shop-line="learn"]'); return { line: a.querySelector("[data-line-text]").textContent, href: a.getAttribute("href") }; });
    const a = await read();
    await page.click('[data-shop-line="learn"]', { timeout: 4000 }).catch(() => {});
    await page.waitForFunction((h) => location.hash === h, a.href, { timeout: 5000 }).catch(() => {});
    await page.waitForSelector('[data-view="card"], [data-card]', { timeout: 5000 }).catch(() => {});
    const seen1 = await page.evaluate(() => JSON.parse(localStorage.getItem("rig.learnseen.v1") || "[]"));
    await page.click(".dock [data-home]");
    await page.waitForSelector('[data-view="shop"] [data-shop-line="learn"]');
    const b = await read();
    ok(page.url().endsWith("#/") && seen1.length === 1 && a.href.endsWith("/" + seen1[0]) && b.line !== a.line && b.href !== a.href,
      "opening Learn's pick (" + a.line + ") marks it seen, and back home Learn moves on (" + b.line + ")", { a, b, seen1 });
    // the next one opened from the Learn tab, not the shop, counts the same
    await page.evaluate((h) => { location.hash = h; }, b.href);
    await page.waitForFunction((h) => location.hash === h, b.href);
    await page.waitForTimeout(150);
    await page.click(".dock [data-home]");
    await page.waitForSelector('[data-view="shop"] [data-shop-line="learn"]');
    const c = await read(), seen2 = await page.evaluate(() => JSON.parse(localStorage.getItem("rig.learnseen.v1") || "[]"));
    ok(seen2.length === 2 && c.line !== a.line && c.line !== b.line, "the next one opened at its own address: both are kept, and Learn offers a third (" + c.line + ")", { c, seen2 });
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }
  // ---- round 5 (behaviour): the forecast comes back, the boot never stops, the picture stands still ----
  // a phone with the weather down, which the test can bring back, or hold
  const flaky = async (vp) => {
    const ctx = await browser.newContext({ viewport: vp || { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    const st = { up: false, asked: 0, hold: null };
    await ctx.route(/api\.open-meteo\.com/, async (route) => {
      if (new URL(route.request().url()).hostname !== "api.open-meteo.com") return route.fallback();
      st.asked++;
      if (!st.up) return route.abort();
      if (st.hold) await st.hold;
      return route.fallback();
    });
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    return { ctx, page, st, errors };
  };
  const picked = (page) => page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).then(() => true, () => false);
  const todayText = (page) => page.evaluate(() => (document.querySelector('[data-shop-line="today"]') || {}).textContent || "");

  // after "The forecast did not load" the shop asks again when signal returns
  // (online) or when the phone wakes (visible), once, sharing the one load
  for (const how of ["online", "visibilitychange"]) {
    const { ctx, page, st, errors } = await flaky();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForFunction(() => /did not load/.test((document.querySelector('[data-shop-line="today"]') || {}).textContent || ""), null, { timeout: 15000 }).catch(() => {});
    ok(/The forecast did not load/.test(await todayText(page)), how + ": the weather is down, so Today says the forecast did not load", await todayText(page));
    st.up = true;
    await page.evaluate((h) => { if (h === "online") window.dispatchEvent(new Event("online")); else document.dispatchEvent(new Event("visibilitychange")); }, how);
    ok(await picked(page), how + ": when it comes back Today fills with the week's pick, with no tap", await todayText(page));
    const t = await page.evaluate(() => (document.querySelector('[data-shop-line="today"] [data-line-head]') || {}).textContent);
    ok(t && t !== "Today" && !/did not load/.test(await todayText(page)), how + ": and it no longer says the forecast did not load (" + t + ")", t);
    ok(!errors.length, how + ": no page errors on the retry", errors);
    await ctx.close();
  }
  {
    // three nudges while one load is in flight make one request, not three
    const { ctx, page, st, errors } = await flaky();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForFunction(() => /did not load/.test((document.querySelector('[data-shop-line="today"]') || {}).textContent || ""), null, { timeout: 15000 }).catch(() => {});
    let release; st.hold = new Promise((r) => { release = r; }); st.up = true;
    const before = st.asked;
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("online")); });
    await page.waitForTimeout(400);
    release();
    ok(await picked(page), "three nudges at once: the week still arrives", await todayText(page));
    ok(st.asked - before === 1, "three nudges while one load is in flight ask the weather once, not three times (" + (st.asked - before) + ")", st.asked - before);
    // and a retry that fails again leaves it saying so, and the next nudge tries again
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }
  {
    // away from the shop, signal returning asks nothing of the weather
    const { ctx, page, st } = await flaky();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForFunction(() => /did not load/.test((document.querySelector('[data-shop-line="today"]') || {}).textContent || ""), null, { timeout: 15000 }).catch(() => {});
    await page.evaluate(() => { location.hash = "#/learn"; });
    await page.waitForSelector('[data-view="learn"]');
    st.up = true; const before = st.asked;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForTimeout(500);
    ok(st.asked === before, "off the shop, signal returning does not ask the shop's weather (" + (st.asked - before) + " asked)", st.asked - before);
    await ctx.close();
  }

  // a throw while the shop opens (the crew, the forecast) never stops the boot:
  // the picture and the three lines still draw, the screen still answers
  for (const what of ["the crew", "the forecast"]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    await signedIn(ctx, []);
    await crewServer(ctx, () => []);
    await ctx.addInitScript((w) => {
      const R = (window.RIG = window.RIG || {});
      const key = w === "the crew" ? "crew" : "trips", fn = w === "the crew" ? "state" : "load";
      let s, thrown = false;
      Object.defineProperty(R, key, { configurable: true, get() { return s; }, set(v) { if (v && v[fn] && !v.__wrapped) { const f = v[fn]; v[fn] = function () { if (!thrown) { thrown = true; throw new Error("boom " + w); } return f.apply(this, arguments); }; v.__wrapped = 1; } s = v; } });
    }, what);
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]', { timeout: 8000 }).catch(() => {});
    const n = await page.evaluate(() => ({ labels: document.querySelectorAll("[data-spot-label]").length, svg: document.querySelectorAll("[data-shop] svg.shop-art").length, rows: document.querySelectorAll("[data-shop-line]").length }));
    ok(n.labels === 6 && n.svg === 1 && n.rows >= 2, "throws at " + what + ": the picture and the lines still draw", n);
    ok(!errors.some((e) => /boom/.test(e)), "throws at " + what + ": the throw is caught, not a page error (the boot goes on)", errors);
    await page.click('.dock [data-tab="learn"]');
    await page.waitForSelector('[data-view="learn"]', { timeout: 5000 }).catch(() => {});
    ok(/#\/learn/.test(page.url()) && await page.locator('[data-view="learn"]').count() === 1, "throws at " + what + ": the screen still answers, a tab opens Learn", page.url());
    if (what === "the forecast") {
      await page.click(".dock [data-home]");
      await page.waitForSelector('[data-view="shop"] [data-shop-line="today"]');
      await picked(page);
      ok(await picked(page), "and back home the forecast loads (the next open is not broken)", await todayText(page));
    }
    await ctx.close();
  }

  // The first open at the narrow sizes: the forecast landing changes what
  // Today says; the card follows its words (Task 3R: as tall as its rows,
  // Today never under its usual one-line head and read), and the picture is
  // never painted again: the same nodes are moved to sit on the card (or not
  // moved at all when the card kept its height), so the key that was on a
  // plate (or the trip chip) stays on it
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 375, height: 667 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: vp, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    await tripGoing(ctx);
    let release; const gate = new Promise((r) => { release = r; });
    await ctx.route(/api\.open-meteo\.com/, async (route) => { await gate; await route.fallback(); });
    await ctx.addInitScript(() => {
      window.__paints = 0;
      const R = (window.RIG = window.RIG || {}); let s;
      Object.defineProperty(R, "shop", { configurable: true, get() { return s; }, set(v) { if (v && v.paint) { const p = v.paint; v.paint = function () { window.__paints++; return p.apply(this, arguments); }; } s = v; } });
    });
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-going]');
    await page.waitForTimeout(300);
    const snap = () => page.evaluate(() => { const c = document.querySelector("[data-shop-lines]").getBoundingClientRect(), s = document.querySelector("[data-shop]"), a = document.activeElement;
      return { paints: window.__paints, card: +c.height.toFixed(1), shop: s.clientWidth + "x" + s.clientHeight, top: +c.top.toFixed(1), focus: a.getAttribute("data-spot-label") || (a.hasAttribute("data-shop-going") ? "going" : a.tagName), today: (document.querySelector('[data-shop-line="today"] [data-line-head]') || {}).textContent, vb: (document.querySelector("[data-shop] svg.shop-art") || { getAttribute() { return null; } }).getAttribute("viewBox"),
        same: (window.__art = window.__art || document.querySelector("[data-shop] svg.shop-art")) === document.querySelector("[data-shop] svg.shop-art"),
        foot: +((document.querySelector('[data-shop] svg.shop-art rect[data-spot="rods"]') || { getBoundingClientRect() { return { bottom: -1 }; } }).getBoundingClientRect().bottom).toFixed(1) }; });
    const tag = vp.width + "x" + vp.height;
    for (const target of ["going", "calendar"]) {
      await page.focus(target === "going" ? "[data-shop-going]" : '[data-view="shop"] [data-spot-label="calendar"]');
      await page.evaluate(() => { window.__art = null; });
      const a = await snap();
      if (target === "going") { ok(/Checking/.test((await todayText(page))), tag + ": the forecast is still out, Today says it is checking", a); }
      else { release(); await picked(page); await page.waitForTimeout(350); }
      if (target === "going") { release(); await picked(page); await page.waitForTimeout(350); }
      const b = await snap();
      ok(a.shop === b.shop && a.paints === b.paints && b.same && Math.abs(b.foot - (b.top - 8)) <= 1 && (a.card !== b.card || a.vb === b.vb), tag + ": the forecast landing paints nothing again (" + a.paints + " paints, then " + b.paints + "): the card goes from " + a.card + " to " + b.card + " px and the same picture sits on it (the six things' foot " + b.foot + " over its top " + b.top + ")", [a, b]);
      ok(b.focus === target && b.today !== "Today", tag + ": and the key stays on the " + (target === "going" ? "trip chip" : "Seasons plate") + " (" + b.focus + ")", b);
      if (target === "going") { await page.evaluate(() => { location.hash = "#/learn"; location.hash = "#/"; }); await page.waitForSelector('[data-shop-line="today"]'); await page.waitForTimeout(300); }
    }
    ok(!errors.length, tag + ": no page errors", errors);
    await ctx.close();
  }

  // no page scroll on the first screen at any width from 320 to 430 on a short
  // screen, with the longest pick; the card grows for that pick (up over the
  // near floor) but the picture's box never moves for it and no plate goes
  // under it (round 5: the card lies over the picture's foot)
  for (const h of [568, 667]) for (const w of [320, 330, 341, 350, 360, 375, 390, 414, 430]) {
    const { ctx, page, errors } = await open({ viewport: { width: w, height: h } });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"]');
    await page.waitForTimeout(250);
    const m = () => page.evaluate(() => ({ vh: innerHeight, sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, vw: innerWidth, card: +document.querySelector("[data-shop-lines]").getBoundingClientRect().height.toFixed(1),
      cardTop: document.querySelector("[data-shop-lines]").getBoundingClientRect().top, pic: document.querySelector("[data-shop]").getAttribute("data-painted"),
      plates: [...document.querySelectorAll('[data-view="shop"] [data-spot-label]')].map((l) => Math.round(l.getBoundingClientRect().bottom)),
      rows: [...document.querySelectorAll("[data-shop-line]")].map((e) => { const b = e.getBoundingClientRect(); return { k: e.getAttribute("data-shop-line"), h: +b.height.toFixed(1), bottom: Math.round(b.bottom) }; }) }));
    const usual = await m();
    await page.evaluate(() => {
      const head = RIG.trips.plans.map((p) => String(p.name).replace(/ at /, ", ")).sort((a, b) => b.length - a.length)[0], L = RIG.shop.line;
      RIG.shop.line = function (k) {
        if (k === "today") return { head, line: "Tomorrow evening: Go, best 5:00 to 6:30 PM", href: "#/trips", when: "This week", day: "2026-11-28" };
        if (k === "ready") return { head: "Get ready", line: "Next up: steelhead, Dec 1. You have the gear.", href: "#/trips" };
        return L.apply(this, arguments);
      };
      location.hash = "#/learn"; location.hash = "#/";
    });
    await page.waitForFunction(() => { const e = document.querySelector('[data-shop-line="ready"] [data-line-text]'); return e && /Next up/.test(e.textContent); });
    await page.waitForTimeout(250);
    const long = await m(), tag = w + "x" + h;
    ok(long.sh <= long.vh && long.rows.length === 3 && long.rows.every((r) => r.bottom <= long.vh) && long.sw <= long.vw, tag + ": the longest pick leaves the shop and its three lines one screen, no page scroll (page " + long.sh + " in " + long.vh + ")", long);
    // (round 5: the card is its words, so the longest pick grows it, up over the near floor; the picture's box never moves for it and every plate stays clear of it)
    ok(usual.pic === long.pic && long.plates.length === 6 && long.plates.every((b) => b <= long.cardTop + 0.5), tag + ": the card is " + usual.card + " px with the usual pick and " + long.card + " with the longest; the picture's box (" + long.pic + ") never moves for it and every plate stays clear of it", { usual: [usual.card, usual.pic], long: [long.card, long.pic, long.cardTop, long.plates] });
    ok(long.rows.every((r) => r.h >= 44), tag + ": every row is at least 44 px (" + long.rows.map((r) => r.k + " " + r.h).join(", ") + ")", long.rows);
    ok(!errors.length, tag + ": no page errors", errors);
    await ctx.close();
  }

  // the keyboard follows the picture: with a trip going its chip, at the top of
  // the picture, is tabbed before the plates, which run top to bottom, left to right
  for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
    const ctx = await browser.newContext({ viewport: vp, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    await tripGoing(ctx);
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-going]');
    await page.focus(".dock [data-skymode]");
    const seq = [];
    // (Task 5: with a Get ready line its tag is tabbed too, right after Learn beside it)
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      seq.push(await page.evaluate(() => { const a = document.activeElement, b = a.getBoundingClientRect(); return a.hasAttribute("data-shop-going") ? { id: "going", y: b.top + b.height / 2, x: b.left + b.width / 2 } : a.hasAttribute("data-shop-ready") ? { id: "ready" } : a.getAttribute("data-spot-label") ? { id: a.getAttribute("data-spot-label"), y: b.top + b.height / 2, x: b.left + b.width / 2, h: b.height } : { id: a.tagName + (a.getAttribute("data-shop-line") || "") }; }));
    }
    const tag = vp.width + "x" + vp.height, labels = seq.filter((s) => s.id !== "going" && s.y != null);
    const ri = seq.findIndex((s) => s.id === "ready");
    ok(ri > 0 && seq[ri - 1].id === "rods" && seq[ri + 1] && seq[ri + 1].id === "chest", tag + ": the Get ready tag is tabbed beside Learn, before Catches (" + seq.map((s) => s.id).join(", ") + ")", seq);
    const read = labels.slice().sort((a, b) => (Math.abs(a.y - b.y) < a.h ? a.x - b.x : a.y - b.y)).map((l) => l.id);
    ok(seq[0].id === "going", tag + ": the first thing the Tab key lands on in the picture is the trip chip at its top (" + seq.map((s) => s.id).join(", ") + ")", seq);
    ok(labels.length === 6 && labels.map((l) => l.id).join() === read.join() && seq[0].y < Math.min(...labels.map((l) => l.y)), tag + ": then the six plates in the picture's reading order", { got: labels.map((l) => l.id), read });
    await ctx.close();
  }

  // the dock holds home, four tab words and the sky coin with room round each
  // word, at the narrowest phone widths, on the shop and on Hot Trips
  for (const w of [320, 340, 360]) for (const hash of ["#/", "#/trips"]) {
    const { ctx, page, errors } = await open({ viewport: { width: w, height: 568 } });
    await page.goto(base + hash, { waitUntil: "load" });
    await page.waitForSelector(".dock [data-home]");
    await page.waitForTimeout(250);
    const d = await page.evaluate(() => [...document.querySelectorAll(".dock [data-home], .dock [data-tab], .dock [data-skymode]")].map((e) => {
      const b = e.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), isTab = e.hasAttribute("data-tab");
      return { t: e.textContent.trim() || (e.hasAttribute("data-home") ? "home" : "sky"), x: b.left, r: b.right, w: b.width, h: b.height, room: isTab ? b.width - t.width : 99, cut: e.scrollWidth > e.clientWidth + 1, vw: innerWidth };
    }));
    const tag = w + "x568 " + hash;
    ok(d.length === 6 && d.every((x) => !x.cut && x.w >= 44 && x.h >= 44), tag + ": home, four tabs and the sky each at least 44 by 44, none cut", d);
    ok(d.filter((x) => x.room !== 99).every((x) => x.room >= 6), tag + ": every tab word has 3 px of room each side in its tab (" + d.filter((x) => x.room !== 99).map((x) => x.t + " " + x.room.toFixed(1)).join(", ") + ")", d);
    ok(d.every((x, i) => i === 0 || x.x >= d[i - 1].r + 1) && d[d.length - 1].r <= d[0].vw - 8, tag + ": nothing touches its neighbour and nothing is within 8 px of the right edge", d.map((x) => x.t + " " + Math.round(x.x) + "-" + Math.round(x.r)));
    ok(!errors.length, tag + ": no page errors", errors);
    await ctx.close();
  }

  // Today's eyebrow over a pick for today. On Thursday 12/3 at 9 AM the week's
  // best is tonight, so it says Today; on 11/27 (above) it is another day and
  // says This week.
  {
    const DEC3 = new Date("2026-12-03T09:00:00-08:00"), D3 = ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"];
    const { ctx, page, errors } = await open({ now: DEC3, days: D3 });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    const r = await page.evaluate(() => { const e = document.querySelector('[data-shop-line="today"]'), c = RIG.trips.cached(), n = new Date(),
      L = RIG.shop.lines({ today: "2026-12-03", nowHour: n.getHours() + n.getMinutes() / 60, wx: c.wx, tides: c.tides, flow: c.flow, waters: c.waters, saved: c, seen: [] }).today;
      return { when: e.querySelector("[data-line-when]").textContent.trim(), head: (e.querySelector("[data-line-head]") || {}).textContent, day: L.day, whenWant: L.when }; });
    ok(r.day === "2026-12-03" && r.whenWant === "Today" && r.when === "Today", "a pick for today: Today's eyebrow reads Today (" + r.head + ", " + r.day + ")", r);
    // the same screen once the pick is another day: This week
    await page.evaluate(() => { const L = RIG.shop.line; RIG.shop.line = function (k) { const v = L.apply(this, arguments); return k === "today" && v && v.day ? Object.assign({}, v, { when: "This week", day: "2026-12-05" }) : v; }; location.hash = "#/learn"; location.hash = "#/"; });
    await page.waitForSelector('[data-shop-line="today"] [data-line-when]');
    ok(await page.evaluate(() => document.querySelector('[data-shop-line="today"] [data-line-when]').textContent.trim()) === "This week", "and over a pick for another day it reads This week");
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // the library loads as the shop opens: Learn reads a real pick from it with
  // no visit to Learn first (Learn says "Knots and casts" until it is there)
  {
    const { ctx, page, errors } = await open();
    // (no idle-time loading in this phone: only opening the shop can bring the library)
    await ctx.addInitScript(() => { window.requestIdleCallback = function () { return 0; }; window.setTimeout = ((st) => function (f, ms) { return st.call(window, f, ms >= 1400 && ms <= 1600 ? 1e9 : ms); })(window.setTimeout); });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-shop-line="learn"]');
    await page.waitForFunction(() => window.RIG && RIG.library && RIG.guides, null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(300);
    const l = await page.evaluate(() => ({ lib: !!(RIG.library && RIG.guides), line: (document.querySelector('[data-shop-line="learn"] [data-line-text]') || {}).textContent, names: RIG.library ? RIG.shop.learnFirst().map((x) => x.name) : [] }));
    ok(l.lib && l.names.indexOf(l.line) !== -1, "opening the shop loads the library: Learn names a real knot or cast (" + l.line + ") with no visit to Learn first", l);
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // The contrast guard sizes a painted word by its own rendered size: a 40 unit
  // word under a 0.3 scale is a 12 px word and needs 4.5 to 1, not the 3 to 1 of
  // large type. (A pale grey word at about 3.6 to 1 passes only as large type.)
  {
    const { ctx, page } = await open();
    await page.goto(base + "#/learn", { waitUntil: "load" });
    await page.waitForSelector("#app");
    await page.evaluate(() => {
      document.getElementById("app").innerHTML = '<div style="background:#fff;padding:20px"><svg width="300" height="120" viewBox="0 0 300 120"><g transform="scale(.3)"><text x="10" y="80" font-size="40" fill="#8a8a8a">TINY WORD</text></g><text x="10" y="110" font-size="30" fill="#8a8a8a">BIG</text></svg></div>';
    });
    const u = await unreadable(page, "", { svg: true });
    ok(u.bad.some((b) => /TINY WORD/.test(b)) && !u.bad.some((b) => /BIG/.test(b)), "the contrast guard measures a painted word at its own size: a scaled-down word is judged as small type, a big one as large", u);
    await ctx.close();
  }
  // ---- no blank card band: the card is as tall as its rows ------------------
  // Jan 15 has no Get ready line: two rows, no room kept for a third, Today
  // no taller than its words; the picture moves down to sit on the shorter
  // card (the six things' foot 8 px over its top), at three sizes.
  for (const vp of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
    const tag = vp.width + "x" + vp.height, got = {};
    for (const [when, days] of [[NOW, DAYS], [JAN, JAN_DAYS]]) {
      const { ctx, page, errors } = await open({ viewport: vp, now: when, days });
      await page.goto(base, { waitUntil: "load" });
      await page.waitForSelector('[data-view="shop"] [data-shop-line="learn"]');
      await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(250);
      got[when === JAN ? "jan" : "nov"] = await page.evaluate(() => {
        const c = document.querySelector("[data-shop-lines]"), cb = c.getBoundingClientRect(), cs = getComputedStyle(c);
        const rs = [...c.querySelectorAll("[data-shop-line]")].map((r) => { const b = r.getBoundingClientRect(), s = getComputedStyle(r), tx = r.querySelector(".tx"); return { k: r.getAttribute("data-shop-line"), h: +b.height.toFixed(1), words: +(tx.getBoundingClientRect().height + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom)).toFixed(1) }; });
        const rods = document.querySelector('[data-view="shop"] svg.shop-art rect[data-spot="rods"]').getBoundingClientRect();
        return { card: +cb.height.toFixed(1), top: +cb.top.toFixed(1), pad: parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), rows: rs, keepFoot: +rods.bottom.toFixed(1) };
      });
      ok(!errors.length, tag + " " + (when === JAN ? "Jan 15" : "Nov 27") + ": no page errors", errors);
      await ctx.close();
    }
    const j = got.jan, n = got.nov, sum = (m) => m.rows.reduce((a, r) => a + r.h, 0);
    // (a row is never under a thumb's 44 px: a one-line row may be that tall with shorter words)
    ok(j.rows.length === 2 && j.card - sum(j) - j.pad <= 2 && j.rows.every((r) => r.h - r.words <= 4 || r.h <= 44.5), tag + ": no blank card band on a day with no Get ready line: two rows (" + j.rows.map((r) => r.k + " " + r.h + " for " + r.words).join(", ") + "), card " + j.card, j);
    ok(n.rows.length === 3 && j.card <= n.card - 40, tag + ": the card is shorter by the missing row (" + n.card + " with three, " + j.card + " with two)", [n.card, j.card]);
    ok(Math.abs(j.keepFoot - (j.top - 8)) <= 1 && Math.abs(n.keepFoot - (n.top - 8)) <= 1, tag + ": the six things' foot sits 8 px over the card's top either way (" + n.keepFoot + " over " + n.top + "; " + j.keepFoot + " over " + j.top + ")", [n, j]);
  }

  // ---- landscape scrolls: the card below the picture, every way in reachable ----
  for (const vp of [{ width: 844, height: 390 }, { width: 568, height: 320 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(200);
    const tag = vp.width + "x" + vp.height, b = await boxes(page);
    ok(b.sh > b.vh && b.lines.y >= b.shop.b - 1, tag + ": the card sits below the picture and the page scrolls (page " + b.sh + " in " + b.vh + ", card at " + Math.round(b.lines.y) + ", picture to " + Math.round(b.shop.b) + ")", { lines: b.lines, shop: b.shop, sh: b.sh });
    const out = b.things.filter((t) => t.box.y < b.dock.b - 0.5 || t.box.b > b.shop.b - 7.5).map((t) => t.id).concat(b.labels.filter((l) => l.box.y < b.dock.b || l.box.b > b.lines.y).map((l) => "plate " + l.id));
    ok(!out.length, tag + ": the six things and their plates are all in the picture, under the dock and over the card", out);
    const went = [], missed = [];
    for (const id of SPOTS) {
      await page.evaluate(() => { location.hash = "#/"; window.scrollTo(0, 0); });
      await page.waitForSelector('[data-view="shop"] [data-spot-label]'); await page.waitForTimeout(60);
      await page.click('[data-view="shop"] [data-spot-label="' + id + '"]', { timeout: 4000 }).catch(() => {});
      await page.waitForFunction((h) => location.hash === h, WANT[id][1], { timeout: 3000 }).catch(() => {});
      ((await page.evaluate(() => location.hash)) === WANT[id][1] ? went : missed).push("plate " + id);
      await page.evaluate(() => { location.hash = "#/"; window.scrollTo(0, 0); });
      await page.waitForSelector('[data-view="shop"] [data-spot-label]'); await page.waitForTimeout(60);
      const at = await onThing(page, id);
      if (at) await page.mouse.click(at.x, at.y);
      await page.waitForFunction((h) => location.hash === h, WANT[id][1], { timeout: 3000 }).catch(() => {});
      ((await page.evaluate(() => location.hash)) === WANT[id][1] ? went : missed).push("thing " + id + (at ? "" : " (no point on it)"));
    }
    ok(went.length === 12 && !missed.length, tag + ": all six ways in, plate and thing, open their places", missed.length ? missed : went);
    // scrolled down, the three lines answer
    await page.evaluate(() => { location.hash = "#/"; });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"]');
    await page.click('[data-shop-line="ready"]', { timeout: 4000 }).catch(() => {});
    await page.waitForFunction(() => /#\/trips\/~/.test(location.hash), null, { timeout: 4000 }).catch(() => {});
    ok(/#\/trips\/~steelhead-tokul\/gear$/.test(page.url()), tag + ": scrolled down, Get ready opens its gear", page.url());
    ok(!errors.length, tag + ": no page errors in landscape", errors);
    await ctx.close();
  }

  // ---- short phones: nothing lies under the card, with the longest real pick ----
  for (const vp of [{ width: 320, height: 568 }, { width: 341, height: 568 }, { width: 375, height: 548 }, { width: 360, height: 560 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"]');
    // (fix round 2) the real day (Nov 27: Squid, Redondo, Thursday evening):
    // the read stays on one line and its time window shows whole, never cut
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(250);
    const real = await timeShown(page);
    ok(/^Thursday evening, Go, best/.test(real.read || "") && !real.cut.length && real.lines === 1, vp.width + "x" + vp.height + ": the real day's read keeps its time window whole on one line (" + real.read + ": " + real.time + ")", real);
    // (fix round 3) and its day shows too, whole (a day word steps down, never cut)
    const realNow = await readNow(page);
    ok(/^Thu/.test(realNow.shown) && !realNow.cut.length && realNow.shown.indexOf(real.time) !== -1, vp.width + "x" + vp.height + ": the real day's read shows its day and its time, no word cut (" + realNow.shown + ")", realNow);
    const head = await longest(page);
    await page.waitForFunction((h) => { const e = document.querySelector('[data-shop-line="today"] [data-line-head]'); return e && e.textContent === h; }, head);
    await page.waitForTimeout(250);
    const tag = vp.width + "x" + vp.height, b = await boxes(page);
    const under = b.labels.filter((l) => l.box.b > b.lines.y + 0.01).map((l) => "plate " + l.id + " " + l.box.b.toFixed(1)).concat(b.spots.filter((s) => s.box.b > b.lines.y + 0.01).map((s) => "tap " + s.id + " " + s.box.b.toFixed(1)));
    ok(!under.length, tag + ": with the longest pick (" + head + ") no plate or tap area lies under the card (its top " + b.lines.y.toFixed(1) + ")", under);
    const hidden = b.things.filter((t) => t.box.y < b.dock.b - 0.5 || t.box.b > b.lines.y - 7.5).map((t) => t.id);
    ok(!hidden.length && b.sh <= b.vh + 1, tag + ": the six things stay in full view over the card, and the page does not scroll", { hidden, sh: b.sh, vh: b.vh });
    // (fix round 1) and every tap area still holds a thumb's 44 px: on a short
    // screen the card never grows past what that leaves (Today's head and its
    // read take one line each there, so any pick makes the same card)
    const thin = b.spots.filter((x) => x.box.w < 44 - 0.01 || x.box.h < 44 - 0.01).map((x) => x.id + " " + x.box.w.toFixed(1) + "x" + x.box.h.toFixed(1));
    ok(b.spots.length === 6 && !thin.length, tag + ": with the longest pick every tap area is still at least 44 by 44 (card " + b.lines.h.toFixed(1) + " tall)", thin);
    const long = await timeShown(page);
    ok(!long.cut.length && long.lines === 1, tag + ": and the longest pick's read keeps its time window whole on one line (" + long.read + ")", long);
    // (fix round 3) a river pick with no gauge reading (read.js: "No river
    // reading yet, " and its hours), today's own and another day's, and the
    // hours across noon: the time window whole on one line, no word cut to a
    // dot dot dot (a word that steps down goes whole), the call's words
    // there, the day where its short name fits, and on the same card every
    // tap keeps its 44 px (Get ready still in its long form)
    for (const c of NOREAD) {
      await readAs(page, c.v);
      const t = await timeShown(page), s = await readNow(page), bb = await boxes(page);
      const thin3 = bb.spots.filter((x) => x.box.w < 44 - 0.01 || x.box.h < 44 - 0.01).map((x) => x.id + " " + x.box.w.toFixed(1) + "x" + x.box.h.toFixed(1));
      ok(!t.cut.length && t.lines === 1 && !s.cut.length && s.shown.indexOf(t.time) !== -1 && c.say.test(s.shown) && (!c.day || c.day.test(s.shown)),
        tag + ", " + c.name + ": the time window whole on one line, no word cut" + (c.day ? ", the day shown" : "") + " (" + s.shown + ")", { t, s });
      ok(bb.spots.length === 6 && !thin3.length && Math.abs(bb.lines.h - b.lines.h) < 0.6, tag + ", " + c.name + ": the card as tall (" + bb.lines.h.toFixed(1) + ") and every tap still at least 44 by 44", { thin3, h: bb.lines.h, was: b.lines.h });
    }
    // and a change of width and back (a phone turned; the app fits its other
    // lines again then) leaves the read's own words and its step as they were
    {
      const c = NOREAD[NOREAD.length - 1], before = await readNow(page);
      await page.setViewportSize({ width: vp.width + 24, height: vp.height });
      await page.waitForTimeout(200);
      await page.setViewportSize(vp);
      await page.waitForTimeout(250);
      const after = await readNow(page), t = await timeShown(page);
      ok(after.line === c.v.line && after.shown === before.shown && after.step === before.step && !after.cut.length && !t.cut.length, tag + ": a change of width and back leaves the read as it was (" + after.shown + ")", { before, after, t });
    }
    ok(!errors.length, tag + ": no page errors with the longest pick", errors);
    await ctx.close();
  }

  // ---- (fix round 3) where the read has room, it is said in full ----
  // On a tall phone Today's read may take two lines: the longest one there
  // is said word for word, no step taken; on a narrow one taller than the
  // short screens its time window is whole within its two lines.
  for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 700 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"]');
    await page.waitForTimeout(250);
    const tag = vp.width + "x" + vp.height, worst = NOREAD[NOREAD.length - 1];
    await readAs(page, worst.v);
    const t = await timeShown(page), s = await readNow(page);
    if (vp.width === 390) ok(s.shown === worst.v.line && !s.step && !s.cut.length && !t.cut.length && t.lines <= 2, tag + ": with room the read is said in full, no word stepped down (" + s.shown + ")", { t, s });
    else ok(!t.cut.length && t.lines <= 2 && !s.cut.length && s.shown.indexOf(t.time) !== -1, tag + ": in its two lines the read keeps its time window whole, no word cut (" + s.shown + ")", { t, s });
    ok(!errors.length, tag + ": no page errors", errors);
    await ctx.close();
  }

  // ---- (fix round 1) landscape: scrolled down, a refit keeps the picture ----
  // The dock is sticky: scrolled down, it stays at the screen's top while
  // the box goes up with the page. A refit then (a phone's bar folding away
  // fires resize; the forecast landing) measures the dock where it stands in
  // the page, so back at the top the picture is as big as before. Under the
  // picture and the card the page is the shop's own dark, never the water
  // scene behind the app.
  for (const vp of [{ width: 844, height: 390 }, { width: 568, height: 320 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    let release; const gate = new Promise((r) => { release = r; });
    await ctx.route(/api\.open-meteo\.com/, async (route) => { await gate; await route.fallback(); });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForTimeout(250);
    const tag = vp.width + "x" + vp.height;
    const fitNow = () => page.evaluate(() => {
      const M = document.querySelector('[data-view="shop"] svg.shop-art').getScreenCTM(), t = {};
      document.querySelectorAll('[data-view="shop"] svg.shop-art rect[data-spot]').forEach((r) => { const b = r.getBoundingClientRect(); t[r.getAttribute("data-spot")] = [+b.width.toFixed(1), +b.height.toFixed(1)]; });
      return { s: +M.a.toFixed(4), keepTop: +(M.d * RIG.shop.room.keep[1] + M.f).toFixed(1), taps: t, sy: scrollY };
    });
    const m0 = await fitNow();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
    const sy = await page.evaluate(() => scrollY);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.waitForTimeout(200);
    release();
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    const m1 = await fitNow();
    const moved = Object.keys(m0.taps).filter((id) => !m1.taps[id] || Math.abs(m0.taps[id][0] - m1.taps[id][0]) > 0.5 || Math.abs(m0.taps[id][1] - m1.taps[id][1]) > 0.5);
    ok(sy > 40 && m0.s > 0.2 && Math.abs(m1.s - m0.s) < 0.002 && Math.abs(m1.keepTop - m0.keepTop) < 0.6 && !moved.length,
      tag + ": a resize and the forecast landing while scrolled down " + sy + " px leave the picture as it was (scale " + m0.s + " then " + m1.s + "; taps " + Object.keys(m1.taps).map((id) => id + " " + m1.taps[id].join("x")).join(", ") + ")", { m0, m1, moved });
    if (vp.width === 844) ok(Object.values(m1.taps).every((t) => t[0] >= 44 - 0.01 && t[1] >= 44 - 0.01), tag + ": and every tap area is still at least 44 by 44", m1.taps);
    // the sky band over the picture is as wide as the picture: its foot never shows beside it as a hard line
    const band = await page.evaluate(() => { const k = document.querySelector('[data-view="shop"] svg.shop-sky'), M = document.querySelector('[data-view="shop"] svg.shop-art').getScreenCTM(), b = k.getBoundingClientRect(); return { x: b.left, r: b.right, h: b.height, px: Math.max(0, M.e), pr: Math.min(innerWidth, M.e + 1080 * M.a) }; });
    ok(band.h === 0 || (band.x >= band.px - 0.6 && band.r <= band.pr + 0.6), tag + ": the sky band runs no wider than the picture (band " + Math.round(band.x) + " to " + Math.round(band.r) + ", picture " + Math.round(band.px) + " to " + Math.round(band.pr) + ")", band);
    // the gap between the picture and the card, and the page under the card,
    // across the whole column: the shop's own dark (never lighter than it)
    const g = await page.evaluate(() => {
      const v = document.querySelector('[data-view="shop"]'), sh = document.querySelector("[data-shop]").getBoundingClientRect(), c = document.querySelector("[data-shop-lines]").getBoundingClientRect(), vb = v.getBoundingClientRect();
      const cx = document.createElement("canvas").getContext("2d"); cx.fillStyle = "#000"; cx.fillStyle = getComputedStyle(document.querySelector("[data-shop]")).backgroundColor; cx.fillRect(0, 0, 1, 1);
      return { dark: [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3), shop: { x: sh.left, r: sh.right, b: sh.bottom }, card: { x: c.left, y: c.top, r: c.right, b: c.bottom }, col: { x: vb.left, r: vb.right }, page: document.documentElement.scrollHeight };
    });
    const full = decodePng(await page.screenshot({ fullPage: true }));
    const Ld = L4(g.dark), light = [];
    for (let y = Math.ceil(g.shop.b) + 1; y < full.h - 1; y++) for (let x = Math.ceil(g.col.x) + 2; x < Math.floor(g.col.r) - 2; x += 2) {
      if (x >= g.card.x - 1 && x <= g.card.r + 1 && y >= g.card.y - 1 && y <= g.card.b + 1) continue;
      const i = (y * full.w + x) * full.bpp, L = L4([full.px[i], full.px[i + 1], full.px[i + 2]]);
      if (L - Ld > 10) light.push(x + "," + y + " L" + Math.round(L));
    }
    ok(!light.length, tag + ": under the picture and round the card the page is the shop's dark (L " + Math.round(Ld) + "), no scene showing through (" + light.length + " lighter points" + (light.length ? ", first " + light.slice(0, 4).join(" ") : "") + ")", light.slice(0, 12));
    ok(!errors.length, tag + ": no page errors refitting while scrolled", errors);
    await ctx.close();
  }

  // ---- (fix round 1) the picture's sides: a feather, never over its things ----
  // Where a side of the picture shows it feathers into the dark over a few
  // px; the rods, the pegboard and its twelve hooks show as painted (the
  // screen with the fade and without it differ only in that feather).
  for (const vp of [{ width: 320, height: 568 }, { width: 341, height: 568 }, { width: 768, height: 1024 }, { width: 844, height: 390 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await picReady(page);
    const tag = vp.width + "x" + vp.height;
    const g = await page.evaluate(() => {
      const a = document.querySelector('[data-view="shop"] svg.shop-art'), M = a.getScreenCTM(), room = RIG.shop.room, edge = document.querySelector('[data-view="shop"] .shop-edge');
      const fade = Math.max(parseFloat(getComputedStyle(a).getPropertyValue("--fade")) || 0, edge ? parseFloat(getComputedStyle(edge).getPropertyValue("--fade")) || 0 : 0);
      const map = (q) => ({ x: M.a * q[0] + M.e, y: M.d * q[1] + M.f, r: M.a * q[2] + M.e, b: M.d * q[3] + M.f });
      const hooks = [...a.querySelectorAll("[data-hook]")].map((h) => { const b = h.getBoundingClientRect(); return { x: b.left, r: b.right }; });
      return { fade, pic: map([0, 0, 1080, 1920]), rods: map(room.things.rods.rect), peg: map(room.things.pegboard.rect), hooks, vw: innerWidth, vh: innerHeight };
    });
    const L = Math.max(0, g.pic.x), R = Math.min(g.vw, g.pic.r);
    const under = g.hooks.filter((h) => h.x < L + g.fade || h.r > R - g.fade).length;
    ok(g.hooks.length === 12 && !under && g.fade <= 4, tag + ": all twelve pegboard hooks are in plain view, none under the side fade (" + g.fade + " px)", { under, fade: g.fade, L, R, hooks: g.hooks.slice(0, 3) });
    // the screen as it is, and with the picture's fades taken off
    const clipOf = (q) => { const x = Math.max(0, Math.floor(q.x)), y = Math.max(0, Math.floor(q.y)); return { x, y, width: Math.max(1, Math.min(g.vw, Math.ceil(q.r)) - x), height: Math.max(1, Math.min(g.vh, Math.ceil(q.b)) - y) }; };
    const diffOf = async (q) => {
      const clip = clipOf(q), on = decodePng(await page.screenshot({ clip }));
      const bare = await page.addStyleTag({ content: '[data-view="shop"] svg.shop-art{-webkit-mask-image:none!important;mask-image:none!important}[data-view="shop"] .shop-edge{display:none!important}' });
      await page.waitForTimeout(60);
      const off = decodePng(await page.screenshot({ clip }));
      await bare.evaluate((n) => n.remove());
      let worst = 0, at = null;
      for (let y = 0; y < on.h; y++) for (let x = 0; x < on.w; x++) {
        const X = clip.x + x + 0.5;
        if (X < L + 5 || X > R - 5) continue;   // (the feather itself: 4 px at most, and the px it ends on)
        const i = (y * on.w + x) * on.bpp, d = Math.max(Math.abs(on.px[i] - off.px[i]), Math.abs(on.px[i + 1] - off.px[i + 1]), Math.abs(on.px[i + 2] - off.px[i + 2]));
        if (d > worst) { worst = d; at = [clip.x + x, clip.y + y]; }
      }
      return { worst, at };
    };
    const rods = await diffOf(g.rods), peg = await diffOf(g.peg);
    ok(rods.worst <= 3 && peg.worst <= 3, tag + ": the rods and the pegboard show as painted, the fade on neither (most changed by it: rods " + rods.worst + ", pegboard " + peg.worst + ")", { rods, peg });
    ok(!errors.length, tag + ": no page errors at the picture's sides", errors);
    await ctx.close();
  }

  // ---- (fix round 2) the picture's sides fade softly, the sky band's too ----
  // Where a side of the picture shows (short phones, landscape, the column
  // on a tablet) it never ends on a hard edge: across each side, over the
  // px lying wholly from 36 px past it to the inner end of its 3 px feather,
  // no px is more than 40 lighter or darker than the next (inside the
  // picture, no more than the bare painting itself steps between the same
  // two px, and 4 for the blend, where that is more: its rods' crisp lines
  // stay as painted), row by row from
  // the dock (or the sky band's top) to the six things' foot, under all
  // four pictures; the sky band's sides and its corner on the painting are
  // in those rows on a tablet. More than 40 px out the page is the plain
  // dark. (A raw line of the painting past its fade, fix round 1's finding,
  // is such a step too.)
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 560 }, { width: 375, height: 548 }, { width: 768, height: 1024 }, { width: 844, height: 390 }, { width: 568, height: 320 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const tag = vp.width + "x" + vp.height, seen = [];
    for (const id of ["golden", "bright", "rain", "night"]) {
      await sky(page, id);
      await picReady(page);
      const g = await page.evaluate(() => {
        const a = document.querySelector('[data-view="shop"] svg.shop-art'), M = a.getScreenCTM(), K = RIG.shop.room.keep, k = document.querySelector('[data-view="shop"] svg.shop-sky');
        const plates = [...document.querySelectorAll('[data-view="shop"] [data-spot-label], [data-view="shop"] [data-shop-going], [data-view="shop"] [data-shop-ready]')].map((p) => { const b = p.getBoundingClientRect(); return [b.left - 3, b.top - 3, b.right + 3, b.bottom + 3]; });
        const cx = document.createElement("canvas").getContext("2d"); cx.fillStyle = "#000"; cx.fillStyle = getComputedStyle(document.querySelector("[data-shop]")).backgroundColor; cx.fillRect(0, 0, 1, 1);
        const kb = k ? k.getBoundingClientRect() : null, c = document.querySelector("[data-shop-lines]").getBoundingClientRect();
        return { x0: M.e, x1: M.e + 1080 * M.a, top: kb && kb.height ? Math.min(kb.top, M.f) : M.f, y1: M.d * K[3] + M.f, card: c.top, plates, dock: document.querySelector(".dock").getBoundingClientRect().bottom, vw: innerWidth, dark: [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3) };
      });
      const img = decodePng(await page.screenshot()), Lx = (x, y) => { const i = (y * img.w + x) * img.bpp; return L4([img.px[i], img.px[i + 1], img.px[i + 2]]); };
      // (the bare painting: no fade on its sides, nothing past them)
      const bareCss = await page.addStyleTag({ content: '[data-view="shop"] svg.shop-art{-webkit-mask-image:none!important;mask-image:none!important}[data-view="shop"] .shop-halo{display:none!important}' });
      await page.waitForTimeout(60);
      const bare = decodePng(await page.screenshot()), Bx = (x, y) => { const i = (y * bare.w + x) * bare.bpp; return L4([bare.px[i], bare.px[i + 1], bare.px[i + 2]]); };
      await bareCss.evaluate((n) => n.remove());
      await page.waitForTimeout(60);
      const Ld = L4(g.dark), sides = [];
      if (g.x0 > 0.5) sides.push([-1, g.x0]);
      if (g.x1 < g.vw - 0.5) sides.push([1, g.x1]);
      let rows = 0, worstStep = 0, worstFar = 0, at = null;
      for (let y = Math.ceil(Math.max(g.top, g.dock + 2)); y < Math.floor(Math.min(g.y1, g.card - 2)); y++) {
        for (const [side, e] of sides) {
          // (the px lying wholly in the side's treatment: from 36 px past it to
          // its feather's inner end, 3 px in; past that the painting shows as
          // painted, its rods' own crisp lines and all)
          const lo = side < 0 ? e - 36 : e - 3, hi = side < 0 ? e + 3 : e + 36, xs = [];
          for (let x = Math.max(0, Math.ceil(lo)); x + 1 <= hi && x < img.w; x++) xs.push(x);
          if (g.plates.some((p) => y >= p[1] && y <= p[3] && Math.min(...xs) <= p[2] && Math.max(...xs) >= p[0])) continue;
          rows++;
          for (let k = 1; k < xs.length; k++) {
            const a = xs[k - 1], c = xs[k], inside = side < 0 ? a >= e : c + 1 <= e, own = inside ? Math.abs(Bx(c, y) - Bx(a, y)) : 0;
            // (measured against 40: a step the painting has itself is allowed its own size and 4)
            const st = Math.abs(Lx(c, y) - Lx(a, y)) - Math.max(0, own + 4 - 40);
            if (st > worstStep) { worstStep = st; at = [id, c, y]; }
          }
          for (let x = side < 0 ? Math.floor(e - 41) : Math.ceil(e + 40); x >= 0 && x < img.w && Math.abs(x + 0.5 - e) <= 120; x += side < 0 ? -1 : 1) worstFar = Math.max(worstFar, Lx(x, y) - Ld);
        }
      }
      seen.push({ id, rows, sides: sides.length, worstStep: Math.round(worstStep), worstFar: Math.round(worstFar), at });
    }
    // (the whisper of tooth over the shop lifts its dark by up to about 10 at night, when the ink is light)
    const bad = seen.filter((x) => x.rows < 60 || !x.sides || x.worstStep > 40 || x.worstFar > 14);
    ok(!bad.length, tag + ": under all four pictures each side of the picture fades softly into the dark (largest step from one px to the next across it " + Math.max(...seen.map((x) => x.worstStep)) + ", 40 at most) and past 40 px the page is the plain dark (lightest " + Math.max(...seen.map((x) => x.worstFar)) + " over it)", seen);
    ok(!errors.length, tag + ": no page errors at the picture's sides", errors);
    await ctx.close();
  }

  // ---- (fix round 1) the sky meets the painting softly, and is only sky ----
  // By day the painting's top (the door's underside) fades into the sky band
  // over it, never a straight cut; the band draws no ridge or firs. A dark sky
  // (dusk too) shows the lamp-lit night picture.
  for (const [vp, ids] of [[{ width: 390, height: 844 }, ["golden", "rain", "bright"]], [{ width: 768, height: 1024 }, ["golden"]]]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const tag = vp.width + "x" + vp.height, seams = [];
    for (const id of ids) {
      await sky(page, id);
      await picReady(page);
      const g = await page.evaluate(() => {
        const a = document.querySelector('[data-view="shop"] svg.shop-art'), M = a.getScreenCTM(), b = a.getBoundingClientRect();
        return { top: M.f, x0: Math.max(b.left, M.e) + 24, x1: Math.min(b.right, M.e + 1080 * M.a) - 24, drawn: document.querySelectorAll('[data-view="shop"] svg.shop-sky .w-l1, [data-view="shop"] svg.shop-sky .w-l2, [data-view="shop"] svg.shop-sky .w-mist').length };
      });
      const img = decodePng(await page.screenshot()), row = (y) => L4(avg(pxs(img, { x: g.x0, y, r: g.x1, b: y + 1 })));
      let step = 0, at = null;
      for (let y = Math.max(1, Math.round(g.top) - 10); y < Math.round(g.top) + 44; y++) { const d = Math.abs(row(y) - row(y - 1)); if (d > step) { step = d; at = y; } }
      seams.push({ id, top: Math.round(g.top), step: +step.toFixed(1), at, drawn: g.drawn, over: Math.round(row(Math.round(g.top) - 12)), under: Math.round(row(Math.round(g.top) + 44)) });
    }
    const bad = seams.filter((x) => x.step > 16 || x.drawn);
    ok(!bad.length, tag + ": the painting's top fades into the sky band, no straight cut (largest step from one px row to the next: " + seams.map((x) => x.id + " " + x.step).join(", ") + "), and the band draws no ridge or firs", seams);
    ok(!errors.length, tag + ": no page errors at the sky's join", errors);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const got = [];
    for (const id of ["dusk", "firstLight", "dawn"]) { await sky(page, id); const p = await picNow(page); got.push(id + " " + p.file + (p.file === p.want ? "" : " (wants " + p.want + ")")); }
    ok(got.join() === "dusk img/shop-night.webp,firstLight img/shop-night.webp,dawn img/shop-golden.webp", "dusk and first light (dark skies, the lamps on) show the night picture; dawn the golden one (" + got.join(", ") + ")", got);
    ok(!errors.length, "no page errors at dusk", errors);
    await ctx.close();
  }

  // ---- picture fails: offline with an empty cache, a bad file, blocked -----
  // The plates and taps still work on a plain dark wall from the sky's own
  // colours; nothing throws.
  for (const how of ["blocked", "broken"]) {
    const { ctx, page, errors } = await open();
    await ctx.route(/\/rigs\/img\/shop-[a-z]+\.webp/, (r) => (how === "blocked" ? r.abort() : r.fulfill({ status: 200, contentType: "image/webp", body: "not a picture" })));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const a = document.querySelector('[data-view="shop"] svg.shop-art'), cs = a ? getComputedStyle(a) : null;
      const cx = document.createElement("canvas").getContext("2d"); cx.fillStyle = "#000"; cx.fillStyle = cs ? cs.backgroundColor : "#fff"; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data;
      return { labels: document.querySelectorAll('[data-view="shop"] [data-spot-label]').length, taps: document.querySelectorAll('[data-view="shop"] svg.shop-art a rect[data-spot]').length, wall: [d[0], d[1], d[2], d[3]], rows: document.querySelectorAll("[data-shop-line]").length };
    });
    ok(m.labels === 6 && m.taps === 6 && m.rows >= 2, how + " picture: the six plates, six tap areas and the lines still stand", m);
    ok(m.wall[3] === 255 && L4(m.wall) < 90, how + " picture: they stand on a plain dark wall (" + m.wall.slice(0, 3).join(",") + ")", m.wall);
    const u = await unreadable(page, '[data-view="shop"] [data-shop]', { svg: true });
    ok(u.n >= 6 && !u.bad.length, how + " picture: every plate still reads on the wall", u.bad);
    await page.click('[data-view="shop"] [data-spot-label="pegboard"]', { timeout: 4000 }).catch(() => {});
    await page.waitForFunction(() => location.hash === "#/gear", null, { timeout: 3000 }).catch(() => {});
    const h1 = await page.evaluate(() => location.hash);
    await page.evaluate(() => { location.hash = "#/"; });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const at = await onThing(page, "kayaks");
    if (at) await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => location.hash === "#/trips", null, { timeout: 3000 }).catch(() => {});
    const h2 = await page.evaluate(() => location.hash);
    ok(h1 === "#/gear" && h2 === "#/trips", how + " picture: a plate and a tap area still open their places (" + h1 + ", " + h2 + ")", [h1, h2]);
    ok(!errors.length, how + " picture: no page errors", errors);
    await ctx.close();
  }

  // ---- offline: the four pictures are in the shell, and come with no signal ----
  {
    const sw = readFileSync(resolve(ROOT, "rigs", "sw.js"), "utf8"), shell = (/const SHELL = \[([\s\S]*?)\];/.exec(sw) || [])[1] || "";
    const four = ["shop-night", "shop-golden", "shop-bright", "shop-rain"].map((f) => "/rigs/img/" + f + ".webp");
    ok(four.every((f) => shell.indexOf('"' + f + '"') !== -1), "sw.js SHELL lists the four pictures", four.filter((f) => shell.indexOf('"' + f + '"') === -1));
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles" });
    await fake(ctx, { days: DAYS, now: NOW });
    const page = await ctx.newPage(); watchPics(page); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.evaluate(async () => {
      const wait = new Promise((r) => setTimeout(() => r(null), 8000));
      await Promise.race([navigator.serviceWorker.ready, wait]);
      for (let i = 0; i < 80 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100));
    });
    const cached = await page.evaluate(async (four) => { const out = []; for (const f of four) out.push(!!(await caches.match(f))); return out; }, four);
    ok(cached.length === 4 && cached.every(Boolean), "after one open with signal the four pictures are in the offline cache", cached);
    await ctx.setOffline(true);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(600);
    const p = await picNow(page), lift = await picLift(page);
    ok(!!p.want && p.file === p.want && lift >= 20, "offline, the shop opens with its picture (" + p.file + ", the white kayak " + lift.toFixed(1) + " off the wall)", { p, lift });
    ok(!errors.length, "no page errors offline", errors);
    await ctx.close();
  }

  // The trip chip holds still under a press: a press anywhere on its face
  // (its left end, its top edge) or in the ring round it opens Hot Trips, by
  // mouse and by a finger.
  for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) for (const where of ["left", "top", "ring", "touch"]) {
    if (where === "touch" && vp.width !== 390) continue;
    const ctx = await browser.newContext({ viewport: vp, timezoneId: "America/Los_Angeles", serviceWorkers: "block", hasTouch: where === "touch", isMobile: where === "touch" });
    await fake(ctx, { days: DAYS, now: NOW });
    await tripGoing(ctx);
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-going]');
    await page.waitForTimeout(150);
    const box = () => page.evaluate(() => { const r = document.querySelector("[data-shop-going]").getBoundingClientRect(); return { x: +r.left.toFixed(1), y: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1) }; });
    const b = await box(), pt = where === "top" ? [(b.x + b.r) / 2, b.y + 3] : where === "ring" ? [b.x - 2, (b.y + b.b) / 2] : [b.x + 4, (b.y + b.b) / 2];
    let pressed = b;
    if (where === "touch") { await page.touchscreen.tap(pt[0], pt[1]); }
    else { await page.mouse.move(pt[0], pt[1]); await page.mouse.down(); pressed = await box(); await page.mouse.up(); }
    await page.waitForFunction(() => /#\/trips$/.test(location.hash), null, { timeout: 2500 }).catch(() => {});
    const tag = vp.width + "x" + vp.height;
    ok(Math.abs(pressed.x - b.x) <= 1.5 && Math.abs(pressed.y - b.y) <= 1.5 && /#\/trips$/.test(page.url()), tag + ": a " + (where === "touch" ? "finger's tap at the trip chip's left end" : "press at the trip chip's " + (where === "ring" ? "ring, just left of it" : where === "top" ? "top edge" : "left end")) + " opens Hot Trips, the chip holding still (moved " + (pressed.x - b.x).toFixed(1) + ", " + (pressed.y - b.y).toFixed(1) + ")", { b, pressed, url: page.url() });
    ok(!errors.length, tag + " " + where + ": no page errors", errors);
    await ctx.close();
  }

  // The trip chip's focus ring reads at 3 to 1 against the painting round it
  // under all eight skies (it is the first stop for the Tab key while a trip
  // is going), as the plates' two-tone ring does.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    await tripGoing(ctx);
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-going]');
    const rings = [];
    for (const id of SKIES) {
      await sky(page, id);
      await page.waitForSelector('[data-view="shop"] [data-shop-going]');
      await page.waitForTimeout(60);
      const flat = decodePng(await page.screenshot());
      await page.focus("[data-shop-going]");
      const r = await page.evaluate(() => { const l = document.activeElement, cs = getComputedStyle(l), b = l.getBoundingClientRect(); const cx = document.createElement("canvas").getContext("2d"); const rgb = (c) => { cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const sh = /((?:rgba?|color|oklab|oklch|lab|lch)\([^)]*\)|#[0-9a-f]+)[^,]*?0px 0px 0px (\d+(?:\.\d+)?)px/i.exec(cs.boxShadow) || /0px 0px 0px (\d+(?:\.\d+)?)px ((?:rgba?|color|oklab|oklch|lab|lch)\([^)]*\))/i.exec(cs.boxShadow);
        return { going: l.hasAttribute("data-shop-going"), fv: l.matches(":focus-visible"), outline: rgb(cs.outlineColor), ow: parseFloat(cs.outlineWidth), off: parseFloat(cs.outlineOffset), halo: sh ? rgb(/^\d/.test(sh[1]) ? sh[2] : sh[1]) : null, box: { x: b.left, y: b.top, r: b.right, b: b.bottom } }; });
      const o = r.off + r.ow + 2;
      const sides = [[r.box.x - o - 5, r.box.y, r.box.x - o, r.box.b], [r.box.r + o, r.box.y, r.box.r + o + 5, r.box.b], [r.box.x, r.box.y - o - 5, r.box.r, r.box.y - o], [r.box.x, r.box.b + o, r.box.r, r.box.b + o + 5]].map(([x, y, rr, bb]) => avg(pxs(flat, { x, y, r: rr, b: bb })));
      const worst = Math.min(...sides.map((c) => Math.max(contrast(r.outline, c), r.halo ? contrast(r.halo, c) : 0)));
      rings.push({ sky: id, ok: r.going && r.fv && r.ow >= 3 && worst >= 3 && (!r.halo || contrast(r.outline, r.halo) >= 3), worst: +worst.toFixed(2), outline: r.outline, halo: r.halo });
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
    }
    const weak = rings.filter((x) => !x.ok);
    ok(rings.length === 8 && !weak.length, "the trip chip's focus ring reads at 3 to 1 against the painting round it under all eight skies (worst " + Math.min(...rings.map((x) => x.worst)) + ")", weak.length ? weak : rings.map((x) => x.sky + " " + x.worst));
    ok(!errors.length, "no page errors focusing the trip chip", errors);
    await ctx.close();
  }

  // ---- Task 4: Gear, Catches, deep links, the welcome ----------------------
  // The crew, as this phone holds it (stubs on the real crew.js's reads).
  const CREW_STUB = () => {
    const cr = { me: { id: "u", name: "Coach" }, crew: { id: "c", name: "ZZTEST crew" }, members: [], sms: true, trips: [
      { id: "t1", date: "2026-11-22", status: "done", title: "Chum on the Green", going: [], counts: { catches: 2 } },
      { id: "t2", date: "2026-11-26", status: "done", title: "Squid at Redondo", going: [], counts: { catches: 1 } },
      { id: "t3", date: "2026-11-29", status: "idea", title: "Nothing yet", going: [], counts: { catches: 0 } },
      { id: "t4", date: "2026-11-24", status: "done", title: "Pinks at Dash Point", going: [], counts: { catches: 2 } },
      { id: "t5", date: "2026-11-20", status: "done", title: "Pier night", going: [], counts: { catches: 1 } }] };
    const by = (n) => ({ id: "x" + n, name: n + " Grande", phone: "+12535550147", email: n + "@example.com" });
    const whole = {
      t1: { trip: cr.trips[0], catches: [
        { id: "k1", species: "Chum", lengthIn: 24.5, weightLb: null, by: by("Russell"), at: "2026-11-22T17:00:00-08:00" },
        { id: "k2", species: "Coho", lengthIn: null, weightLb: null, by: by("Heidi"), at: "2026-11-22T19:30:00-08:00" }] },
      t2: { trip: cr.trips[1], catches: [{ id: "k3", species: "Squid", lengthIn: null, weightLb: 1.5, by: by("Coach"), at: "2026-11-26T21:10:00-08:00", photoUrl: "https://example.invalid/never-fetched.jpg" }] },
      t3: { trip: cr.trips[2], catches: [] },
      // a trip whose catches this phone never opened: counted, not cached (no cachedTrip)
      t4: null,
      // incomplete catches: no 'at', and a zero size
      t5: { trip: cr.trips[4], catches: [{ id: "k9", species: "Pink", lengthIn: 0, weightLb: 0, by: by("Heidi"), at: null }] } };
    RIG.crew.session = () => ({ token: "t", userId: "u" });
    RIG.crew.cached = () => cr;
    RIG.crew.cachedTrip = (id) => whole[id] || null;
  };
  const goHash = (page, h) => page.evaluate((h) => { location.hash = "#/learn"; location.hash = h; }, h);

  // gear screen: the next season first (the shop's own pick, no 30 day limit), then the week's trips
  for (const [label, now, days] of [["Nov 27 (steelhead opens Dec 1)", NOW, DAYS], ["Jan 15 (nothing opens within 30 days)", JAN, JAN_DAYS]]) {
    const { ctx, page, errors } = await open({ now, days });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"], [data-view="shop"] [data-shop-lines]');
    await page.waitForTimeout(400);
    const ready = (await rows(page)).filter((r) => r.k === "ready")[0] || null;
    const want = await page.evaluate((t) => { const b = RIG.shop.nextSeason({ today: t }, 400); return b && { id: b.plan.id, need: b.run.gear.filter((g) => g.s === "need").length, check: b.run.gear.filter((g) => g.s === "check").length, have: b.run.gear.filter((g) => g.s === "have").length, fish: b.fish, when: b.when }; }, now.toISOString().slice(0, 10) === "2026-11-27" ? "2026-11-27" : "2027-01-15");
    ok(want && want.need + want.check > 0, label + ": there is a next season with gear to get or check", want);
    const dockHome = await page.evaluate(() => !!document.querySelector("[data-home]"));
    await goHash(page, "#/gear");
    await page.waitForSelector('[data-view="gear"]');
    await page.waitForTimeout(500);
    const g = await page.evaluate(() => {
      const v = document.querySelector('[data-view="gear"]'), first = v.querySelector("[data-gear-season]");
      const rowOf = (e) => ({ k: e.getAttribute("data-gear-row"), href: e.getAttribute("href"), text: e.textContent.replace(/\s+/g, " ").trim() });
      const own = first ? [...first.querySelectorAll("[data-gear-row]")].map(rowOf) : [];
      const sc = document.getElementById("scene"), fl = v.querySelector(".float"), hero = v.querySelector(".hero");
      const back = v.querySelector("[data-up]");
      const runs = [...v.querySelectorAll("[data-gear-run]")].map((e) => e.getAttribute("data-gear-run"));
      return { shop: !!document.querySelector('[data-view="shop"]'), first: first && first.getAttribute("data-gear-season"), head: first ? (first.querySelector("[data-gear-head] .names") || {}).textContent : "",
        n: first ? (first.querySelector("[data-gear-n]") || {}).textContent : "",
        hero: first ? { plate: !!first.querySelector("[data-plate]"), big: !!first.querySelector(".bignum"), pips: first.querySelectorAll(".pips i").length, wash: /\bwash-/.test((first.querySelector("[data-gear-head]") || {}).className || "") } : null,
        sections: v.querySelectorAll("section.grp").length, again: v.querySelectorAll("[data-gear-again]").length, sameList: /Same list as/.test(v.innerText),
        tripHeads: [...v.querySelectorAll("[data-gear-trip] h2")].map((h) => h.textContent.replace(/\s+/g, " ").trim()), planKeys: [...v.querySelectorAll("[data-gear-trip]")].map((e) => e.getAttribute("data-gear-plan")),
        h: document.documentElement.scrollHeight, own, runs, again: v.querySelectorAll("[data-gear-again]").length,
        allHrefs: [...v.querySelectorAll("[data-gear-row]")].map((e) => e.getAttribute("href")), back: back ? { href: back.getAttribute("href"), text: back.textContent.trim() } : null,
        crosses: !!(fl && sc && fl.getBoundingClientRect().top < sc.getBoundingClientRect().bottom - 24 && fl.getBoundingClientRect().bottom > sc.getBoundingClientRect().bottom),
        heroFirst: !!hero && hero === v.firstElementChild, text: v.innerText, sw: document.documentElement.scrollWidth, trips: v.querySelectorAll("[data-gear-trip]").length };
    });
    ok(!g.shop && g.first === want.id, label + ": #/gear opens its own screen, first section is the next season's run card (" + want.id + ")", g);
    ok(new RegExp(want.fish).test(g.head) && g.head.includes(want.when), label + ": the section is headed with the fish and the day it starts (" + want.fish + ", " + want.when + ")", g.head);
    ok(+g.n.replace(/\D/g, "") === want.need + want.check, label + ": its count is need + check (" + (want.need + want.check) + ")", g.n);
    const order = g.own.map((r) => r.k), lastNeed = order.lastIndexOf("need"), firstCheck = order.indexOf("check"), lastCheck = order.lastIndexOf("check"), firstHave = order.indexOf("have");
    ok(order.filter((k) => k === "need").length === want.need && order.filter((k) => k === "check").length === want.check && (lastNeed < firstCheck || firstCheck < 0) && (lastCheck < firstHave || firstHave < 0 || lastCheck < 0),
      label + ": need first, then check, then owned", order);
    ok(g.own.every((r) => /^#\/trips\/(\d{4}-\d\d-\d\d)?~[a-z0-9-]+\/gear$/.test(r.href)) && g.allHrefs.every((h) => /^#\/trips\/(\d{4}-\d\d-\d\d)?~[a-z0-9-]+\/gear$/.test(h)), label + ": every row links to its run card's gear", g.allHrefs);
    ok(g.runs.length === new Set(g.runs).size, label + ": a run card shown once is not shown again", g.runs);
    ok(g.hero && g.hero.plate && g.hero.big && g.hero.pips === want.need + want.check + want.have && g.hero.wash, label + ": the season card is a hero: the fish's plate, the big count and one pip a thing", g.hero);
    ok(!g.sameList && g.again === 0 && g.planKeys.length === new Set(g.planKeys).size, label + ": each plan is one section, no 'Same list as' repeat cards", { again: g.again, keys: g.planKeys });
    ok(g.sections === g.planKeys.length + 1 && g.h <= 4300, label + ": the screen is one section a plan plus the season (" + g.sections + " sections, " + g.h + "px, was 5100)", g);
    ok(g.back && g.back.href === "#/" && g.back.text.length < 12, label + ": back goes to the shop with a short word", g.back);
    ok(g.crosses && g.heroFirst, label + ": scene on top, the first card across the waterline");
    ok(!/—|–/.test(g.text) && !/\+1\d{10}|@example/.test(g.text), label + ": no em dash, no phone or email", g.text.slice(0, 200));
    ok(g.sw <= 390, label + ": fits the phone", g.sw);
    if (now === NOW) {
      // the shop's Get ready count and the Gear screen's first section are the same number
      const m = ready && /: (\d+) things?$/.exec(ready.line);
      ok(m && +m[1] === want.need + want.check, "Nov 27: the shop's Get ready count equals the Gear screen's (" + (m && m[1]) + ")", ready);
      ok(g.trips >= 1, "Nov 27: the week's trips follow, each with its own list", g.trips);
      ok(g.tripHeads.some((t) => /, /.test(t)), "Nov 27: a plan on several days is one section, its days in the heading", g.tripHeads);
      const row = await page.$('[data-view="gear"] [data-gear-season] [data-gear-row]');
      await row.click();
      await page.waitForSelector("[data-gear-sum]");
      const vis = await page.evaluate(() => { const e = document.querySelector("[data-gear-sum]"), b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, vh: innerHeight, url: location.hash }; });
      ok(vis.top >= 0 && vis.bottom <= vis.vh, "tapping a row lands on the run card with the gear section in view", vis);
      await page.click("[data-home]");
      await page.waitForSelector('[data-view="shop"]');
      ok(await page.evaluate(() => location.hash) === "#/", "the dock's home button goes back to the shop");
    }
    ok(dockHome && !errors.length, label + ": no page errors", errors);
    await ctx.close();
  }

  // a season that opens today is the next season (Gear and Get ready agree)
  {
    const { ctx, page, errors } = await open({ now: DEC1, days: DEC1_DAYS });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"], [data-view="shop"] [data-shop-lines]');
    await page.waitForTimeout(400);
    const ready = (await rows(page)).filter((r) => r.k === "ready")[0] || null;
    const pick = await page.evaluate(() => { const b = RIG.shop.nextSeason({ today: "2026-12-01" }, 30); return b && { id: b.plan.id, i: b.i, n: b.n }; });
    ok(pick && pick.id === "steelhead-tokul" && pick.i === 0, "Dec 1: the season that opens today is the next season (steelhead)", pick);
    await goHash(page, "#/gear");
    await page.waitForSelector('[data-view="gear"] [data-gear-season]');
    const g1 = await page.evaluate(() => { const f = document.querySelector("[data-gear-season]"); return { id: f.getAttribute("data-gear-season"), n: (f.querySelector("[data-gear-n]") || {}).textContent, head: (f.querySelector("[data-gear-head] .names") || {}).textContent }; });
    const m1 = ready && /: (\d+) things?$/.exec(ready.line);
    ok(g1.id === "steelhead-tokul" && /Dec 1/.test(g1.head), "Dec 1: Gear's first section is steelhead, Dec 1", g1);
    ok(m1 && +m1[1] === +String(g1.n).replace(/\D/g, "") && +m1[1] > 0, "Dec 1: the shop's Get ready count equals Gear's first section (" + (m1 && m1[1]) + ")", { ready: ready && ready.line, g1 });
    ok(!errors.length, "Dec 1: no page errors", errors);
    await ctx.close();
  }

  // catches screen: newest first from the crew trips this phone holds
  {
    const { ctx, page, errors } = await open();
    const imgs = []; ctx.on("request", (r) => { if (/never-fetched/.test(r.url())) imgs.push(r.url()); });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"]');
    await page.evaluate(CREW_STUB);
    await goHash(page, "#/catches");
    await page.waitForSelector('[data-view="catches"]');
    const c = await page.evaluate(() => {
      const v = document.querySelector('[data-view="catches"]'), r = [...v.querySelectorAll("[data-catch]")].map((e) => ({ id: e.getAttribute("data-catch"), href: e.getAttribute("href"), text: e.textContent.replace(/\s+/g, " ").trim() }));
      const sc = document.getElementById("scene"), fl = v.querySelector(".float"), back = v.querySelector("[data-up]");
      return { rows: r, imgs: v.querySelectorAll("img").length, text: v.innerText, back: back && back.getAttribute("href"), none: !!v.querySelector("[data-catches-none]"),
        counted: [...v.querySelectorAll("[data-catches-count]")].map((e) => ({ href: e.getAttribute("href"), text: e.textContent.replace(/\s+/g, " ").trim() })),
        pics: v.querySelectorAll("[data-catch] .cw-thumb svg").length, faces: v.querySelectorAll("[data-catch] .av").length,
        crosses: !!(fl && sc && fl.getBoundingClientRect().top < sc.getBoundingClientRect().bottom - 24 && fl.getBoundingClientRect().bottom > sc.getBoundingClientRect().bottom) };
    });
    ok(JSON.stringify(c.rows.map((x) => x.id)) === JSON.stringify(["k3", "k2", "k1", "k9"]), "catches: newest first by when they were caught (no 'at' last)", c.rows.map((x) => x.id));
    ok(c.rows.length === 4 && c.rows.every((x) => /^#\/crew\/trip\/t[125]$/.test(x.href)) && c.rows[0].href === "#/crew/trip/t2" && c.rows[1].href === "#/crew/trip/t1", "each row links to its crew trip", c.rows.map((x) => x.href));
    ok(c.counted.length === 1 && c.counted[0].href === "#/crew/trip/t4" && /2 catches/.test(c.counted[0].text) && /Pinks at Dash Point/.test(c.counted[0].text) && !c.none, "a trip never opened on this phone shows its count and a way in, not an empty chest", { counted: c.counted, none: c.none });
    ok(/Pier night/.test(c.rows[3].text) && !/\b0 (in|lb)\b/.test(c.rows[3].text) && !/Dec 31|1969|Invalid/.test(c.rows[3].text) && /Nov 20/.test(c.rows[3].text), "a catch with no 'at' and a zero size: the trip's date, no made-up day, no '0 in'", c.rows[3].text);
    ok(c.pics === c.rows.length && c.faces === c.rows.length, "every catch row has the water's own picture and the person's face", { pics: c.pics, faces: c.faces });
    ok(/Squid/.test(c.rows[0].text) && /1\.5 lb/.test(c.rows[0].text) && /Coach/.test(c.rows[0].text) && /Squid at Redondo/.test(c.rows[0].text) && /Nov 26/.test(c.rows[0].text), "a row says the fish, its size, who, the trip and the date", c.rows[0].text);
    ok(!/\d\s*(in|lb)\b/.test(c.rows[1].text), "a catch with no size shows none", c.rows[1].text);
    ok(/24\.5 in/.test(c.rows[2].text) && /Russell/.test(c.rows[2].text) && !/Grande/.test(c.text), "a size shows when recorded; only the first name, never the last", c.rows[2].text);
    ok(!/\+1\d{10}|@example|2535550147/.test(c.text), "no phone number or email on the screen");
    ok(c.imgs === 0 && !imgs.length, "no photo is fetched or drawn", imgs);
    ok(c.back === "#/" && c.crosses && !c.none, "back goes to the shop; the first card crosses the waterline");
    ok(!/—|–/.test(c.text), "no em dash");
    await page.evaluate(() => { RIG.crew.cached = () => null; RIG.crew.session = () => null; });
    await goHash(page, "#/catches");
    await page.waitForSelector('[data-view="catches"] [data-catches-none]');
    const e = await page.evaluate(() => { const n = document.querySelector("[data-catches-none]"), a = n.querySelector("a") || n.closest("a"); return { text: n.textContent.trim(), href: a && a.getAttribute("href"), rows: document.querySelectorAll("[data-catch]").length }; });
    ok(e.rows === 0 && /crew trip/i.test(e.text) && e.href === "#/crew" && e.text.length < 90 && !/—/.test(e.text), "signed out: one short line on how a catch gets logged, with a way to the crew", e);
    await page.evaluate(() => { RIG.crew.session = () => ({ token: "t", userId: "u" }); RIG.crew.cached = () => ({ me: { id: "u", name: "Coach" }, crew: { id: "c", name: "Crew" }, members: [], sms: true, trips: [{ id: "t9", date: "2026-11-28", status: "idea", title: "Idea", going: [], counts: { catches: 0 } }] }); RIG.crew.cachedTrip = () => null; });
    await goHash(page, "#/catches");
    await page.waitForSelector('[data-view="catches"] [data-catches-none]');
    ok(await page.locator("[data-catch]").count() === 0, "signed in with no catches: the same one line");
    ok(!errors.length, "no page errors on Catches", errors);
    await ctx.close();
  }

  // deep links skip the shop, cold and from inside the app
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"]');
    const plan = await page.evaluate(() => RIG.trips.plans[0].id);
    const links = [["#/trips/" + encodeURIComponent("~" + plan), "hot"], ["#/join/Ab3_dEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd", "join"], ["#/crew", "crew"], ["#/crew/trip/t1", "crewtrip"], ["#/fish/coho", null]];
    for (const [h] of links) {
      const cold = await ctx.newPage(); await cold.clock.setFixedTime(NOW);
      await cold.goto(base + h, { waitUntil: "load" });
      await cold.waitForTimeout(700);
      const a = await cold.evaluate(() => ({ shop: !!document.querySelector('[data-view="shop"]'), view: (document.querySelector("[data-view]") || {}).getAttribute?.("data-view") || null, hash: location.hash }));
      ok(!a.shop && a.view && a.hash === h, "cold " + h + ": its own view (" + a.view + "), not the shop", a);
      await cold.close();
      await goHash(page, h);
      await page.waitForTimeout(500);
      const b = await page.evaluate(() => ({ shop: !!document.querySelector('[data-view="shop"]'), view: (document.querySelector("[data-view]") || {}).getAttribute?.("data-view") || null }));
      ok(!b.shop && b.view, "inside the app " + h + ": its own view (" + b.view + "), not the shop", b);
      await goHash(page, "#/");
      await page.waitForSelector('[data-view="shop"]');
    }
    ok(!errors.length, "no page errors on the deep links", errors);
    await ctx.close();
  }

  // welcome on the shop, on the picture (Task 4's note after the merge with
  // Task 3R): after Join the note sits in the sky band, or where the band
  // cannot hold it (the shortest phones), over the picture's top above its
  // six things; it covers no plate, tap area, trip chip, dock or line, and
  // the first screen does not scroll. Where even the picture's top over the
  // six things is too short for it, the picture is fitted that much lower
  // while the note is up (the taps keep their 44 px) and goes back to its
  // own fit when the note goes. A trip going: the chip sits under the note's
  // foot when the band cannot hold both, never on a plate. In landscape
  // (the card below, the page scrolls) the note sits at the top of the
  // picture, fixed on the screen, on no plate and no tap area (a tap there
  // would only put the note away): the picture is fitted that much lower
  // while the note is up, as on the shortest phones.
  // A 60 letter crew name is the longest the box takes.
  const LONG = "Bonney Lake Cougars Fishing Crew And Friends Of The Dock";
  // Join (or the texted code) with the note's own stubs. late: the crew's
  // state and the forecast land while the note is up (the forecast is held
  // until the note shows), so the picture is fitted again under it.
  async function welcomeJoin(vw, vh, crewName, going, late, signIn, now) {
    const { ctx, page, errors } = await open({ viewport: { width: vw, height: vh }, now });
    if (going) await tripGoing(ctx);
    const calls = await crewServer(ctx, () => late ? [{ id: "t1", date: "2026-11-28", status: "idea", title: "Chum on the Green", going: [] }] : []);
    let release = () => {};
    if (late) { const gate = new Promise((r) => { release = r; }); await ctx.route(/api\.open-meteo\.com/, async (route) => { await gate; await route.fallback(); }); }
    await ctx.route(/functions\/v1\/castai-crew/, (r) => {
      const b = JSON.parse(r.request().postData() || "{}");
      if (b.action !== "join") return r.fallback();
      return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(Object.assign({ ok: true, name: "Russell Grande", crew: crewName || "The crew", by: "Coach", nameOpen: !crewName }, b.peek ? {} : { token_hash: "h1" })) });
    });
    await ctx.route(/\/auth\/v1\/verify/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ access_token: "tok-123", refresh_token: "ref-123", expires_in: 3600, user: { id: "u-coach" } }) }));
    // every refit of the picture, counted
    const countPlace = () => page.evaluate(() => { const p = RIG.shop.place; window.__placed = 0; RIG.shop.place = function () { window.__placed++; return p.apply(this, arguments); }; });
    if (signIn) {
      await ctx.route(/\/auth\/v1\/otp/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" }));
      await page.goto(base + "#/crew", { waitUntil: "load" });
      await countPlace();
      await page.locator("[data-phone]").fill("(253) 555-0147");
      await page.click("[data-sendcode]");
      await page.locator("[data-code]").fill("123456");
      await page.click("[data-verify]");
    } else {
      await page.goto(base + "#/join/Ab3_dEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd", { waitUntil: "load" });
      await page.waitForSelector("[data-join-go]");
      await countPlace();
      await page.click("[data-join-go]");
    }
    await page.waitForSelector('[data-view="shop"]');
    await page.waitForSelector("[data-welcome]");
    let placed0 = 0;
    if (late) {
      // the forecast lands under the note: Today fills, the card may change, the picture is fitted again
      await page.waitForTimeout(300);
      placed0 = await page.evaluate(() => window.__placed);
      release();
      await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    }
    await page.waitForTimeout(500);
    return { ctx, page, errors, calls, placed0 };
  }
  // The note and everything round it, as drawn now (screen px).
  const welcomeNow = (page) => page.evaluate(() => {
    const R = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; };
    const hit = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
    const t = document.querySelector("[data-welcome]"), tb = t ? R(t) : null, v = document.querySelector('[data-view="shop"]');
    const shop = document.querySelector("[data-shop]"), sb = R(shop), art = v.querySelector("svg.shop-art"), M = art ? art.getScreenCTM() : null;
    const dock = R(document.querySelector(".dock")), card = document.querySelector("[data-shop-lines]"), cb = card ? R(card) : null, below = !!cb && cb.y >= sb.b - 0.5;
    const spots = [...v.querySelectorAll("svg.shop-art a rect[data-spot]")].map((e) => ["spot " + e.getAttribute("data-spot"), R(e)]);
    const plates = [...v.querySelectorAll("[data-spot-label]")].map((e) => ["plate " + e.getAttribute("data-spot-label"), R(e)]);
    const others = [...document.querySelectorAll("[data-shop-going],.dock,[data-shop-lines],[data-shop-line]")].filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => [e.className || e.tagName, R(e)]);
    const band = document.querySelector("[data-rain]"), chip = document.querySelector("[data-shop-going]");
    const chipBox = chip ? R(chip) : null, chipShown = !!chip && getComputedStyle(chip).visibility !== "hidden";
    const nb = t ? t.querySelector("b") : null, cx = chipBox ? (chipBox.x + chipBox.r) / 2 : 0, cy = chipBox ? (chipBox.y + chipBox.b) / 2 : 0, atChip = chipBox ? document.elementFromPoint(cx, cy) : null;
    const tops = (list) => Math.min(...list.map((x) => x[1].y));
    const s = M ? M.a : 0, picL = M ? Math.max(sb.x, M.e) : 0, picR = M ? Math.min(sb.r, M.e + 1080 * M.a) : 0;
    // the scale the picture's own fit gives this box (shop.js fit: the keep region, 1080 by 940, between the dock's foot and the card less 8)
    const sFull = Math.min(shop.clientWidth / 1080, ((below || !cb ? sb.b : Math.min(sb.b, cb.y)) - 8 - dock.b) / 940);
    const bandB = band ? R(band).b : null;
    return { text: t ? t.textContent.replace(/\s+/g, " ").trim() : null, hash: location.hash, box: tb, h: tb ? tb.b - tb.y : 0, pos: t ? getComputedStyle(t).position : null, face: !!(t && t.querySelector(".av")),
      noClip: !!nb && nb.scrollHeight <= nb.clientHeight + 1 && nb.scrollWidth <= nb.clientWidth + 1,
      dockB: dock.b, bandB, bandH: bandB === null ? 0 : bandB - dock.b, below, s, sFull, picL, picR, picY: M ? M.f : 0, col: [sb.x, sb.r],
      firstThing: Math.min(tops(spots), tops(plates)), firstPlate: tops(plates), minTap: Math.min(...spots.map((x) => Math.min(x[1].r - x[1].x, x[1].b - x[1].y))),
      covers: tb ? spots.concat(plates, others).filter((x) => x[1].r - x[1].x > 0 && hit(tb, x[1])).map((x) => x[0]) : [],
      chip: !!chip, chipShown, chipBox, chipTop: chip ? chip.style.top : null, top0: !!chip && chip.hasAttribute("data-top0"),
      chipCovered: !!chip && !!tb && chipShown && hit(tb, chipBox), chipOnLabel: !!chipBox && plates.some((l) => hit(chipBox, l[1])), chipHit: !!(atChip && atChip.closest("[data-shop-going]")), chipInView: !!chipBox && chipBox.y >= 0 && chipBox.b <= innerHeight,
      sy: scrollY, sh: document.documentElement.scrollHeight, vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth,
      inView: !!tb && tb.x >= 0 && tb.r <= innerWidth && tb.y >= 0 && tb.b <= innerHeight, pin: !!document.querySelector('[data-view="shop"] [data-pin-card]'), placed: window.__placed || 0,
      pic: RIG.shop && RIG.shop.pictures ? RIG.shop.pictures[document.documentElement.getAttribute("data-sky")] || null : null };
  });
  const r1w = (v) => Math.round(v * 10) / 10;
  // A tap puts the note away: the chip goes back to the place the picture's
  // own fit gives it (a fresh refit leaves it there), in the sky band where
  // the band holds it, and the picture goes back to its own fit.
  async function welcomeAway(page, tag, going) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click("[data-welcome]");
    await page.waitForTimeout(250);
    const a = await welcomeNow(page);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.waitForTimeout(250);
    const b = await welcomeNow(page);
    ok(a.text === null, tag + "a tap puts the note away");
    if (going) ok(a.chipBox && !a.top0 && /px$/.test(a.chipTop) && Math.abs(a.chipBox.y - b.chipBox.y) < 0.5 && Math.abs(a.chipBox.x - b.chipBox.x) < 0.5 && (a.bandH < 44 || a.chipBox.b <= a.bandB + 0.5),
      tag + "and the chip goes back to the picture's own place for it (" + (a.chipBox ? r1w(a.chipBox.y) + " to " + r1w(a.chipBox.b) : "none") + (a.bandH >= 44 ? ", in the sky band to " + r1w(a.bandB) : "") + ")", { a: [a.chipBox, a.chipTop, a.top0, a.bandB], b: b.chipBox });
    ok(Math.abs(a.s - a.sFull) < 0.002 && Math.abs(a.s - b.s) < 0.0005, tag + "and the picture is back to its own fit (scale " + a.s.toFixed(4) + ", its own " + a.sFull.toFixed(4) + ")", { s: a.s, sFull: a.sFull, after: b.s });
    return a;
  }

  // a phone held upright
  for (const [vw, vh, few] of [[320, 568], [341, 568, 1], [360, 640], [375, 667, 1], [390, 844], [430, 932]]) {
    // late: the crew's state and the forecast land while the note is up (the picture is fitted again, the chip with it);
    // signIn: in by the texted code ("You are signed in."), not a link
    const cases = few ? [[LONG, true], ["ZZTEST crew", false], ["ZZTEST crew", true, true]]
      : [["ZZTEST crew", false], ["", false], [LONG, false], ["ZZTEST crew", true], [LONG, true], ["ZZTEST crew", true, true], ["", true, true, true]];
    for (const [crewName, going, late, signIn] of cases) {
      const { ctx, page, errors, calls, placed0 } = await welcomeJoin(vw, vh, crewName, going, late, signIn);
      const w = await welcomeNow(page);
      const tag = vw + "x" + vh + (signIn ? " signed in" : crewName === LONG ? " long name" : crewName ? " named" : " unnamed") + (going ? " going" : "") + (late ? ", crew and forecast land under the note" : "") + ": ";
      ok(w.hash === "#/", tag + (signIn ? "the code" : "Join") + " lands on the shop, not Hot Trips", w.hash);
      ok(w.text === (signIn ? "You are signed in." : "You are in, Russell." + (crewName ? " Welcome to " + crewName + "." : "")), tag + "the note says who is in" + (signIn ? "" : crewName ? " and the crew's name" : ", and no crew name is made up"), w.text);
      ok(!late || (calls.state > 0 && !w.pin && w.placed > placed0), tag + "the crew's state and the forecast landed while the note was up: the picture was fitted again under it (the corkboard pins nothing: Task 3R)", { state: calls.state, pin: w.pin, placed: [placed0, w.placed] });
      ok(!/crew's week/.test(w.text), tag + "never the crew's week on the shop");
      ok(w.covers.length === 0 && w.inView, tag + "the note covers no plate, tap spot, trip chip, dock or line", w);
      ok(w.box.y >= w.dockB - 0.5 && w.box.b <= w.firstThing + 0.5 && (w.bandH < w.h + 4 || w.box.b <= w.bandB + 0.5) && (w.bandH >= w.h + 4 || w.picY <= w.box.y + 0.5),
        tag + (w.bandH >= w.h + 4 ? "the note sits in the sky band (" + r1w(w.box.y) + " to " + r1w(w.box.b) + ", the band to " + r1w(w.bandB) + ")" : "the band cannot hold it (" + r1w(Math.max(0, w.bandH)) + " px): the note sits over the picture's top (" + r1w(w.box.y) + " to " + r1w(w.box.b) + "), above its six things (the first at " + r1w(w.firstThing) + ")") + ", " + Math.round(w.h) + " px tall", w);
      ok(w.minTap >= 44 - 0.01, tag + "while the note is up every tap area is still at least 44 by 44 (" + r1w(w.minTap) + ", scale " + w.s.toFixed(4) + " of its own " + w.sFull.toFixed(4) + ")", { minTap: w.minTap, s: w.s, sFull: w.sFull });
      ok(!going || (w.chip && w.chipShown && w.chipHit && w.chipInView && !w.chipOnLabel && !w.chipCovered), tag + "a trip going: the chip stays visible, in view, on no plate, and a tap at its centre lands on it (the note does not cover it)", w);
      ok(crewName === LONG || w.noClip, tag + "the crew's name is shown whole, not cut by an ellipsis", w);
      ok(w.sh <= w.vh && w.sw <= w.vw, tag + "the first screen still does not scroll", w);
      await welcomeAway(page, tag, going);
      ok(!errors.length, tag + "no page errors", errors);
      await ctx.close();
    }
  }
  // landscape: the card below the picture, the page scrolls
  for (const [vw, vh] of [[844, 390], [568, 320]]) {
    // (night: the lamp-lit picture, its things at the same places)
    for (const [crewName, going, late, now] of [[LONG, true], ["ZZTEST crew", false], ["ZZTEST crew", true, true], ["", false], ["", true, false, NIGHT_AT]]) {
      const { ctx, page, errors, calls, placed0 } = await welcomeJoin(vw, vh, crewName, going, late, false, now);
      const w = await welcomeNow(page);
      const tag = vw + "x" + vh + (crewName === LONG ? " long name" : crewName ? " named" : " unnamed") + (going ? " going" : "") + (now ? " at night" : "") + (late ? ", crew and forecast land under the note" : "") + ": ";
      ok(w.hash === "#/" && w.text === "You are in, Russell." + (crewName ? " Welcome to " + crewName + "." : ""), tag + "Join lands on the shop and the note says who is in" + (crewName ? " and the crew's name" : ", and no crew name is made up"), w.text);
      ok(!late || (calls.state > 0 && !w.pin && w.placed > placed0), tag + "the crew's state and the forecast landed while the note was up: the picture was fitted again under it", { state: calls.state, placed: [placed0, w.placed] });
      if (now) ok(w.pic === "img/shop-night.webp", tag + "the shop shows the night picture", w.pic);
      ok(w.below && w.box.y >= w.dockB - 0.5 && w.box.y <= w.dockB + 6 && Math.abs((w.box.x + w.box.r) / 2 - (w.picL + w.picR) / 2) < 1 && w.box.x >= w.col[0] + 16 - 0.5 && w.box.r <= w.col[1] - 16 + 0.5 && !w.covers.length && w.inView,
        tag + "the note sits at the top of the picture, centred on it, a toast's width in the column (" + r1w(w.box.x) + " to " + r1w(w.box.r) + "; the picture " + r1w(w.picL) + " to " + r1w(w.picR) + "; from " + r1w(w.box.y) + " under the dock), on no plate, tap area, chip, dock or line", w.covers.length ? w.covers : w);
      ok(w.firstThing >= w.box.b - 0.5, tag + "every plate and tap area lies under the note (the first at " + r1w(w.firstThing) + ", the first plate at " + r1w(w.firstPlate) + ", the note's foot " + r1w(w.box.b) + ")", w);
      ok(!going || (w.chip && w.chipShown && w.chipHit && w.chipInView && !w.chipOnLabel && !w.chipCovered), tag + "a trip going: the chip stays visible, in view, on no plate, and a tap at its centre lands on it", w);
      ok(crewName === LONG || w.noClip, tag + "the crew's name is shown whole, not cut by an ellipsis", w);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(200);
      const sc = await welcomeNow(page);
      ok(sc.sy > 40 && sc.pos === "fixed" && sc.box && Math.abs(sc.box.y - w.box.y) < 0.5 && Math.abs(sc.box.x - w.box.x) < 0.5 && sc.inView,
        tag + "the note is fixed on the screen like other toasts: scrolled down " + Math.round(sc.sy) + " px it stays where it was", { pos: sc.pos, before: w.box, after: sc.box });
      const a = await welcomeAway(page, tag, going);
      // (lowered, never shrunk: the page scrolls here. At 568x320 the picture's own taps are 40.4 px, Task 3R: only 844x390 holds 44)
      ok(Math.abs(w.s - a.s) < 0.002 && w.minTap >= a.minTap - 0.01 && (vw !== 844 || w.minTap >= 44 - 0.01),
        tag + "while the note was up the picture kept its own size (scale " + w.s.toFixed(4) + ", its own " + a.s.toFixed(4) + ") and every tap area its own size (the smallest " + r1w(w.minTap) + ", its own " + r1w(a.minTap) + ")", { s: [w.s, a.s], minTap: [w.minTap, a.minTap] });
      ok(!errors.length, tag + "no page errors", errors);
      await ctx.close();
    }
  }

  // ---- Task 5: the live shop, as tags on the picture -------------------------
  // Nothing new is drawn on the painting. With a Get ready line the rods glow
  // (a soft light in the sky's gold) and carry a Get ready tag beside their
  // Learn plate: its own thumb-sized tap, to the Get ready line's own link.
  // The Catches plate names the newest catch this phone holds; the Gear plate
  // counts what the next season still needs, the number the Gear screen's
  // first section shows. Each tag is worked out under its own guard, again
  // whenever the shop is drawn and when the sky changes, and the picture is
  // never painted again for them. No tag covers the welcome note or the chip.
  const DEC2 = new Date("2026-12-02T12:00:00-08:00");
  const DEC2_DAYS = ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"];
  // the tags as drawn now (screen px)
  const tagsNow = (page) => page.evaluate(() => {
    const R = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
    const v = document.querySelector('[data-view="shop"]'), shop = v && v.querySelector("[data-shop]");
    const ready = v && v.querySelector("[data-shop-ready]"), pill = ready && ready.querySelector("b");
    const sub = (id) => { const s = v && v.querySelector('[data-spot-label="' + id + '"] [data-plate-sub]'); if (!s) return null; const lh = parseFloat(getComputedStyle(s).fontSize); return { t: s.textContent, box: R(s), one: s.getBoundingClientRect().height < lh * 1.7, cut: s.scrollWidth > s.clientWidth + 0.5, ell: getComputedStyle(s).textOverflow, plate: R(s.parentElement) }; };
    const line = document.querySelector('[data-shop-line="ready"]'), light = v && v.querySelector(".shop-glow");
    return { glow: shop ? shop.getAttribute("data-glow") : null, light: light ? R(light) : null, lightPe: light ? getComputedStyle(light).pointerEvents : null,
      ready: ready ? { href: ready.getAttribute("href"), t: ready.textContent.replace(/\s+/g, " ").trim(), box: R(ready), pill: pill ? R(pill) : null } : null,
      line: line ? line.getAttribute("href") : null, chest: sub("chest"), gear: sub("pegboard"), painted: shop ? shop.getAttribute("data-painted") : null };
  });
  // every way in, its largest thumb square (every 2 px of the screen asked what a tap there opens)
  const thumbs = (page) => page.evaluate(() => {
    const step = 2, W = Math.ceil(innerWidth / step), H = Math.ceil(innerHeight / step), out = {};
    const key = (e) => { const a = e && e.closest("a"); if (!a) return ""; const h = a.getAttribute("href") || a.getAttribute("xlink:href"); return a.matches("[data-shop-ready]") ? "ready" : a.closest("svg.shop-art") || a.matches("[data-spot-label]") ? h + "@shop" : ""; };
    const map = [];
    for (let j = 0; j < H; j++) { const row = []; for (let i = 0; i < W; i++) row.push(key(document.elementFromPoint(i * step + 1, j * step + 1))); map.push(row); }
    for (const want of ["ready", "#/trips@shop", "#/learn@shop", "#/crew@shop", "#/gear@shop", "#/catches@shop", "#/learn/guides/year@shop"]) {
      let best = 0, prev = new Array(W).fill(0);
      for (let j = 0; j < H; j++) { const cur = new Array(W).fill(0); for (let i = 0; i < W; i++) if (map[j][i] === want) { cur[i] = 1 + (i ? Math.min(prev[i], cur[i - 1], prev[i - 1]) : 0); if (cur[i] > best) best = cur[i]; } prev = cur; }
      out[want] = best * step;
    }
    return out;
  });
  const shopAgain = async (page) => { await goHash(page, "#/"); await page.waitForSelector('[data-view="shop"] [data-spot-label]'); await page.waitForTimeout(250); };
  // the rods' light as a person sees it: the screen with it and without it, the plates hidden both times.
  // mid: how far it lifts the middle of its box (brightness, 0 to 255) and rel, that as a share of the wall
  // there without it; rim: what is left of it at its box's edges (soft: nothing)
  const glowLift = async (page) => {
    const gb = await page.evaluate(() => { const b = document.querySelector('[data-view="shop"] .shop-glow').getBoundingClientRect(); return { x: Math.max(0, b.left), y: b.top, width: Math.min(innerWidth, b.right) - Math.max(0, b.left), height: b.height }; });
    const quiet = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label],[data-view="shop"] [data-shop-ready]{visibility:hidden!important}' });
    const lit = decodePng(await page.screenshot({ clip: gb }));
    const off = await page.addStyleTag({ content: ".shop-glow{visibility:hidden!important}" });
    const dark = decodePng(await page.screenshot({ clip: gb }));
    await off.evaluate((n) => n.remove()); await quiet.evaluate((n) => n.remove());
    const sum = (x0, y0, x1, y1) => { let t = 0, d = 0, n = 0; for (let y = Math.max(0, y0); y < Math.min(lit.h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(lit.w, x1); x++) { const i = (y * lit.w + x) * lit.bpp, b = L4([dark.px[i], dark.px[i + 1], dark.px[i + 2]]); t += L4([lit.px[i], lit.px[i + 1], lit.px[i + 2]]) - b; d += b; n++; } return { lift: n ? t / n : 0, base: n ? d / n : 0 }; };
    const m = sum(Math.round(lit.w * 0.3), Math.round(lit.h * 0.3), Math.round(lit.w * 0.7), Math.round(lit.h * 0.55));
    const rim = Math.max(sum(0, 0, lit.w, 2).lift, sum(0, lit.h - 2, lit.w, lit.h).lift, sum(lit.w - 2, 0, lit.w, lit.h).lift, gb.x > 0 ? sum(0, 0, 2, lit.h).lift : 0);
    return { mid: m.lift, base: m.base, rel: m.base ? m.lift / m.base : 0, rim, gb };
  };

  // get ready glow and tag: a Get ready line (Nov 27) lights the rods and tags them; none (Dec 2), neither
  // (320x528 and 320x540: too short for the floor beside the rack, the tag stands on the rack over its Learn plate)
  for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 375, height: 548 }, { width: 360, height: 560 }, { width: 320, height: 528 }, { width: 320, height: 540 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-line="ready"]');
    await page.waitForTimeout(300);
    const t = await tagsNow(page), tag = vp.width + "x" + vp.height + " Nov 27 (Get ready: steelhead): ";
    ok(t.glow === "rods" && !!t.light && t.lightPe === "none", tag + "the shop carries data-glow=\"rods\" and the rods' soft light, which takes no tap", t);
    ok(t.ready && t.ready.t === "Get ready" && t.line && t.ready.href === t.line && t.ready.href === "#/trips/~steelhead-tokul/gear", tag + "and a Get ready tag to the Get ready line's own link (" + (t.ready && t.ready.href) + ")", t);
    // the light shows behind the rack and is soft: it lifts the middle of its box by a share a person
    // sees and has died away at the box's edges (no edge where it ends)
    await picReady(page);
    const gl = t.light ? await glowLift(page) : { mid: 0, rel: 0, rim: 0 };
    ok(gl.rel >= 0.2 && Math.abs(gl.rim) <= 1.5, tag + "the light warms the wall behind the rack (its middle " + Math.round(gl.rel * 100) + "% brighter, +" + gl.mid.toFixed(1) + ") and has died away at its edges (" + gl.rim.toFixed(2) + ")", gl);
    // a tap at the tag's middle opens the Get ready line's link
    if (t.ready && t.ready.pill) {
      await page.mouse.click((t.ready.pill.x + t.ready.pill.r) / 2, (t.ready.pill.y + t.ready.pill.b) / 2);
      await page.waitForFunction((h) => location.hash === h, t.ready.href, { timeout: 4000 }).catch(() => {});
    }
    ok(!!t.ready && await page.evaluate(() => location.hash) === t.ready.href, tag + "a tap on the tag opens it", await page.evaluate(() => location.hash));
    ok(!errors.length, tag + "no page errors", errors);
    await ctx.close();
  }
  // the light shows on every picture, under each of the eight skies (the golden picture's own gold too):
  // its middle a fifth brighter at least (a gold light at 13% on the rain picture read as faint; 8% on the golden one, as nothing)
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-ready]');
    const seen = [];
    for (const id of SKIES) {
      await sky(page, id);
      await page.waitForSelector('[data-view="shop"] .shop-glow');
      await picReady(page);
      const file = (await picNow(page)).file, gl = await glowLift(page);
      seen.push(id + " " + Math.round(gl.rel * 100) + "%");
      ok(gl.rel >= 0.2 && Math.abs(gl.rim) <= 1.5, id + " (" + file + "): the rods' light is one a person sees, its middle " + Math.round(gl.rel * 100) + "% brighter (+" + gl.mid.toFixed(1) + " on " + gl.base.toFixed(0) + "), and nothing of it at its edges (" + gl.rim.toFixed(2) + ")", gl);
    }
    ok(!errors.length, "no page errors lighting the rods under every sky (" + seen.join(", ") + ")", errors);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open({ now: DEC2, days: DEC2_DAYS });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-lines]');
    await page.waitForTimeout(500);
    const t = await tagsNow(page);
    ok(!t.line && t.glow === null && !t.light && !t.ready && !(await page.evaluate(() => document.querySelector("[data-glow]"))), "Dec 2 (no Get ready line): no glow, no tag, no data-glow anywhere", t);
    ok(!errors.length, "Dec 2: no page errors", errors);
    await ctx.close();
  }

  // chest names the newest catch: the crew's trips held here (Squid, Nov 26 the newest); an empty cache or signed out, one line
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    ok(!(await tagsNow(page)).chest, "signed out: the Catches plate is one line");
    await page.evaluate(CREW_STUB);
    await shopAgain(page);
    const t = await tagsNow(page);
    ok(t.chest && t.chest.t === "Squid, Nov 26" && t.chest.one, "the crew's trips held here: the Catches plate's second line names the newest catch (" + (t.chest && t.chest.t) + "), one line", t.chest);
    ok(t.chest && !/Coach|Russell|Heidi|lb|in\b/.test(t.chest.t), "no name and no size on it", t.chest && t.chest.t);
    await goHash(page, "#/catches");
    await page.waitForSelector('[data-view="catches"] [data-catch]');
    const first = await page.evaluate(() => document.querySelector('[data-view="catches"] [data-catch]').textContent.replace(/\s+/g, " ").trim());
    ok(/^Squid/.test(first) && /Nov 26/.test(first), "and it is the Catches screen's first row (" + first + ")", first);
    // a long name: cut with an ellipsis, still one line
    await page.evaluate(() => { const c = RIG.crew.cached; RIG.crew.cachedTrip = ((t) => (id) => { const d = t(id); return id === "t2" && d ? Object.assign({}, d, { catches: [Object.assign({}, d.catches[0], { species: "Cutthroat trout of the lower Puyallup" })] }) : d; })(RIG.crew.cachedTrip); RIG.crew.cached = c; });
    await shopAgain(page);
    const l = await tagsNow(page);
    ok(l.chest && l.chest.t === "Cutthroat trout of the lower Puyallup, Nov 26" && l.chest.one && l.chest.cut && l.chest.ell === "ellipsis" && l.chest.plate.r <= 390, "a long one is one line, cut with an ellipsis, inside the screen", l.chest);
    await page.evaluate(() => { const c = RIG.crew.cached(); RIG.crew.cached = () => Object.assign({}, c, { trips: [] }); });
    await shopAgain(page);
    ok(!(await tagsNow(page)).chest, "an empty cache: the Catches plate is one line");
    await page.evaluate(() => { RIG.crew.session = () => null; });
    await shopAgain(page);
    ok(!(await tagsNow(page)).chest, "signed out again: one line");
    ok(!errors.length, "no page errors naming the newest catch", errors);
    await ctx.close();
  }

  // pegboard count matches gear: the plate's number is the Gear screen's first section's need + check, the same day
  for (const [label, now, days] of [["Nov 27", NOW, DAYS], ["Dec 2", DEC2, DEC2_DAYS]]) {
    const { ctx, page, errors } = await open({ now, days });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForTimeout(300);
    const t = await tagsNow(page);
    await goHash(page, "#/gear");
    await page.waitForSelector('[data-view="gear"] [data-gear-n]');
    const n = await page.evaluate(() => +document.querySelector('[data-view="gear"] [data-gear-season] [data-gear-n]').firstChild.textContent.replace(/\D/g, ""));
    const words = await page.evaluate(() => document.querySelector('[data-view="gear"] [data-gear-season] [data-gear-n] span').textContent);
    ok(n > 0 && t.gear && t.gear.t === n + (n === 1 ? " thing" : " things") && t.gear.one && /to get or check/.test(words), label + ": the Gear plate's second line (" + (t.gear && t.gear.t) + ") is the Gear screen's first count (" + n + " " + words + "), in the same words", { plate: t.gear, gear: n, words });
    ok(!errors.length, label + ": no page errors counting the gear", errors);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.evaluate(() => { const N = RIG.shop.nextSeason; RIG.shop.nextSeason = function (o, a) { const b = N(o, a); return b && Object.assign({}, b, { run: Object.assign({}, b.run, { gear: b.run.gear.map((g) => Object.assign({}, g, { s: "have" })) }) }); }; });
    await shopAgain(page);
    ok(!(await tagsNow(page)).gear, "nothing left to get or check: the Gear plate is one line");
    await page.evaluate(() => { RIG.shop.nextSeason = () => null; });
    await shopAgain(page);
    ok(!(await tagsNow(page)).gear, "no season ahead: the Gear plate is one line");
    ok(!errors.length, "no page errors with no count", errors);
    await ctx.close();
  }

  // a throw while working out one tag hides only that tag, said through shopWarn; the shop stands
  {
    const { ctx, page, errors } = await open();
    const warns = []; page.on("console", (m) => { if (m.type() === "warning") warns.push(m.text()); });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.evaluate(CREW_STUB);
    await shopAgain(page);
    const all = await tagsNow(page);
    ok(all.ready && all.chest && all.gear && all.glow === "rods", "fixture: all three tags show", all);
    const cases = [
      ["the newest catch", () => { window.__c = RIG.crew.cached; RIG.crew.cached = () => { throw new Error("cache gone"); }; }, () => { RIG.crew.cached = window.__c; }, (t) => !t.chest && t.gear && t.ready],
      ["the gear count", () => { window.__n = RIG.shop.nextSeason; RIG.shop.nextSeason = (o, a) => (a === 366 ? { run: {} } : window.__n(o, a)); }, () => { RIG.shop.nextSeason = window.__n; }, (t) => !t.gear && t.chest && t.ready],
      ["Get ready", () => { window.__l = RIG.shop.line; RIG.shop.line = function (k) { if (k === "ready") throw new Error("no season"); return window.__l.apply(this, arguments); }; }, () => { RIG.shop.line = window.__l; }, (t) => !t.ready && !t.glow && !t.light && t.chest && t.gear]];
    for (const [what, br, fix, want] of cases) {
      warns.length = 0;
      await page.evaluate(br);
      await shopAgain(page);
      const t = await tagsNow(page), six = await page.evaluate(() => document.querySelectorAll('[data-view="shop"] svg.shop-art rect[data-spot]').length + document.querySelectorAll('[data-view="shop"] [data-spot-label]').length);
      ok(want(t) && six === 12 && t.painted !== "bare" && warns.some((w) => /^shop: /.test(w) && w.indexOf(what === "Get ready" ? "Get ready" : what) !== -1), "a throw working out " + what + " hides only that tag, said as a warning (" + warns.filter((w) => /^shop: /.test(w)).join("; ") + "); the picture, its six ways in and the other tags stand", { t, six, warns });
      await page.evaluate(fix);
    }
    ok(!errors.length, "no page errors from a throwing tag", errors);
    await ctx.close();
  }

  // live: worked out again when the sky changes, the picture never painted again
  {
    const { ctx, page, errors } = await open();
    await ctx.addInitScript(() => {
      window.__paints = 0;
      const R = (window.RIG = window.RIG || {}); let s;
      Object.defineProperty(R, "shop", { configurable: true, get() { return s; }, set(v) { if (v && v.paint) { const p = v.paint; v.paint = function () { window.__paints++; return p.apply(this, arguments); }; } s = v; } });
    });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForTimeout(400);
    await page.evaluate(() => { window.__p0 = window.__paints; window.__pic = document.querySelector('[data-view="shop"] svg.shop-art'); });
    ok(!(await tagsNow(page)).chest, "fixture: signed out, the Catches plate is one line");
    // a catch arrives on this phone (signed in, the crew's trips held), then the sky changes
    await page.evaluate(CREW_STUB);
    await page.evaluate(() => { const p = RIG.sky.palettes.night; RIG.sky.resolve = () => ({ id: "night", forced: false, p, skyName: p.name }); });
    await page.click(".dock [data-skymode]");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-sky") === "night", null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(200);
    const t = await tagsNow(page), p = await page.evaluate(() => ({ paints: window.__paints - window.__p0, same: document.querySelector('[data-view="shop"] svg.shop-art') === window.__pic }));
    ok(t.chest && t.chest.t === "Squid, Nov 26" && t.glow === "rods" && t.ready && t.gear, "the sky changes: the tags are worked out again (the newest catch shows: " + (t.chest && t.chest.t) + ")", t);
    ok(p.paints === 0 && p.same, "and the picture is not painted again (" + p.paints + " paints, the same picture)", p);
    ok(!errors.length, "no page errors as the sky changes", errors);
    await ctx.close();
  }

  // tags legible and tappable: every word at 4.5 to 1 under all eight skies, with all three tags up
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.evaluate(CREW_STUB);
    await shopAgain(page);
    const shown = {};
    for (const id of SKIES) {
      await sky(page, id);
      await picReady(page);
      shown[id] = (await picNow(page)).file;
      const u = await unreadable(page, '[data-view="shop"] [data-shop]', { svg: true });
      const seen = ["Get ready", "Squid, Nov 26", "5 things"].filter((w) => u.seen.some((x) => x.t === w));
      ok(seen.length === 3 && !u.bad.length, id + " (" + shown[id] + "): the Get ready tag and both second lines are measured (" + seen.length + " of 3) and every plate and tag reads", u.bad.length ? u.bad : seen);
    }
    ok(!errors.length, "no page errors reading the tags", errors);
    await ctx.close();
  }
  // (and at 320x540, where the Get ready tag stands on the rack over the rods)
  for (const [vw, vh] of [[320, 568], [320, 540]]) {
    const { ctx, page, errors } = await open({ viewport: { width: vw, height: vh } });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.evaluate(CREW_STUB);
    await shopAgain(page);
    for (const id of ["night", "golden", "bright", "rain"]) {
      await sky(page, id);
      await picReady(page);
      const u = await unreadable(page, '[data-view="shop"] [data-shop]', { svg: true, width: vw, height: vh });
      ok(["Get ready", "Squid, Nov 26", "5 things"].every((w) => u.seen.some((x) => x.t === w)) && !u.bad.length, vw + "x" + vh + " " + id + ": the tags read at the smallest size", u.bad);
    }
    ok(!errors.length, "no page errors reading the tags at " + vw + "x" + vh, errors);
    await ctx.close();
  }
  // 44 px taps and no overlaps, the first screen whole
  for (const vp of [{ width: 320, height: 568 }, { width: 375, height: 548 }, { width: 360, height: 560 }, { width: 320, height: 540 }, { width: 360, height: 548 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 844, height: 390 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await page.evaluate(CREW_STUB);
    await shopAgain(page);
    const tag = vp.width + "x" + vp.height + ": ", land = vp.height < 500;
    const t = await tagsNow(page), b = await boxes(page);
    ok(t.ready && t.chest && t.gear, tag + "all three tags show", t);
    const none = { x: 0, y: 0, r: 0, b: 0, w: 0, h: 0 }, rb = t.ready ? t.ready.box : none, pl = t.ready && t.ready.pill ? t.ready.pill : none;
    ok(rb.w >= 44 - 0.01 && rb.h >= 44 - 0.01, tag + "the Get ready tag's tap is at least 44 by 44 (" + rb.w.toFixed(1) + "x" + rb.h.toFixed(1) + ")", rb);
    const onOther = b.spots.filter((s) => over(rb, s.box)).map((s) => "tap " + s.id).concat(b.labels.filter((l) => over(rb, l.box)).map((l) => "plate " + l.id));
    ok(!onOther.length, tag + "and it lies on no other tap area or plate", onOther);
    ok(pl.x >= rb.x - 0.5 && pl.r <= rb.r + 0.5 && pl.y >= rb.y - 0.5 && pl.b <= rb.b + 0.5, tag + "the tag's words sit inside its own tap", { pl, rb });
    // beside the Learn plate: on its row within 30 px, or (on the shortest phones) on the rack right over its reels,
    // stacked over the plate within a thumb; there the rods' tap under the tag still opens Learn
    const learn = b.labels.find((l) => l.id === "rods").box, reels = b.things.find((th) => th.id === "rods").keys[0], rods = b.spots.find((s) => s.id === "rods").box;
    const row = Math.abs(pl.b - learn.b) <= 2.5 && Math.max(learn.x - pl.r, pl.x - learn.r) <= 30;
    const stack = pl.x < learn.r && learn.x < pl.r && pl.b <= reels.y + 0.5 && reels.y - pl.b <= 12 && learn.y - pl.b <= 44 && Math.abs(rb.b - rods.y) <= 0.5 && Math.abs(rb.x - rods.x) <= 0.5 && Math.abs(rb.r - rods.r) <= 0.5;
    ok(row || stack, tag + "beside the Learn plate (" + (row ? "on its row" : stack ? "on the rack over it" : "neither") + ": " + Math.round(pl.x) + " to " + Math.round(pl.r) + ", foot " + Math.round(pl.b) + "; Learn " + Math.round(learn.x) + " to " + Math.round(learn.r) + ", top " + Math.round(learn.y) + ")", { pl, learn, reels, rb, rods });
    if (stack) {
      await page.mouse.click((rods.x + rods.r) / 2, (rods.y + rods.b) / 2);
      await page.waitForFunction(() => location.hash === "#/learn", null, { timeout: 4000 }).catch(() => {});
      ok(await page.evaluate(() => location.hash) === "#/learn", tag + "on the rack: a tap on the rods under the tag still opens Learn", await page.evaluate(() => location.hash));
      await shopAgain(page);
    }
    ok(b.spots.every((s) => s.box.w >= 44 - 0.01 && s.box.h >= 44 - 0.01) || land, tag + "every tap area is still at least 44 by 44", b.spots.map((s) => s.id + " " + s.box.w.toFixed(1)));
    const share = [];
    for (let i = 0; i < b.spots.length; i++) for (let j = i + 1; j < b.spots.length; j++) if (over(b.spots[i].box, b.spots[j].box)) share.push(b.spots[i].id + "/" + b.spots[j].id);
    const clash = [];
    for (let i = 0; i < b.labels.length; i++) for (let j = i + 1; j < b.labels.length; j++) if (over(b.labels[i].box, b.labels[j].box)) clash.push(b.labels[i].id + "/" + b.labels[j].id);
    ok(!share.length && !clash.length, tag + "no two tap areas share ground and no plate covers another, with the second lines up", { share, clash });
    const onKey = [];
    b.labels.concat([{ id: "ready", box: pl }]).forEach((l) => b.things.forEach((th) => th.keys.forEach((k) => { if (over(l.box, k)) onKey.push(l.id + " on the " + th.id); })));
    ok(!onKey.length, tag + "no plate or tag lies on a thing's key shape", onKey);
    ok([t.chest, t.gear].every((s) => s && s.one) && b.labels.concat([{ box: pl }]).every((l) => l.box.y >= b.dock.b - 0.5 && l.box.b <= b.lines.y + 0.5 && l.box.x >= 0 && l.box.r <= b.vw), tag + "the second lines are one line, and every plate and tag sits under the dock, over the lines, on the screen", { chest: t.chest, gear: t.gear });
    const sq = await thumbs(page);
    ok(Object.entries(sq).every(([k, v]) => v >= 44 || (land && k !== "ready" && vp.width !== 844)), tag + "each way in has a thumb's square, the Get ready tag too (" + Object.entries(sq).map(([k, v]) => k.replace("@shop", "") + " " + v).join(", ") + ")", sq);
    if (!land) ok(b.sh <= b.vh, tag + "the first screen does not scroll", [b.sh, b.vh]);
    ok(!errors.length, tag + "no page errors", errors);
    await ctx.close();
  }

  // tags never cover the welcome note or the trip chip: Join with a trip going, the crew's catches held,
  // the tags worked out again under the note (the sky changes) while the picture is refitted for it
  for (const [vw, vh] of [[320, 568], [341, 568], [360, 640], [390, 844], [844, 390]]) {
    const { ctx, page, errors } = await welcomeJoin(vw, vh, "ZZTEST crew", true, false, false);
    await page.evaluate(() => { const real = RIG.crew.session; const cr = { me: { id: "u", name: "Coach" }, crew: { id: "c", name: "ZZTEST crew" }, members: [], sms: true, trips: [{ id: "t2", date: "2026-11-26", status: "done", title: "Squid at Redondo", going: [], counts: { catches: 1 } }] };
      RIG.crew.cached = () => cr; RIG.crew.cachedTrip = (id) => (id === "t2" ? { trip: cr.trips[0], catches: [{ id: "k3", species: "Squid", by: { id: "x", name: "Coach" }, at: "2026-11-26T21:10:00-08:00" }] } : null); RIG.crew.session = real; });
    await page.evaluate(() => { const p = RIG.sky.palettes.golden; RIG.sky.resolve = () => ({ id: "golden", forced: false, p, skyName: p.name }); });
    await page.click(".dock [data-skymode]");
    await page.waitForTimeout(300);
    const w = await welcomeNow(page), t = await tagsNow(page), tag = vw + "x" + vh + " the note up: ";
    const hit = (a, b) => !!a && !!b && a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
    // (where the picture is fitted smaller for the note, 320 and 341 wide, the floor between the rack and the chest
    // is narrower than a thumb: the Get ready tag stands on the rack over its Learn plate, the rods lit, never waiting)
    const lit = t.glow === "rods" && !!t.light && !!t.ready;
    ok(w.text && w.chip && t.chest && t.gear && lit, tag + "the note, the chip and the second lines are up, and the rods' light with its Get ready tag (the picture at " + w.s.toFixed(4) + " of its own " + w.sFull.toFixed(4) + ")", { note: w.text, chip: w.chip, t });
    const tagBoxes = [["Get ready", t.ready && t.ready.box], ["Get ready's words", t.ready && t.ready.pill], ["Catches", t.chest && t.chest.plate], ["Gear", t.gear && t.gear.plate]];
    const hits = tagBoxes.filter(([, x]) => hit(x, w.box) || hit(x, w.chipBox)).map(([k]) => k);
    ok(!hits.length && !w.chipCovered && w.chipHit, tag + "no tag covers the note or the chip (the picture at " + w.s.toFixed(4) + " of its own " + w.sFull.toFixed(4) + "; the Get ready tap " + (t.ready ? t.ready.box.w.toFixed(1) + "x" + t.ready.box.h.toFixed(1) : "none") + ")", { hits, note: w.box, chip: w.chipBox });
    // (refitted smaller for the note, the floor between the rack and the chest may be narrower than a thumb: the tag still lies on nothing else)
    const b5 = await boxes(page), on5 = t.ready ? b5.spots.filter((x) => over(t.ready.box, x.box) || over(t.ready.pill, x.box)).map((x) => "tap " + x.id).concat(b5.labels.filter((l) => over(t.ready.box, l.box) || over(t.ready.pill, l.box)).map((l) => "plate " + l.id)) : [];
    ok(!on5.length && (!t.ready || (t.ready.box.w >= 44 - 0.01 && t.ready.box.h >= 44 - 0.01)), tag + "a Get ready tag that shows is a thumb's tap on no other tap area or plate", { on5, ready: t.ready && t.ready.box });
    await welcomeAway(page, tag, true);
    const t2 = await tagsNow(page);
    ok(t2.ready && t2.ready.box.w >= 44 - 0.01 && t2.ready.box.h >= 44 - 0.01 && t2.glow === "rods" && !!t2.light, tag + "the note gone: the rods' light and the Get ready tap are back, a thumb's square (" + (t2.ready ? t2.ready.box.w.toFixed(1) + "x" + t2.ready.box.h.toFixed(1) : "none") + ")", t2);
    ok(!errors.length, tag + "no page errors", errors);
    await ctx.close();
  }
} catch (e) {
  fail++;
  console.log("FAIL threw:", e.message.split("\n").slice(0,3).join(" / "));
} finally {
  clearTimeout(watchdog);
  if (browser) await browser.close();
  server.close();
}
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
