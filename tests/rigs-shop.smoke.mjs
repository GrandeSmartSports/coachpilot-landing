// The shop: the first screen, in a real browser at phone width.
// Run: node tests/rigs-shop.smoke.mjs
//
// What this guards: the bare address opens in the painted shop (one SVG,
// six labelled tap spots, each to its place) with the three lines under it
// (Today, Learn, Get ready) from the same forecast Hot Trips reads; the shop
// stands at once while the forecast loads, says something true offline, and
// still stands when one line throws or shop.js is missing; tap spots are
// thumb-sized and no label covers another at 360, 390 by 664 and 1280; every
// word reads under all eight skies; the night shop is lit; only gear the app
// knows he owns is drawn; the calendar is this month; the corkboard pins the
// crew's next trip; the dock's home button goes home. Round 1 (behaviour):
// opening the shop signed in asks the crew for fresh state and the corkboard
// follows it; a trip in progress shows on the shop without a bar over the
// lines; the sky follows the forecast when it lands; Today's eyebrow says
// This week over another day's pick; one forecast load is shared; the sky
// button is named on every screen; every way in is tapped for real; opening
// a knot or cast moves Learn on. Round 2: wherever a thing is painted, a tap
// there opens its own place (no neighbour's tap ground or plate lies over
// it) at five sizes; the dock keeps 44 px tabs at 320; and the room has a
// dark anchor near you, one dark header, a door overhead that narrows back
// on diagonal tracks, real depth and a warm wash under each kayak by day.
// Round 3: the room inside the door, its near frame left out, has its own
// darks and a full range; the plates belong to the room (no callout notch,
// shadows with the room's light, no brighter than the gear, the floor tags
// hung from their things); every way in has a thumb's square where a tap
// really lands; the picture is never repainted at the same size (focus
// survives the forecast landing); and the longest real pick still leaves
// the shop and its three lines one screen. Round 4 (paint): the eye
// stands at the door line (the back wall 70% of the width, the door
// overhead 15% of the room at most, a thin header, a narrow jamb), the
// kayaks are the hero on their brackets, the chest is big in the middle
// ground, nothing runs into the calendar or the corkboard; at six sizes
// every hook shows, every plate is smaller than its thing and scales with
// the room, and a tap just under a plate is its own; at night the plates
// take the room's light and the month is never brighter than the bulbs;
// rain is painted; a focused plate's ring reads against any painting.
// Round 4 (behaviour): after "The forecast did not load" the shop asks again
// when signal returns or the phone wakes (once, sharing the one load); a
// throw while it opens never stops the boot; the lines card is the same
// height whatever Today says, so the forecast landing repaints nothing and
// keeps the key where it was; no page scroll at 320 to 430 on a short screen
// with the longest pick; the trip chip is tabbed first; every row 44 px;
// the dock's words have room at 320; Today's eyebrow reads Today over
// today's pick; the library loads as the shop opens; the contrast guard
// sizes each painted word by its own scale; the pegboard holds only its
// hooks, and the kit is the nine rods the inventory states. Round 5: the
// picture is the whole screen and the card lies over its foot (the floor
// runs under it, no ruled lip, no blank card; a long pick grows the card,
// never moves the picture, never covers a plate); the kayaks and the chest
// keep their shape at seven sizes and each plate stays small by its thing;
// rain falls past the door as the scenes' grain; the trip chip holds still
// under a press and its focus ring reads under all eight skies.
// Nothing here reaches a real server (the weather is faked, the crew is
// stubbed).
import { chromium } from "@playwright/test";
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
// The layout at one size: every tap spot's box, every label's box, the dock and the lines.
const boxes = (page) => page.evaluate(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const spots = [...document.querySelectorAll('[data-view="shop"] svg a')].map((a) => ({ id: (a.querySelector("[data-spot]") || {}).getAttribute?.("data-spot"), box: r(a) }));
  const labels = [...document.querySelectorAll('[data-view="shop"] [data-spot-label]')].map((l) => ({ id: l.getAttribute("data-spot-label"), box: r(l), t: l.textContent.trim() }));
  const dock = document.querySelector(".dock"), lines = document.querySelector("[data-shop-lines]");
  return { spots, labels, dock: dock ? r(dock) : null, lines: lines ? r(lines) : null, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth };
});
const over = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
// A crew trip on this phone (stubs, no server): the corkboard pins it.
const pinTrip = (page) => page.evaluate(() => {
  const st = () => ({ me: { id: "u", name: "Coach" }, crew: { id: "c", name: "Crew" }, members: [], sms: true, trips: [{ id: "t1", date: "2026-11-28", status: "idea", title: "Chum on the Green", going: [] }] });
  RIG.crew.session = () => ({ token: "t", userId: "u" });
  RIG.crew.cached = st;
  RIG.crew.state = () => Promise.resolve(st());
  location.hash = "#/learn"; location.hash = "#/";
});
// Where every label is, and every painted thing a label must leave in view.
const clearOf = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-view="shop"]'), R = (b) => ({ x: b.left, y: b.top, r: b.right, b: b.bottom });
  const kind = (e) => ["data-hook", "data-pin-card", "data-pin", "data-kayak", "data-rod", "data-prop"].filter((a) => e.hasAttribute(a)).map((a) => a.slice(5) + (e.getAttribute(a) ? "=" + e.getAttribute(a) : ""))[0];
  const spotOf = (e) => { const g = e.closest("[data-spot]"); return g ? g.getAttribute("data-spot") : ""; };
  const things = [...v.querySelectorAll("svg [data-hook], svg [data-pin-card], svg [data-pin], svg [data-kayak], svg [data-rod], svg [data-prop]")].map((e) => ({ k: kind(e), spot: spotOf(e), box: R(e.getBoundingClientRect()) }));
  // a thing's key shapes, which even its own tag never covers: the reels, the chest's lid and latch, the board and its hooks, the hulls, the calendar, the corkboard
  const keys = [...v.querySelectorAll('svg [data-spot="rods"] .sh-reels, svg .sh-chtop, svg .sh-chlid, svg .sh-latch, svg .sh-peg, svg [data-hook], svg .sh-k1, svg .sh-k2, svg [data-prop="calendar"], svg [data-prop="board"]')].map((e) => ({ k: "key " + ((e.getAttribute("class") || e.getAttribute("data-prop") || "") + "").split(" ")[0], spot: spotOf(e), box: R(e.getBoundingClientRect()) }));
  // each spot's painting, its tap ground left out
  const art = {};
  v.querySelectorAll("svg g[data-spot]").forEach((g) => {
    let u = null;
    g.querySelectorAll(":scope > *:not(.sh-hit)").forEach((e) => { const b = e.getBoundingClientRect(); if (!b.width && !b.height) return; u = u ? { x: Math.min(u.x, b.left), y: Math.min(u.y, b.top), r: Math.max(u.r, b.right), b: Math.max(u.b, b.bottom) } : R(b); });
    art[g.getAttribute("data-spot")] = u;
  });
  const labels = [...v.querySelectorAll("[data-spot-label]")].map((l) => ({ id: l.getAttribute("data-spot-label"), box: R(l.getBoundingClientRect()), fs: parseFloat(getComputedStyle(l).fontSize), h: l.getBoundingClientRect().height }));
  return { things, keys, art, labels };
});
const gap = (a, b) => Math.hypot(Math.max(0, a.x - b.r, b.x - a.r), Math.max(0, a.y - b.b, b.y - a.b));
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
const pinOf = (page) => page.evaluate(() => { const c = document.querySelector('[data-view="shop"] [data-pin-card]'); return c ? { id: c.getAttribute("data-pin-card"), text: [...c.querySelectorAll("text")].map((x) => x.textContent.trim()).join(" ") } : null; });
// A point a thumb can press on a spot's painted thing itself (not its tap
// ground, not under a label), from a grid over what is drawn.
const onThing = (page, id) => page.evaluate((id) => {
  const g = document.querySelector('[data-view="shop"] svg g[data-spot="' + id + '"]'), a = g && g.closest("a");
  let u = null;
  g.querySelectorAll(":scope > *:not(.sh-hit)").forEach((e) => { const b = e.getBoundingClientRect(); if (!b.width && !b.height) return; u = u ? { x: Math.min(u.x, b.left), y: Math.min(u.y, b.top), r: Math.max(u.r, b.right), b: Math.max(u.b, b.bottom) } : { x: b.left, y: b.top, r: b.right, b: b.bottom }; });
  for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
    const x = u.x + (u.r - u.x) * fx, y = Math.max(0, u.y) + (Math.min(innerHeight, u.b) - Math.max(0, u.y)) * fy, h = document.elementFromPoint(x, y);
    if (h && h !== g && g.contains(h) && !h.closest(".sh-hit") && h.closest("a") === a) return { x, y, el: (h.className && h.className.baseVal) || h.tagName };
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
      const v = document.querySelector('[data-view="shop"]'), svgs = v ? v.querySelectorAll("[data-shop] svg") : [];
      const groups = v ? [...v.querySelectorAll("svg g[data-spot]")].map((g) => {
        const a = g.closest("a");
        return { id: g.getAttribute("data-spot"), href: a && (a.getAttribute("href") || a.getAttribute("xlink:href")), kids: g.querySelectorAll("*").length };
      }) : [];
      const labels = v ? [...v.querySelectorAll("[data-spot-label]")].map((l) => ({ id: l.getAttribute("data-spot-label"), text: l.textContent.trim(), href: l.getAttribute("href"), tag: l.tagName,
        vis: !!(l.offsetWidth && l.offsetHeight) && getComputedStyle(l).visibility !== "hidden" })) : [];
      return { view: !!v, svgs: svgs.length, groups, labels, spots: RIG.shop && RIG.shop.spots };
    });
    ok(s.view, "the bare address opens the shop ([data-view=shop])", s);
    ok(s.svgs === 1, "the shop is one SVG", s.svgs);
    ok(s.groups.length === 6 && SPOTS.every((id) => s.groups.some((g) => g.id === id && g.href === WANT[id][1] && g.kids > 3)),
      "six painted groups, each in a link to its place: kayaks Trips, rods Learn, board Crew, pegboard Gear, chest Catches, calendar Seasons", s.groups);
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
    ok(r.length === 2 && !r.some((x) => x.k === "ready") && r[0].k === "today" && r[1].k === "learn", "no season within 30 days (Jan 15): no Get ready row, nothing drawn for it", r);
    const cal = await page.evaluate(() => { const g = document.querySelector('[data-spot="calendar"]'); return { month: g && g.getAttribute("data-month"), text: g ? g.textContent.replace(/\s+/g, " ").trim() : "" }; });
    ok(cal.month === "2027-01" && /\bJAN\b/.test(cal.text), "the calendar shows this month (Jan 2027)", cal);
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

  // ---- tap spots and labels at 320x568, 360, 390x664, 390x844 and 1280 ------
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForTimeout(150);
    const b = await boxes(page), tag = vp.width + "x" + vp.height;
    ok(b.spots.length === 6 && b.spots.every((s) => s.box.w >= 44 && s.box.h >= 44), tag + ": every tap spot is at least 44 by 44", b.spots.map((s) => s.id + " " + Math.round(s.box.w) + "x" + Math.round(s.box.h)));
    const clash = [];
    for (let i = 0; i < b.labels.length; i++) for (let j = i + 1; j < b.labels.length; j++) if (over(b.labels[i].box, b.labels[j].box)) clash.push(b.labels[i].id + "/" + b.labels[j].id);
    ok(b.labels.length === 6 && !clash.length, tag + ": no label covers another", clash);
    ok(b.labels.every((l) => l.box.y >= b.dock.b && l.box.b <= b.lines.y && l.box.x >= 0 && l.box.r <= b.vw), tag + ": every label is in plain view, under the dock and over the lines", b.labels.map((l) => l.id + " " + Math.round(l.box.y) + "-" + Math.round(l.box.b)).concat(["dock " + Math.round(b.dock.b), "lines " + Math.round(b.lines.y)]));
    // each label sits on its own thing
    const offThing = b.labels.filter((l) => { const s = b.spots.find((x) => x.id === l.id); const cx = l.box.x + l.box.w / 2, cy = l.box.y + l.box.h / 2; return !(s && cx >= s.box.x - 12 && cx <= s.box.r + 12 && cy >= s.box.y - 12 && cy <= s.box.b + 12); }).map((l) => [l.id, l.box, (b.spots.find((x) => x.id === l.id) || {}).box]);
    ok(!offThing.length, tag + ": each label sits on its own thing", offThing);
    ok(b.lines.b <= b.vh, tag + ": the three lines are inside the first screen", [b.lines, b.vh]);
    // the open door shows the real sky: a band of it under the dock, whatever the height
    const skyV = await page.evaluate(() => { const e = document.querySelector('[data-view="shop"] .sh-header'), d = document.querySelector(".dock").getBoundingClientRect(); if (!e) return { under: -1, header: null }; const g = e.getBoundingClientRect(); return { dock: Math.round(d.bottom), roof: Math.round(g.top), under: Math.round(g.top - d.bottom) }; });
    ok(skyV.under >= 48, tag + ": the sky shows under the dock, over the roof (" + skyV.under + " px)", skyV);
    // the warm strips under the kayaks are part of the kayaks' tap: no dead line
    const strips = await page.evaluate(() => [...document.querySelectorAll('[data-view="shop"] .sh-strip')].map((e) => {
      const b = e.getBoundingClientRect(), h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), a = h && h.closest("a");
      return a ? a.getAttribute("href") : (h ? h.className && h.className.baseVal || h.tagName : null);
    }));
    ok(strips.length === 2 && strips.every((x) => x === "#/trips"), tag + ": a tap on a kayak's light strip opens Trips", strips);
    // the keyboard walks the labels the way the eye reads the picture: top to bottom, left to right
    const order = await page.evaluate(() => {
      const ls = [...document.querySelectorAll('[data-view="shop"] [data-spot-label]')].map((l) => { const b = l.getBoundingClientRect(); return { id: l.getAttribute("data-spot-label"), x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height }; });
      const read = ls.slice().sort((a, b) => (Math.abs(a.y - b.y) < a.h ? a.x - b.x : a.y - b.y));
      return { dom: ls.map((l) => l.id), read: read.map((l) => l.id) };
    });
    ok(order.dom.join() === order.read.join(), tag + ": the keyboard order follows the picture (" + order.dom.join(", ") + ")", order);
    // labels sit by their things and never cover them: not the hooks Task 5
    // hangs the lures from, not the pinned trip, not the kayaks or the rods
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    await page.waitForTimeout(80);
    const c = await clearOf(page), shrink = (x) => ({ x: x.x + 1, y: x.y + 1, r: x.r - 1, b: x.b - 1 });
    const covered = [];
    // (round 4: the floor tags are tied on to their own things and Gear hangs under its board, so a plate may lie on its own thing, never on a key shape of it)
    c.labels.forEach((l) => c.things.forEach((t) => { if (t.spot !== l.id && over(l.box, shrink(t.box))) covered.push(l.id + " on " + t.k); }));
    c.labels.forEach((l) => c.keys.forEach((t) => { if (over(l.box, shrink(t.box))) covered.push(l.id + " on " + t.k + (t.spot === l.id ? " (its own)" : "")); }));
    const kinds = c.things.map((t) => t.k.split("=")[0]);
    ok(kinds.includes("pin-card") && kinds.filter((k) => k === "hook").length === 12 && !covered.length, tag + ": no label covers a hook, the pinned trip, a kayak, a rod or a prop", covered.length ? covered : kinds.join(","));
    const far = c.labels.filter((l) => { const own = gap(l.box, c.art[l.id]); return own > 30 || SPOTS.some((id) => id !== l.id && gap(l.box, c.art[id]) < own); });
    ok(!far.length, tag + ": each label sits by its own thing, nearer it than any other", far.map((l) => l.id + " " + SPOTS.map((id) => id + ":" + Math.round(gap(l.box, c.art[id]))).join(" ")));
    ok(c.labels.every((l) => l.fs <= 12 && l.fs >= 10 && l.h <= 22), tag + ": the plates are small: 10 to 12 px type (scaled with the room), no taller than 22", c.labels.map((l) => l.id + " " + l.fs + "px " + Math.round(l.h)));
    // the month on the calendar and the day on the pinned card can be read
    if (vp.width === 390) {
      const tx = await page.evaluate(() => { const h = (sel) => { const e = document.querySelector('[data-view="shop"] ' + sel); return e ? +e.getBoundingClientRect().height.toFixed(1) : 0; }; return { month: h(".sh-caltext"), dow: h(".sh-pindow"), day: h(".sh-pinday") }; });
      ok(tx.month >= 10 && tx.dow >= 9 && tx.day >= 16, tag + ": the calendar's month and the pinned card's day are big enough to read (" + [tx.month, tx.dow, tx.day].join(", ") + " px)", tx);
    }
    ok(b.sw <= b.vw, tag + ": nothing runs off the side", b.sw);
    // the dock still holds the four tabs and the sky button, none cut
    const dock = await page.evaluate(() => [...document.querySelectorAll(".dock [data-tab], .dock [data-skymode], .dock [data-home]")].map((e) => ({ t: e.textContent.trim(), cut: e.scrollWidth > e.clientWidth + 1, w: e.getBoundingClientRect().width })));
    // the home button is the shop's: at every width, 320 too, each of the
    // six keeps a thumb's 44 px and no word runs out of its tab
    ok(dock.length === 6 && dock.every((d) => !d.cut && d.w >= 44), tag + ": the dock fits: home, four tabs, the sky, none cut, each at least 44 wide (" + dock.map((d) => (d.t || "home") + " " + d.w.toFixed(1)).join(", ") + ")", dock);
    ok(!errors.length, tag + ": no page errors", errors);
    await ctx.close();
  }

  // ---- round 2: each thing's own paint opens its own place, at every size ----
  // Sampled every 2 px over what is painted of each thing (its tap ground and
  // its shadows left out): what takes a tap there must be its own link or its
  // own plate, never a neighbour's tap ground or a neighbour's plate. Then
  // real clicks on the small parts a thumb aims at: the calendar's month and
  // its left edge, the corkboard's pin, the pinned card's day and date, the
  // chest's lid, each kayak's hull.
  const paintOwners = (page) => page.evaluate(() => {
    const v = document.querySelector('[data-view="shop"]');
    const ghost = (e) => /\bsh-(hit|cast|touch)\b/.test((e.className && e.className.baseVal) || "");
    const owner = (e) => {
      if (!e) return "none";
      const l = e.closest("[data-spot-label]"); if (l) return "label:" + l.getAttribute("data-spot-label");
      const g = e.closest("svg a") && e.closest("svg a").querySelector("[data-spot]"); if (g) return g.getAttribute("data-spot");
      if (e.closest("[data-shop-going]")) return "trip chip";
      if (e.closest(".dock")) return "dock";
      if (e.closest("[data-shop-lines]")) return "lines";
      return "nothing";
    };
    // what is painted at a point: the first thing in the stack that is not a
    // tap ground or a shadow (a plate counts only inside its own box)
    const seen = (x, y, stack) => {
      for (const e of stack) {
        if (e.matches("[data-spot-label]")) { const b = e.getBoundingClientRect(); if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return "label"; continue; }
        if (e.tagName === "svg" || e.matches("html,body,div,main,header,nav")) return "ground";
        if (ghost(e)) continue;
        const g = e.closest && e.closest("g[data-spot]");
        return g ? g.getAttribute("data-spot") : "ground";
      }
      return "ground";
    };
    const out = {};
    v.querySelectorAll("svg g[data-spot]").forEach((g) => {
      const id = g.getAttribute("data-spot");
      let u = null;
      g.querySelectorAll("*:not(.sh-hit)").forEach((e) => { if (e.tagName === "g" || ghost(e)) return; const b = e.getBoundingClientRect(); if (!b.width && !b.height) return; u = u ? { x: Math.min(u.x, b.left), y: Math.min(u.y, b.top), r: Math.max(u.r, b.right), b: Math.max(u.b, b.bottom) } : { x: b.left, y: b.top, r: b.right, b: b.bottom }; });
      const r = { n: 0, lost: {} };
      if (u) for (let y = Math.max(0, Math.ceil(u.y)); y < Math.min(innerHeight, u.b); y += 2) for (let x = Math.max(0, Math.ceil(u.x)); x < Math.min(innerWidth, u.r); x += 2) {
        const stack = document.elementsFromPoint(x, y);
        if (seen(x, y, stack) !== id) continue;
        r.n++;
        const t = owner(stack[0]);
        if (t !== id && t !== "label:" + id) r.lost[t] = (r.lost[t] || 0) + 1;
      }
      out[id] = r;
    });
    return out;
  });
  const AIMS = [["the calendar's month", "calendar", '[data-spot="calendar"] .sh-caltext', 0.5, 0.5], ["the calendar's left edge", "calendar", '[data-spot="calendar"] .sh-paper', 0.08, 0.5],
    ["the calendar's top", "calendar", '[data-spot="calendar"] .sh-paper', 0.5, 0.06], ["the corkboard's pin", "board", '[data-spot="board"] [data-pin]', 0.5, 0.5],
    ["the pinned card's day", "board", '[data-spot="board"] .sh-pindow', 0.5, 0.5], ["the pinned card's date", "board", '[data-spot="board"] .sh-pinday', 0.5, 0.5],
    ["the chest's lid", "chest", '[data-spot="chest"] .sh-chlid', 0.5, 0.15], ["the grey kayak", "kayaks", '[data-kayak="grey"] .sh-k1', 0.5, 0.35], ["the white kayak", "kayaks", '[data-kayak="white"] .sh-k2', 0.5, 0.35]];
  for (const vp of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    await page.waitForTimeout(150);
    const tag = vp.width + "x" + vp.height, o = await paintOwners(page);
    const bad = SPOTS.filter((id) => { const r = o[id], lost = r ? Object.values(r.lost).reduce((a, b) => a + b, 0) : 0; return !r || r.n < 40 || lost / r.n > 0.02; });
    ok(!bad.length, tag + ": every painted thing opens its own place wherever it shows (" + SPOTS.map((id) => { const r = o[id] || { n: 0, lost: {} }, lost = Object.values(r.lost).reduce((a, b) => a + b, 0); return id + " " + (r.n ? (100 * lost / r.n).toFixed(1) : "-") + "% lost" + (lost ? " to " + Object.keys(r.lost).join("/") : ""); }).join(", ") + ")", bad.map((id) => [id, o[id]]));
    const wrong = [];
    for (const [what, id, sel, fx, fy] of AIMS) {
      const at = await page.evaluate(([sel, fx, fy]) => { const e = document.querySelector('[data-view="shop"] ' + sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width * fx, y: b.top + b.height * fy }; }, [sel, fx, fy]);
      if (!at) { wrong.push(what + ": not drawn"); continue; }
      await page.mouse.click(at.x, at.y);
      await page.waitForFunction((h) => location.hash === h, WANT[id][1], { timeout: 1500 }).catch(() => {});
      const h = await page.evaluate(() => location.hash);
      if (h !== WANT[id][1]) wrong.push(what + " at " + Math.round(at.x) + "," + Math.round(at.y) + " opened " + (h || "nothing"));
      await page.evaluate(() => { location.hash = "#/"; });
      await page.waitForSelector('[data-view="shop"] [data-pin-card]');
      await page.waitForTimeout(40);
    }
    ok(!wrong.length, tag + ": a real tap on the calendar's month, its edges, the corkboard's pin, the pinned day and date, the chest's lid and each kayak opens that thing's own place", wrong);
    // round 3: a thumb's square for each way in. Every 2 px of the screen is
    // asked what a tap there opens; for each spot, the largest square whose
    // every point opens its place (the thing or its plate) is at least 44 px.
    // (A link's bounding box can join a small thing and its plate across a
    // gap a thumb would miss: this measures where a tap really lands.)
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
    // the Seasons plate hangs under the calendar, never off toward Trips
    const cal = await page.evaluate(() => { const B = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, r: b.right, y: b.top, b: b.bottom }; }; return { paper: B(document.querySelector('[data-view="shop"] [data-spot="calendar"] .sh-paper')), plate: B(document.querySelector('[data-view="shop"] [data-spot-label="calendar"]')) }; });
    const pcx = (cal.plate.x + cal.plate.r) / 2;
    ok(pcx >= cal.paper.x && pcx <= cal.paper.r && cal.plate.y >= cal.paper.b - 1, tag + ": the Seasons plate sits under the calendar (plate centre " + Math.round(pcx) + ", calendar " + Math.round(cal.paper.x) + " to " + Math.round(cal.paper.r) + ")", cal);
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

  // ---- round 2: the room has value, depth and a light by day ----------------
  // At 390 by 844, measured off the screen with the plates hidden: a dark
  // anchor near you (the header over the door and the left jamb) against a
  // paler back wall, the near floor brightest, the room inside the door (its
  // frame left out) with values as wide as the reference pictures'; the
  // header the near dark band; the door's panels overhead narrowing
  // toward the back and both its tracks running back on the diagonal; a room
  // deep enough that the back wall is under half the opening; and the warm
  // strips under the kayaks throwing a wash on the wall a person can see by
  // day. After dark the door side is the dark one.
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const Y = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const room = async (id) => {
      await sky(page, id);
      const geo = await page.evaluate(() => {
        const v = document.querySelector('[data-view="shop"]'), B = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const q = (s) => [...v.querySelectorAll(s)].map(B);
        return { dock: B(document.querySelector(".dock")), lines: B(v.querySelector("[data-shop-lines]")), wall: B(v.querySelector("[data-shop-wall]")), firs: B(v.querySelector(".w-l2")),
          apron: B(v.querySelector(".sh-apron")), doors: q(".sh-door").sort((a, b) => a.y - b.y), tracks: q(".sh-track"), strips: q(".sh-strip"),
          header: B(v.querySelector(".sh-header")), near: q(".sh-near > *"), jambs: q(".sh-near .sh-frame2") };
      });
      const hide = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label],[data-view="shop"] [data-shop-going]{visibility:hidden!important}' });
      const on = decodePng(await page.screenshot());
      const sg = await page.addStyleTag({ content: '[data-view="shop"] .sh-stripglow{display:none!important}' });
      const off = decodePng(await page.screenshot());
      await sg.evaluate((n) => n.remove());
      await hide.evaluate((n) => n.remove());
      const area = (img, x0, y0, x1, y1) => { const o = []; for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.h, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(img.w, Math.round(x1)); x++) { const i = (y * img.w + x) * img.bpp; o.push([img.px[i], img.px[i + 1], img.px[i + 2]]); } return o; };
      const st = (a) => { const l = a.map((c) => Y(...c)).sort((p, q) => p - q), n = l.length || 1, m = l.reduce((p, q) => p + q, 0) / n; return { mean: Math.round(m), p5: Math.round(l[Math.floor(n * 0.05)] || 0), std: Math.round(Math.sqrt(l.reduce((p, q) => p + (q - m) ** 2, 0) / n)), warm: a.reduce((p, c) => p + c[0] - c[2], 0) / n }; };
      const d0 = geo.doors[0] || { y: geo.wall.y, h: 0 };
      // (round 5: the floor runs on under the card; the room a person sees ends at the card's top)
      const foot = Math.min(geo.apron.y, geo.lines.y);
      const hs = geo.doors.map((d) => d.h);
      // round 3: the painting inside the door alone: between the jambs, from
      // the door's leading edge to the driveway, the near frame left out (its
      // flat dark must not stand in for the room's own values)
      const jl = geo.jambs.filter((b) => b.x < 195).reduce((m, b) => Math.max(m, b.r), 0), jr = geo.jambs.filter((b) => b.x >= 195).reduce((m, b) => Math.min(m, b.x), 390);
      const inNear = (x, y) => geo.near.some((b) => x >= b.x && x < b.r && y >= b.y && y < b.b);
      const roomPx = area(on, jl, d0.y, jr, foot).filter((c, k) => { const w = Math.round(jr) - Math.round(jl), x = Math.round(jl) + (k % w), y = Math.round(d0.y) + Math.floor(k / w); return !inNear(x + 0.5, y + 0.5); });
      return {
        room: st(roomPx), roomBox: [Math.round(jl), Math.round(d0.y), Math.round(jr), Math.round(foot)],
        hdr: geo.header ? (() => { const l = area(on, 40, geo.header.y, 350, geo.header.b).map((c) => Y(...c)).sort((p, q) => p - q); return { h: Math.round(geo.header.h), range: Math.round((l[Math.floor(l.length * 0.95)] || 0) - (l[Math.floor(l.length * 0.05)] || 0)) }; })() : { h: -1, range: 0 }, jamb: st(area(on, 2, geo.wall.y, 12, geo.wall.b)).mean,
        wall: st(area(on, geo.wall.x, geo.wall.y, geo.wall.r, geo.wall.b)).mean, near: st(area(on, 40, foot - 30, 350, foot - 8)).mean,
        panels: hs.length >= 4 ? +(hs[0] / hs[hs.length - 1]).toFixed(2) : 0, tracks: geo.tracks.map((t) => [Math.round(t.x + t.w / 2), Math.round(t.w), Math.round(t.h)]),
        depth: +(geo.wall.h / (foot - d0.y)).toFixed(2),
        wash: geo.strips.map((s) => { const a = st(area(on, s.x + s.w * 0.15, s.b + 2, s.r - s.w * 0.15, s.b + 12)), b = st(area(off, s.x + s.w * 0.15, s.b + 2, s.r - s.w * 0.15, s.b + 12)); return { lift: a.mean - b.mean, warm: Math.round(a.warm - b.warm) }; })
      };
    };
    const R = {};
    for (const id of ["bright", "golden", "overcast", "rain", "night"]) R[id] = await room(id);
    for (const id of ["bright", "golden", "overcast", "rain"]) {
      const r = R[id];
      // The room inside the door, its near frame left out, plates hidden:
      // its own darks and lights as wide as the references' (their scenes
      // spread 56 to 63 with their words on). Rain's own sky spans only
      // #8E9BA6 to #B6C2CB, so its brightest is lower: spread 42.
      ok(r.room.p5 <= 50 && r.room.std >= (id === "rain" ? 42 : 50), id + ": the room inside the door has real darks and a full range of values, like the references (darkest 5% at " + r.room.p5 + ", spread " + r.room.std + ", over " + r.roomBox.join(",") + ")", r.room);
      ok(r.jamb <= 70 && r.jamb <= r.wall - 40, id + ": near is dark and far is pale: the door's frame (" + r.jamb + ") against the back wall (" + r.wall + ")", r);
      ok(r.hdr.h > 0 && r.hdr.h <= 14 && r.hdr.range >= 30, id + ": the header over the opening is thin (" + r.hdr.h + " px) with value in it (" + r.hdr.range + " from its darks to its lights), never a flat dark band", r.hdr);
    }
    for (const id of ["bright", "golden", "overcast"]) ok(R[id].near >= R[id].wall + 25, id + ": the day's light comes in the door: the near floor (" + R[id].near + ") is brightest, the back wall (" + R[id].wall + ") in its shade", R[id]);
    const o = R.overcast;
    ok(o.panels >= 1.4, "the door's panels overhead narrow toward the back (the nearest " + o.panels + " times the deepest)", o.panels);
    ok(o.tracks.length >= 2 && o.tracks.some((t) => t[0] < 195) && o.tracks.some((t) => t[0] > 195) && o.tracks.every((t) => t[1] >= 16 && t[2] >= 16), "both of the door's tracks run back on the diagonal, one each side (" + JSON.stringify(o.tracks) + ")", o.tracks);
    ok(o.depth > 0 && o.depth <= 0.6, "the room has depth: the back wall is under 60% of the opening's height, the floor and ceiling running back to it (" + o.depth + ")", o.depth);
    for (const id of ["bright", "golden", "overcast"]) ok(R[id].wash.length === 2 && R[id].wash.every((w) => w.lift >= 24 && w.warm >= 15), id + ": by day each kayak's strip throws a warm wash a person can see on the wall under it (" + R[id].wash.map((w) => "+" + w.lift + " warmer " + w.warm).join(", ") + ")", R[id].wash);
    ok(R.night.near < R.night.wall && R.night.jamb < R.night.wall, "after dark the door side is the dark one: the near floor (" + R.night.near + ") and the frame (" + R.night.jamb + ") under the lit back wall (" + R.night.wall + ")", R.night);
    ok(!errors.length, "no page errors measuring the room", errors);
    await ctx.close();
  }

  // ---- the lights follow the sky, however it changes -----------------------
  {
    const { ctx, page, errors } = await open({ now: NIGHT_AT });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-shop-light]');
    await page.waitForFunction(() => document.documentElement.getAttribute("data-sky") === "night", null, { timeout: 8000 }).catch(() => {});
    const read = () => page.evaluate(() => {
      const g = document.querySelector('[data-view="shop"] [data-shop-light]'), d = document.querySelector('[data-view="shop"] .sh-day');
      return { sky: document.documentElement.getAttribute("data-sky"), lights: g ? +(+getComputedStyle(g).opacity).toFixed(2) : -1, day: d ? +(+getComputedStyle(d).opacity).toFixed(2) : -1 };
    });
    const a = await read();
    ok(a.sky === "night" && a.lights > 0.9 && a.day < 0.1, "10 PM: night, the shop lights on, no daylight at the door", a);
    await page.click(".dock [data-skymode]");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-sky") === "overcast", null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(100);
    const b = await read();
    ok(b.sky === "overcast" && b.lights < 0.1 && b.day > 0.9, "one Sky tap (held light): the lamps go off and the day comes in, with no repaint", b);
    await page.evaluate(() => { location.hash = "#/learn"; location.hash = "#/"; });
    await page.waitForSelector('[data-view="shop"] [data-shop-light]');
    await page.waitForTimeout(100);
    const c = await read();
    ok(c.lights === b.lights && c.day === b.day, "the same sky looks the same however it was reached (a tap, or a fresh paint)", [b, c]);
    await page.click(".dock [data-skymode]");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-sky") === "night", null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(100);
    const d = await read();
    ok(d.lights > 0.9 && d.day < 0.1, "held dark: the lamps are on again", d);
    ok(!errors.length, "no page errors switching the sky", errors);
    await ctx.close();
  }

  // ---- contrast under all eight skies, and night is lit --------------------
  {
    const { ctx, page, errors } = await open();
    await tripGoing(ctx); // so the trip's few words on the sky are read under every sky too
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    // a crew trip pinned, so the pinned card's words are on the picture too
    await page.evaluate(() => {
      const st = () => ({ me: { id: "u", name: "Coach" }, crew: { id: "c", name: "Crew" }, members: [], sms: true, trips: [{ id: "t1", date: "2026-11-28", status: "idea", title: "Chum on the Green", going: [] }] });
      RIG.crew.session = () => ({ token: "t", userId: "u" }); RIG.crew.cached = st; RIG.crew.state = () => Promise.resolve(st());
    });
    for (const id of SKIES) {
      await sky(page, id);
      // every piece of text the shop shows: each label, each line's words, and the words painted in the picture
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
      const painted = want.filter((x) => x.svg).map((x) => x.t);
      ok(want.length >= 6 + 6 + 1 && want.some((x) => x.t === "2 cards in this trip") && painted.includes("NOV") && painted.includes("SAT") && painted.includes("28") && u.n === want.length && !missed.length,
        id + ": every label, every word of the three lines and every word painted in the picture is measured (" + u.n + " of " + want.length + ")", { missed, painted });
      ok(!u.bad.length, id + ": and every one can be read", u.bad);
    }
    // night: measure what the lights add, not the brightest warm pixel. The
    // same screen with the light group shown and hidden: each lamp's cone
    // must be clearly brighter with it, and each bulb is the hot point.
    const lights = async (id) => {
      await sky(page, id);
      const m = await page.evaluate(() => {
        const g = document.querySelector('[data-view="shop"] [data-shop-light]');
        const B = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
        return { light: !!g, op: g ? +getComputedStyle(g).opacity : 0, lamps: +getComputedStyle(document.documentElement).getPropertyValue("--lamps") || 0,
          cones: [...document.querySelectorAll('[data-view="shop"] .sh-cone')].map(B), bulbs: [...document.querySelectorAll('[data-view="shop"] .sh-bulb')].map(B) };
      });
      const words = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label]{visibility:hidden!important}' });
      const on = decodePng(await page.screenshot());
      const dark = await page.addStyleTag({ content: '[data-view="shop"] [data-shop-light]{display:none!important}' });
      const off = decodePng(await page.screenshot());
      await dark.evaluate((n) => n.remove());
      await words.evaluate((n) => n.remove());
      const px = (img, x, y) => { const p = (Math.min(img.h - 1, Math.max(0, Math.round(y))) * img.w + Math.min(img.w - 1, Math.max(0, Math.round(x)))) * img.bpp; return [img.px[p], img.px[p + 1], img.px[p + 2]]; };
      const L = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      // the middle of each cone, on the screen
      const mean = (img, b) => {
        const x0 = Math.max(0, Math.round(b.x + b.w * 0.25)), x1 = Math.min(img.w, Math.round(b.x + b.w * 0.75)), y0 = Math.max(0, Math.round(b.y + b.h * 0.25)), y1 = Math.min(img.h, Math.round(b.y + b.h * 0.75));
        let t = 0, n = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { t += L(px(img, x, y)); n++; }
        return n ? t / n : 0;
      };
      m.cones = m.cones.map((b) => { const a = mean(on, b), z = mean(off, b); return { on: Math.round(a), off: Math.round(z), ratio: z ? +(a / z).toFixed(2) : 0 }; });
      m.bulbs = m.bulbs.map((b) => { const c = px(on, b.x + b.w / 2, b.y + b.h / 2); return { c, lum: Math.round(L(c)), warm: c[0] - c[2] }; });
      return m;
    };
    const night = await lights("night");
    ok(night.light && night.lamps > 0.5 && night.op > 0.9, "night: the shop's light group is there and on (the pier's lit threshold, --lamps over .5)", night);
    ok(night.cones.length >= 2 && night.cones.every((c) => c.ratio >= 1.5), "night: each lamp's light falls on the wall: its cone is at least 1.5 times brighter with the lights than without (" + night.cones.map((c) => c.off + " to " + c.on).join(", ") + ")", night.cones);
    ok(night.bulbs.length >= 2 && night.bulbs.every((b) => b.lum >= 200 && b.warm >= 25), "night: each bulb is the hot point, warm (" + night.bulbs.map((b) => b.c.join(",")).join("; ") + ")", night.bulbs);
    const day = await lights("overcast");
    ok(day.light && day.op < 0.1, "overcast day: the shop lights are off, the day comes in the door", day);
    ok(day.cones.every((c) => c.ratio < 1.1) && day.bulbs.every((b) => b.lum < 170), "overcast day: the lamps add nothing and the bulbs are dark", day);

    // By day the light comes in the door: a shaft as strong as the sky's sun,
    // and shadows that fall away from it; at night they fall from the lamps.
    const daylight = async (id) => {
      await sky(page, id);
      return page.evaluate(() => {
        const v = document.querySelector('[data-view="shop"]'), s = v.querySelector(".sh-shaft"), c = v.querySelector(".sh-cast");
        const op = (e) => { let o = 1; for (let n = e; n && n !== v; n = n.parentNode) if (n.nodeType === 1) o *= +getComputedStyle(n).opacity; return o; };
        const t = c ? getComputedStyle(c).transform : "none", M = t && t !== "none" ? new DOMMatrix(t) : null;
        return { shaft: s ? +op(s).toFixed(3) : -1, dx: M ? +M.e.toFixed(2) : 0, dy: M ? +M.f.toFixed(2) : 0 };
      });
    };
    const D = {};
    for (const id of ["bright", "golden", "overcast", "rain", "night"]) D[id] = await daylight(id);
    ok(D.bright.shaft >= 0.3 && D.golden.shaft >= 0.3 && D.overcast.shaft > 0.06 && D.overcast.shaft <= 0.2 && D.rain.shaft === 0 && D.night.shaft === 0,
      "the daylight through the door is the sky's: strong under sun and golden hour, faint under overcast, none in rain or at night", D);
    ok(D.bright.dy < 0 && D.bright.dx < 0 && D.night.dy > 0, "shadows obey the light: by day they fall back and up the wall, away from the sun; at night down from the lamps", D);
    // and the room itself looks different under each sky, at a glance
    const roomRgb = async (id) => {
      await sky(page, id);
      const b = await page.evaluate(() => { const w = document.querySelector('[data-view="shop"] [data-shop-wall]').getBoundingClientRect(); return { x: Math.max(0, w.left), y: w.top + w.height * 0.5, w: Math.min(innerWidth, w.right) - Math.max(0, w.left), h: w.height * 0.5 + 40 }; });
      const words = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label]{visibility:hidden!important}' });
      const img = decodePng(await page.screenshot({ clip: { x: b.x, y: b.y, width: b.w, height: b.h } }));
      await words.evaluate((n) => n.remove());
      const t = [0, 0, 0];
      for (let i = 0; i < img.w * img.h; i++) for (let k = 0; k < 3; k++) t[k] += img.px[i * img.bpp + k];
      return t.map((v) => v / (img.w * img.h));
    };
    const rgb = {};
    for (const id of ["bright", "rain", "golden", "overcast"]) rgb[id] = await roomRgb(id);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const Lr = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    ok(dist(rgb.rain, rgb.overcast) >= 18 && Lr(rgb.rain) <= Lr(rgb.overcast) - 8 && rgb.rain[2] - rgb.rain[0] >= rgb.overcast[2] - rgb.overcast[0] + 3,
      "rain is painted, not overcast a shade dimmer: the room is cooler and darker (rain " + rgb.rain.map(Math.round).join(",") + " against overcast " + rgb.overcast.map(Math.round).join(",") + ", apart " + dist(rgb.rain, rgb.overcast).toFixed(1) + ")", { rain: rgb.rain, overcast: rgb.overcast });
    const wet = {};
    // (round 5: the rain is the scenes' grain over the sky and the driveway, not streaks to count; see "rain falls past the door")
    for (const id of ["rain", "overcast"]) { await sky(page, id); wet[id] = await page.evaluate(() => { const v = document.querySelector('[data-view="shop"]'), op = (e) => { let o = 1; for (let n = e; n && n !== v; n = n.parentNode) if (n.nodeType === 1) o *= +getComputedStyle(n).opacity; return +o.toFixed(2); }; const r = [...v.querySelectorAll("[data-rain]")], w = v.querySelector(".sh-wet"); return { rain: r.length ? Math.min(...r.map(op)) : -1, n: r.length, wet: w ? op(w) : -1 }; }); }
    ok(wet.rain.rain >= 0.5 && wet.rain.n >= 2 && wet.rain.wet >= 0.5 && wet.overcast.rain === 0 && wet.overcast.wet === 0, "rain falls past the door (over the sky and the driveway) and the near floor is wet; neither under overcast", wet);
    ok(dist(rgb.bright, rgb.rain) >= 18 && dist(rgb.golden, rgb.overcast) >= 18 && dist(rgb.bright, rgb.overcast) >= 10,
      "the room is not the same under every sky: bright, rain, golden and overcast differ at a glance (" + ["bright/rain " + dist(rgb.bright, rgb.rain).toFixed(1), "golden/overcast " + dist(rgb.golden, rgb.overcast).toFixed(1), "bright/overcast " + dist(rgb.bright, rgb.overcast).toFixed(1)].join(", ") + ")",
      Object.fromEntries(Object.entries(rgb).map(([k, v]) => [k, v.map(Math.round)])));
    // values, not slabs: by day the mat is a mat on the floor, not a pit; by
    // day and night the pegboard is a board on its wall, not a black slab
    // in a black frame
    const meanOf = async (id, sels) => {
      await sky(page, id);
      const words = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label]{visibility:hidden!important}' });
      const img = decodePng(await page.screenshot());
      await words.evaluate((n) => n.remove());
      const boxes = await page.evaluate((sels) => sels.map((q) => { const e = document.querySelector('[data-view="shop"] ' + q); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }), sels);
      return boxes.map((b) => {
        if (!b) return 0;
        const k = img.w / innerW; let t = 0, n = 0;
        for (let y = Math.round((b.y + b.h * 0.3) * k); y < Math.round((b.y + b.h * 0.7) * k); y++) for (let x = Math.round((b.x + b.w * 0.3) * k); x < Math.round((b.x + b.w * 0.7) * k); x++) {
          if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
          const i = (y * img.w + x) * img.bpp; t += 0.2126 * img.px[i] + 0.7152 * img.px[i + 1] + 0.0722 * img.px[i + 2]; n++;
        }
        return n ? Math.round(t / n) : 0;
      });
    };
    const innerW = 390;
    for (const id of ["overcast", "bright", "golden"]) {
      const [mat, floor] = await meanOf(id, [".sh-mat", ".sh-floorref"]);
      ok(floor > 0 && mat >= floor * 0.55, id + ": the mat reads as a mat on the floor, not a dark pit (mat " + mat + ", floor " + floor + ")", [mat, floor]);
    }
    for (const id of ["overcast", "bright", "night"]) {
      const [peg, wall] = await meanOf(id, [".sh-peg", ".sh-sidewref"]);
      // (after dark the right lamp lights it: brighter than its wall is right)
      ok(wall > 0 && peg >= wall * 0.6 && (id === "night" || peg <= wall * 1.25), id + ": the pegboard reads as a board on its wall: never a black slab, never a white sheet by day (board " + peg + ", wall " + wall + ")", [peg, wall]);
    }
    // (a focused plate's ring: measured against the painting in round 4, below)
    ok(!errors.length, "no page errors across the skies", errors);
    await ctx.close();
  }

  // ---- round 3: the plates belong to the room -------------------------------
  // A label is part of the room, never a tooltip chip on the painting: no
  // callout notch; its shadow falls the way the room's own props cast theirs
  // (away from the door by day, down from the lamps after dark); its face
  // is no brighter than the white kayak's light, so the eye lands on the
  // gear first; the plates on the walls are screwed flat, and the two floor
  // spots wear a tag that hangs by its cord from the thing itself.
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    const Lm = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (const id of ["bright", "golden", "overcast", "night"]) {
      await sky(page, id);
      const m = await page.evaluate(() => {
        const v = document.querySelector('[data-view="shop"]'), c = v.querySelector(".sh-cast"), t = c ? getComputedStyle(c).transform : "none", M = t && t !== "none" ? new DOMMatrix(t) : null;
        const shadow = (s) => { let best = null; (s || "").split(/,(?![^(]*\))/).forEach((p) => { if (/inset/.test(p)) return; const n = /(-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/.exec(p); if (n && (!best || +n[3] > best.blur)) best = { x: +n[1], y: +n[2], blur: +n[3] }; }); return best; };
        const rot = (e, pe) => { const tr = getComputedStyle(e, pe).transform; if (!tr || tr === "none") return false; const q = new DOMMatrix(tr); return Math.abs(q.b) > 0.01 || Math.abs(q.c) > 0.01; };
        const art = {};
        v.querySelectorAll("svg g[data-spot]").forEach((g) => { let u = null; g.querySelectorAll("*:not(.sh-hit):not(.sh-cast):not(.sh-touch)").forEach((e) => { if (e.tagName === "g") return; const b = e.getBoundingClientRect(); if (!b.width && !b.height) return; u = u ? { x: Math.min(u.x, b.left), y: Math.min(u.y, b.top), r: Math.max(u.r, b.right), b: Math.max(u.b, b.bottom) } : { x: b.left, y: b.top, r: b.right, b: b.bottom }; }); art[g.getAttribute("data-spot")] = u; });
        const plates = [...v.querySelectorAll("[data-spot-label]")].map((l) => {
          const b = l.getBoundingClientRect(), cs = getComputedStyle(l, "::before"), has = cs.content && cs.content !== "none" && cs.display !== "none";
          // a cord is a thin upright line (a notch, a square turned on its point, is not)
          const cord = has && !rot(l, "::before") && parseFloat(cs.width) <= 3 ? { x: b.left + parseFloat(cs.left) + parseFloat(cs.width) / 2, top: b.top + parseFloat(cs.top), h: parseFloat(cs.height) } : null;
          return { id: l.getAttribute("data-spot-label"), box: { x: b.left, y: b.top, r: b.right, b: b.bottom }, notch: rot(l, "::before") || rot(l, "::after"), shadow: shadow(getComputedStyle(l).boxShadow), cord };
        });
        const k = v.querySelector('[data-kayak="white"] .sh-k2').getBoundingClientRect();
        return { cast: M ? { x: M.e, y: M.f } : null, plates, art, white: { x: k.left, y: k.top, r: k.right, b: k.bottom } };
      });
      const quiet = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label]{color:transparent!important}[data-view="shop"] [data-spot-label]::before{display:none!important}' });
      const img = decodePng(await page.screenshot());
      await quiet.evaluate((n) => n.remove());
      const lums = (b, inset) => { const o = []; for (let y = Math.round(b.y + inset); y < Math.round(b.b - inset); y++) for (let x = Math.round(b.x + inset); x < Math.round(b.r - inset); x++) { if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue; const i = (y * img.w + x) * img.bpp; o.push(Lm([img.px[i], img.px[i + 1], img.px[i + 2]])); } return o.sort((a, b) => a - b); };
      const wl = lums(m.white, 0), white90 = Math.round(wl[Math.floor(wl.length * 0.9)] || 0);
      // a plate's face: its middle value, its words made clear (its screw heads are a few pixels)
      const face = m.plates.map((p) => { const l = lums(p.box, 3); return { id: p.id, lum: Math.round(l[Math.floor(l.length / 2)] || 255) }; });
      const sgn = (x) => (x > 0.05 ? 1 : x < -0.05 ? -1 : 0);
      ok(m.plates.length === 6 && m.plates.every((p) => !p.notch), id + ": no plate has a callout notch", m.plates.filter((p) => p.notch).map((p) => p.id));
      ok(m.cast && m.plates.every((p) => p.shadow && sgn(p.shadow.y) === sgn(m.cast.y) && (sgn(m.cast.x) === 0 || sgn(p.shadow.x) === sgn(m.cast.x))), id + ": each plate's shadow falls the way the room's props cast theirs (" + JSON.stringify(m.cast) + ")", m.plates.map((p) => p.id + " " + JSON.stringify(p.shadow)));
      if (id !== "night") ok(face.every((f) => f.lum <= white90 - 10), id + ": no plate outshines the gear: every face a step under the white kayak's light (" + white90 + ": " + face.map((f) => f.id + " " + f.lum).join(", ") + ")", face);
      const HUNG = ["rods", "chest", "pegboard"], hung = m.plates.filter((p) => HUNG.indexOf(p.id) !== -1), flat = m.plates.filter((p) => HUNG.indexOf(p.id) === -1);
      ok(hung.length === 3 && hung.every((p) => { const a = m.art[p.id]; return p.cord && p.cord.h >= 4 && a && p.cord.x >= a.x && p.cord.x <= a.r && p.cord.top >= a.y - 1 && p.cord.top <= a.b + 1; }), id + ": the two floor tags hang by a cord from their own thing (the rack, the chest), and Gear from its hook on the pegboard", hung.map((p) => [p.id, p.cord, m.art[p.id]]));
      ok(flat.every((p) => !p.cord), id + ": the plates on the back wall are screwed flat, no cord", flat.map((p) => [p.id, p.cord]));
    }
    ok(!errors.length, "no page errors looking at the plates", errors);
    await ctx.close();
  }

  // ---- round 4 (paint): the eye moved in ------------------------------------
  // Coach's picture, seen from the door line a step left of the middle: the
  // back wall at least 70% of the width; the door overhead only its leading
  // edge and first panels, 15% of the room at most; a thin header with value
  // and a narrow jamb (no dark slab down the left side); the two kayaks the
  // hero, each at least 55% of the width, each on two brackets, nothing on
  // them floating off the hull; the rods tall, the chest a big trunk in the
  // middle ground; the calendar and the corkboard clear of every bracket.
  const L4 = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const pxs = (img, b, k = 1) => { const o = []; for (let y = Math.max(0, Math.round(b.y * k)); y < Math.min(img.h, Math.round(b.b * k)); y++) for (let x = Math.max(0, Math.round(b.x * k)); x < Math.min(img.w, Math.round(b.r * k)); x++) { const i = (y * img.w + x) * img.bpp; o.push([img.px[i], img.px[i + 1], img.px[i + 2]]); } return o; };
  const pct = (a, q) => { const l = a.map(L4).sort((p, r) => p - r); return l.length ? Math.round(l[Math.min(l.length - 1, Math.floor(l.length * q))]) : -1; };
  const avg = (a) => { const t = [0, 0, 0]; a.forEach((c) => { t[0] += c[0]; t[1] += c[1]; t[2] += c[2]; }); return t.map((v) => v / (a.length || 1)); };
  const hitBox = (b1, b2) => b1.x < b2.r - 0.5 && b2.x < b1.r - 0.5 && b1.y < b2.b - 0.5 && b2.y < b1.b - 0.5;
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    await sky(page, "overcast");
    const g = await page.evaluate(() => {
      const v = document.querySelector('[data-view="shop"]'), B = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const all = (s) => [...v.querySelectorAll(s)].map(B), U = (bs) => bs.filter(Boolean).reduce((u, b) => u ? { x: Math.min(u.x, b.x), y: Math.min(u.y, b.y), r: Math.max(u.r, b.r), b: Math.max(u.b, b.b) } : { ...b }, null);
      const art = (g) => U([...g.querySelectorAll("*:not(.sh-hit):not(.sh-cast):not(.sh-touch)")].filter((e) => e.tagName !== "g").map(B).filter((b) => b.w || b.h));
      const kayaks = [...v.querySelectorAll("[data-kayak]")].map((k) => {
        const hull = k.querySelector(".sh-k1, .sh-k2"), hb = B(hull);
        // every fitting drawn on the boat sits on the hull, never floating off it
        const off = [...k.querySelectorAll(":scope > *")].filter((e) => !/\bsh-(cast|touch|k1|k2|hullsh|deck|decklit|sheer|keel|klit)\b/.test(e.getAttribute("class") || "")).filter((e) => {
          const bb = e.getBBox(), p = new DOMPoint(bb.x + bb.width / 2, bb.y + bb.height / 2);
          return !hull.isPointInFill(p);
        }).map((e) => e.getAttribute("class"));
        const brackets = [...v.querySelectorAll('[data-bracket="' + k.getAttribute("data-kayak") + '"]')].map(B);
        return { id: k.getAttribute("data-kayak"), hull: hb, off, brackets };
      });
      const irons = all('[data-bracket], [data-spot="kayaks"] .sh-iron, [data-spot="kayaks"] .sh-pad');
      const door = U(all(".sh-door, .sh-doorseal"));
      return { vw: innerWidth, wall: B(v.querySelector("[data-shop-wall]")), jambs: all(".sh-near .sh-frame2").filter((b) => b.x < 195), header: B(v.querySelector(".sh-header")), lines: B(v.querySelector("[data-shop-lines]")),
        apron: B(v.querySelector(".sh-apron")), door, kayaks, irons, cal: B(v.querySelector('[data-prop="calendar"] .sh-paper')), board: B(v.querySelector('[data-prop="board"] .sh-frame')),
        rods: U(all("[data-rod]")), chest: art(v.querySelector('[data-prop="chest"]')), sidel: B(v.querySelector(".sh-sidel")) };
    });
    const hide = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label],[data-view="shop"] [data-shop-going]{visibility:hidden!important}' });
    const img = decodePng(await page.screenshot());
    await hide.evaluate((n) => n.remove());
    // (round 5: the floor runs on under the card, so the room a person sees ends at the card's top)
    const foot = Math.min(g.apron.y, g.lines.y), jamb = g.jambs.reduce((m, b) => Math.max(m, b.r), 0), room = foot - g.header.b;
    const seen = (Math.min(g.wall.r, g.vw) - Math.max(g.wall.x, jamb, 0)) / g.vw;
    ok(seen >= 0.7, "390x844: the back wall spans " + Math.round(seen * 100) + "% of the picture's width (at least 70%: the eye stands at the door line)", { wall: g.wall, jamb });
    ok(g.door && (g.door.b - Math.max(g.door.y, g.header.b)) <= 0.15 * room, "390x844: the door overhead shows only its leading edge and first panels: " + Math.round(g.door ? g.door.b - Math.max(g.door.y, g.header.b) : -1) + " px of a " + Math.round(room) + " px room (15% at most)", g.door);
    const hp = pxs(img, { x: 40, y: g.header.y, r: 350, b: g.header.b });
    ok(g.header.h <= 14 && pct(hp, 0.95) - pct(hp, 0.05) >= 30, "390x844: the header over the opening is thin (" + Math.round(g.header.h) + " px) and has value, not a flat dark band (its values " + pct(hp, 0.05) + " to " + pct(hp, 0.95) + ")", g.header);
    // the dark at the left edge is the jamb alone: a narrow near edge, then the room
    const runs = [0.3, 0.5, 0.7].map((f) => {
      const y = Math.round(g.wall.y + g.wall.h * f), wallL = pct(pxs(img, { x: 120, y: y - 2, r: 200, b: y + 2 }), 0.5);
      let x = 0; while (x < 120 && L4(pxs(img, { x, y, r: x + 1, b: y + 1 })[0]) < wallL - 45) x++;
      return x;
    }).sort((a, b) => a - b);
    ok(jamb <= 12 && runs[1] <= 16, "390x844: the left jamb is a narrow near-dark edge (" + Math.round(jamb) + " px; the dark at the left runs " + runs.join(", ") + " px), never one slab with the side wall", { jamb, runs });
    if (g.sidel && g.sidel.r > jamb + 1 && g.sidel.x < g.vw) {
      const sl = pct(pxs(img, { x: Math.max(jamb, g.sidel.x) + 1, y: g.wall.y + 40, r: Math.min(g.sidel.r, g.vw) - 1, b: g.wall.b - 40 }), 0.5), jl = pct(pxs(img, { x: 1, y: g.wall.y + 40, r: Math.max(2, jamb - 1), b: g.wall.b - 40 }), 0.5);
      ok(sl >= jl + 20, "390x844: the left wall has its own lighter value than the jamb (" + sl + " against " + jl + ")", { sl, jl });
    }
    ok(g.kayaks.length === 2 && g.kayaks.every((k) => k.hull.w >= 0.55 * g.vw), "390x844: the kayaks are the hero: each spans at least 55% of the width (" + g.kayaks.map((k) => k.id + " " + Math.round(100 * k.hull.w / g.vw) + "%").join(", ") + ")", g.kayaks.map((k) => k.hull));
    ok(g.kayaks.every((k) => k.brackets.length === 2 && k.brackets.every((b) => b.y <= k.hull.b && b.b >= k.hull.b - 1 && b.x >= k.hull.x && b.r <= k.hull.r)), "390x844: each kayak rests on two wall brackets under its hull", g.kayaks.map((k) => [k.id, k.hull, k.brackets]));
    ok(g.kayaks.every((k) => !k.off.length), "390x844: nothing on a kayak floats off its hull (no handle over the deck)", g.kayaks.map((k) => [k.id, k.off]));
    const white = g.kayaks.find((k) => k.id === "white");
    ok(g.rods && white && g.rods.y <= white.hull.b, "390x844: the rods stand tall, up toward the lower kayak (their tips at " + Math.round(g.rods.y) + ", its keel at " + Math.round(white ? white.hull.b : -1) + ")", g.rods);
    ok(g.chest && g.chest.r - g.chest.x >= 0.28 * g.vw && g.chest.b >= g.wall.b + 8 && g.chest.b <= foot - 30, "390x844: the chest is a big trunk in the middle ground (" + Math.round(g.chest ? g.chest.r - g.chest.x : 0) + " px wide, its foot at " + Math.round(g.chest ? g.chest.b : 0) + " between the back wall's foot " + Math.round(g.wall.b) + " and the card's top " + Math.round(foot) + ")", g.chest);
    const runInto = g.irons.filter((b) => (g.cal && hitBox(b, g.cal)) || (g.board && hitBox(b, g.board)));
    ok(g.cal && g.board && !runInto.length, "390x844: no kayak bracket or arm runs into the calendar or the corkboard", runInto);
    ok(!errors.length, "no page errors looking at the room's shape", errors);
    await ctx.close();
  }

  // At six sizes: every pegboard hook in plain view (no frame, fade, shelf or
  // plate over it); every plate smaller than its thing, its type 10 to 12 px
  // and scaled with the room; just under a plate a tap opens that plate's
  // place or nothing; and at 320 no two ways in share any tap ground.
  const SIX = [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }];
  const fsAt = {};
  for (const vp of SIX) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    await page.waitForTimeout(120);
    const tag = vp.width + "x" + vp.height;
    const m = await page.evaluate(() => {
      const v = document.querySelector('[data-view="shop"]'), svg = v.querySelector("svg"), sb = svg.getBoundingClientRect();
      const mask = getComputedStyle(svg).maskImage || getComputedStyle(svg).webkitMaskImage || "none", fade = Math.max(0, ...[...mask.matchAll(/(\d+(?:\.\d+)?)px/g)].map((x) => +x[1]).filter((x) => x < 200));
      const B = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const owner = (e) => { if (!e) return "nothing"; const l = e.closest("[data-spot-label]"); if (l) return "label:" + l.getAttribute("data-spot-label"); const a = e.closest("svg a"), g = a && a.querySelector("[data-spot]"); if (g) return g.getAttribute("data-spot"); if (e.closest(".dock")) return "dock"; if (e.closest("[data-shop-lines]")) return "lines"; return "nothing"; };
      const hooks = [...v.querySelectorAll("[data-hook]")].map((h) => { const b = B(h), cx = (b.x + b.r) / 2, cy = (b.y + b.b) / 2, at = document.elementFromPoint(cx, cy); return { cx: Math.round(cx), cy: Math.round(cy), inView: cx >= 0 && cx <= innerWidth && cy >= 0 && cy <= innerHeight, clear: cx - sb.left >= fade + 2 && sb.right - cx >= fade + 2, on: at === h || !!(at && at.closest('[data-spot="pegboard"]') && !at.closest("[data-spot-label]")), what: at ? (at.getAttribute("class") || at.tagName) : null }; });
      const art = {};
      v.querySelectorAll("svg g[data-spot]").forEach((g) => { let u = null; g.querySelectorAll("*:not(.sh-hit):not(.sh-cast):not(.sh-touch)").forEach((e) => { if (e.tagName === "g") return; const b = e.getBoundingClientRect(); if (!b.width && !b.height) return; u = u ? { x: Math.min(u.x, b.left), y: Math.min(u.y, b.top), r: Math.max(u.r, b.right), b: Math.max(u.b, b.bottom) } : { x: b.left, y: b.top, r: b.right, b: b.bottom }; }); art[g.getAttribute("data-spot")] = u; });
      const plates = [...v.querySelectorAll("[data-spot-label]")].map((l) => {
        const b = B(l), id = l.getAttribute("data-spot-label"), st = l.style, ring = ["--rt", "--rr", "--rb", "--rl"].map((k) => parseFloat(st.getPropertyValue(k)) || 0);
        const under = [];
        for (const dy of [2, 5, 9]) for (const fx of [0.2, 0.5, 0.8]) { const o = owner(document.elementFromPoint(b.x + b.w * fx, b.b + dy)); if (o !== "label:" + id && o !== id && o !== "nothing" && o !== "lines" && o !== "dock") under.push(dy + "px under at " + fx + ": " + o); }
        return { id, box: b, fs: parseFloat(getComputedStyle(l).fontSize), ring, tap: { x: b.x - ring[3], y: b.y - ring[0], r: b.r + ring[1], b: b.b + ring[2] }, under };
      });
      const grounds = [...v.querySelectorAll("svg g[data-spot]")].map((g) => ({ id: g.getAttribute("data-spot"), boxes: [...g.querySelectorAll(":scope > .sh-hit")].map(B) }));
      return { fade, hooks, art, plates, grounds };
    });
    fsAt[tag] = m.plates.map((p) => p.fs);
    const hid = m.hooks.filter((h) => !h.inView || !h.clear || !h.on);
    ok(m.hooks.length === 12 && !hid.length, tag + ": all twelve pegboard hooks are in plain view (none off the edge, under the side fade " + m.fade + " px, a frame, a shelf or a plate)", hid);
    const big = m.plates.filter((p) => { const a = m.art[p.id]; return !a || p.box.w * p.box.h >= (a.r - a.x) * (a.b - a.y); });
    ok(m.plates.length === 6 && !big.length, tag + ": every plate is smaller than its thing (" + m.plates.map((p) => { const a = m.art[p.id]; return p.id + " " + Math.round(p.box.w * p.box.h) + "/" + (a ? Math.round((a.r - a.x) * (a.b - a.y)) : "-"); }).join(", ") + ")", big.map((p) => p.id));
    ok(m.plates.every((p) => p.fs >= 10 && p.fs <= 12), tag + ": the plates' type is 10 to 12 px, scaled with the room, never under the floor (" + m.plates.map((p) => p.id + " " + p.fs).join(", ") + ")", m.plates.map((p) => p.fs));
    const flush = m.plates.filter((p) => p.under.length);
    ok(!flush.length, tag + ": just under every plate a tap opens that plate's place or nothing, never a neighbour's", flush.map((p) => [p.id, p.under]));
    if (vp.width === 320) {
      const areas = m.grounds.map((g) => ({ id: g.id, boxes: g.boxes.concat([m.plates.find((p) => p.id === g.id).tap]) })), clash = [];
      for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) for (const a of areas[i].boxes) for (const b of areas[j].boxes) if (hitBox(a, b)) clash.push(areas[i].id + "/" + areas[j].id);
      ok(!clash.length, tag + ": no two ways in share any tap ground (things' grounds and plates' rings)", [...new Set(clash)]);
    }
    ok(!errors.length, tag + ": no page errors at this size", errors);
    await ctx.close();
  }
  ok(fsAt["390x844"] && fsAt["768x1024"] && Math.max(...fsAt["390x844"]) < 12 && Math.min(...fsAt["768x1024"]) >= Math.max(...fsAt["390x844"]), "the plates scale with the room: smaller than the old fixed 12 px at 390 by 844, no smaller on a tablet (" + JSON.stringify(fsAt) + ")", fsAt);

  // By night each plate takes the room's light where it hangs (warm, about as
  // bright as the wall round it), not a cool chip; the calendar's month is
  // never brighter than the bulbs; the pinned day reads at every size; and a
  // focused plate's ring reads at 3 to 1 against the painting by day and night.
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    await sky(page, "night");
    const boxes = await page.evaluate(() => ({ plates: [...document.querySelectorAll('[data-view="shop"] [data-spot-label]')].map((l) => { const b = l.getBoundingClientRect(); return { id: l.getAttribute("data-spot-label"), x: b.left, y: b.top, r: b.right, b: b.bottom }; }),
      month: (() => { const b = document.querySelector('[data-view="shop"] .sh-caltext').getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; })(),
      bulbs: [...document.querySelectorAll('[data-view="shop"] .sh-bulb')].map((e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }) }));
    const quiet = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label]{color:transparent!important}' });
    const lit = decodePng(await page.screenshot());
    await quiet.evaluate((n) => n.remove());
    const gone = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label]{visibility:hidden!important}' });
    const bare = decodePng(await page.screenshot());
    await gone.evaluate((n) => n.remove());
    const faces = boxes.plates.map((p) => {
      const f = avg(pxs(lit, { x: p.x + 3, y: p.y + 3, r: p.r - 3, b: p.b - 3 })), wall = pct(pxs(bare, { x: p.x - 8, y: p.y - 6, r: p.r + 8, b: p.b + 6 }), 0.5);
      return { id: p.id, face: f.map(Math.round), lum: Math.round(L4(f)), wall, warm: Math.round(f[0] - f[2]) };
    });
    ok(faces.every((f) => f.warm >= 6 && f.lum >= f.wall * 0.85), "night: each plate takes the room's light where it hangs, warm and about as bright as the wall round it, not a cool chip (" + faces.map((f) => f.id + " " + f.face.join(",") + " on " + f.wall).join("; ") + ")", faces);
    const mp = pxs(lit, boxes.month), month = pct(mp, 0.98), bulbs = boxes.bulbs.map((b) => Math.round(L4(pxs(lit, { x: b.x - 0.5, y: b.y - 0.5, r: b.x + 0.5, b: b.y + 0.5 })[0])));
    ok(bulbs.length >= 2 && month < Math.min(...bulbs) - 10, "night: the calendar's month (" + month + ") is never brighter than the bulbs (" + bulbs.join(", ") + ")", { month, bulbs });
    // the focus ring: its two tones against the painting round the plate
    const rings = [];
    for (const id of ["night", "golden"]) {
      await sky(page, id);
      const flat = decodePng(await page.screenshot());
      for (const p of await page.evaluate(() => [...document.querySelectorAll('[data-view="shop"] [data-spot-label]')].map((l) => l.getAttribute("data-spot-label")))) {
        await page.focus('[data-view="shop"] [data-spot-label="' + p + '"]');
        const r = await page.evaluate(() => { const l = document.activeElement, cs = getComputedStyle(l), b = l.getBoundingClientRect(); const cx = document.createElement("canvas").getContext("2d"); const rgb = (c) => { cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const sh = /((?:rgba?|color|oklab|oklch|lab|lch)\([^)]*\)|#[0-9a-f]+)[^,]*?0px 0px 0px (\d+(?:\.\d+)?)px/i.exec(cs.boxShadow) || /0px 0px 0px (\d+(?:\.\d+)?)px ((?:rgba?|color|oklab|oklch|lab|lch)\([^)]*\))/i.exec(cs.boxShadow);
          return { fv: l.matches(":focus-visible"), outline: rgb(cs.outlineColor), ow: parseFloat(cs.outlineWidth), off: parseFloat(cs.outlineOffset), halo: sh ? rgb(/^\d/.test(sh[1]) ? sh[2] : sh[1]) : null, box: { x: b.left, y: b.top, r: b.right, b: b.bottom } }; });
        const o = r.off + r.ow + 2;
        const sides = [[r.box.x - o - 5, r.box.y, r.box.x - o, r.box.b], [r.box.r + o, r.box.y, r.box.r + o + 5, r.box.b], [r.box.x, r.box.y - o - 5, r.box.r, r.box.y - o], [r.box.x, r.box.b + o, r.box.r, r.box.b + o + 5]].map(([x, y, rr, bb]) => avg(pxs(flat, { x, y, r: rr, b: bb })));
        const worst = Math.min(...sides.map((c) => Math.max(contrast(r.outline, c), r.halo ? contrast(r.halo, c) : 0)));
        rings.push({ sky: id, p, ok: r.fv && r.ow >= 3 && worst >= 3 && (!r.halo || contrast(r.outline, r.halo) >= 3), worst: +worst.toFixed(2), r: { ow: r.ow, outline: r.outline, halo: r.halo } });
      }
    }
    const weak = rings.filter((x) => !x.ok);
    ok(rings.length === 12 && !weak.length, "a focused plate's ring reads at 3 to 1 against the painting round it, by day and night (worst " + Math.min(...rings.map((x) => x.worst)) + ")", weak.length ? weak : rings.map((x) => x.sky + " " + x.p + " " + x.worst));
    ok(!errors.length, "no page errors looking at the plates by night", errors);
    await ctx.close();
  }
  // every word on the shop reads at the small and the tablet sizes too, the pinned day included
  for (const [vp, ids] of [[{ width: 360, height: 780 }, ["golden", "bright"]], [{ width: 320, height: 568 }, ["golden", "night"]], [{ width: 768, height: 1024 }, ["night"]]]) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    for (const id of ids) {
      await sky(page, id);
      const u = await unreadable(page, '[data-view="shop"] [data-shop]', { svg: true, width: vp.width, height: vp.height });
      ok(u.n >= 9 && u.seen.some((x) => x.t === "28") && !u.bad.length, vp.width + "x" + vp.height + " " + id + ": every plate and painted word reads, the pinned day included (" + u.n + " measured)", u.bad);
    }
    ok(!errors.length, "no page errors reading the small sizes", errors);
    await ctx.close();
  }

  // ---- only his gear; this month; the crew's next trip ---------------------
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const g = await page.evaluate(() => {
      const svg = document.querySelector('[data-view="shop"] [data-shop] svg');
      const kit = RIG.shop.kit;
      return { kayaks: svg.querySelectorAll("[data-kayak]").length, rods: svg.querySelectorAll("[data-rod]").length, kitKayaks: kit && kit.kayaks, kitRods: kit && kit.rods && kit.rods.length,
        rack: svg.querySelector("[data-rack]") ? +svg.querySelector("[data-rack]").getAttribute("data-holds") : 0,
        lures: svg.querySelectorAll("[data-lure]").length, text: svg.textContent, jersey: svg.querySelectorAll("[data-jersey]").length,
        month: svg.querySelector('[data-spot="calendar"]').getAttribute("data-month"), cal: svg.querySelector('[data-spot="calendar"]').textContent.replace(/\s+/g, " ").trim(),
        pin: !!svg.querySelector("[data-pin]"), card: !!svg.querySelector("[data-pin-card]") };
    });
    ok(g.kitKayaks === 2 && g.kayaks === 2, "two kayaks, his two", g);
    const kit = await page.evaluate(() => ({ ids: RIG.shop.kit.rods.map((r) => r.id), cap: RIG.shop.rack, drawn: [...document.querySelectorAll('[data-view="shop"] svg [data-rod]')].map((e) => e.getAttribute("data-rod")) }));
    // (the rack stands them in its own order, a bare rod between reels, so the ids are compared as a set)
    const STATED = ["surf-1", "surf-2", "river-1", "river-2", "salmon-86", "micro", "fly-4", "baitcaster", "spin-7"];   // what the inventory and run cards state, written here on their own
    ok(kit.ids.slice().sort().join() === STATED.slice().sort().join() && g.rods === STATED.length, "the rods drawn are the nine the inventory states: a rod with no source in the kit would be caught", kit.ids);
    ok(kit.ids.length >= 5 && g.rods === Math.min(kit.ids.length, kit.cap) && kit.drawn.slice().sort().join() === kit.ids.slice(0, kit.cap).sort().join(), "the rack holds his rods: one drawn for each rod in RIG.shop.kit, up to the rack's " + kit.cap, kit);
    // the pegboard is its board and twelve bare hooks (lures arrive in Task 5): every shape in it is the board's or a hook's own
    const peg = await page.evaluate(() => { const gp = document.querySelector('[data-view="shop"] svg [data-spot="pegboard"]'); return { classes: [...new Set([...gp.querySelectorAll("[class]")].map((e) => e.getAttribute("class")))], other: [...gp.querySelectorAll("text,image,use,[data-lure]")].length, hooks: gp.querySelectorAll("[data-hook]").length }; });
    const PEGOK = ["sh-hit", "sh-cast", "sh-touch", "sh-pegf", "sh-propl", "sh-peg", "sh-pegsh", "sh-propf", "sh-pegholes", "sh-pegdot", "sh-hookb", "sh-hook", "sh-iron"];
    ok(peg.hooks === 12 && !peg.other && peg.classes.every((c) => PEGOK.indexOf(c) !== -1) && g.lures === 0, "the pegboard draws only its board and twelve bare hooks: nothing hung there that no data confirms", peg);
    // the whole drawn markup (labels, titles, data), and the kit's own makes never reach it
    const markup = await page.evaluate(async () => { const el = RIG.shop.kit.rods[0]; Object.assign(el, { brand: "Zorbo", model: "Quantum Nine", name: "Zorbo Quantum Nine" });
      try { location.hash = "#/learn"; await new Promise((r) => setTimeout(r, 150)); location.hash = "#/"; await new Promise((r) => setTimeout(r, 250)); return document.querySelector("[data-shop]").innerHTML; } finally { delete el.brand; delete el.model; delete el.name; } });
    ok(!/Shimano|Scimitar|Abu|Garcia|Black Max|Valor|Ascend|Ryobi|Yeti|YETI|GRANDE|TORTILLA/i.test(g.text) && g.jersey === 0 && markup.length > 5000 && !/Zorbo|Quantum/.test(markup), "no brand or model names and no jerseys in the drawing; a make in the kit never reaches it", g.text);
    ok(g.month === "2026-11" && /\bNOV\b/.test(g.cal), "the calendar shows this month", g);
    ok(g.pin && !g.card, "signed out: the corkboard has an empty pin, no card", g);
    // a crew trip saved on this phone: pinned
    await page.evaluate(() => {
      RIG.crew.session = () => ({ token: "t", userId: "u" });
      RIG.crew.cached = () => ({ me: { id: "u", name: "Coach" }, crew: { id: "c", name: "Crew" }, members: [], sms: true,
        trips: [{ id: "t9", date: "2026-12-05", status: "planned", title: "Squid at Redondo", going: [] }, { id: "t1", date: "2026-11-28", status: "idea", title: "Chum on the Green", going: [] },
          { id: "t0", date: "2026-11-20", status: "done", title: "Old one", going: [] }] });
      location.hash = "#/learn"; location.hash = "#/";
    });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const pin = await page.evaluate(() => { const c = document.querySelector('[data-view="shop"] [data-pin-card]'); return c ? { text: [...c.querySelectorAll("text")].map((x) => x.textContent.trim()).join(" "), trip: c.getAttribute("data-pin-card") } : null; });
    ok(pin && pin.trip === "t1" && /\b28\b/.test(pin.text) && /SAT/.test(pin.text), "a crew trip saved on this phone: its next one is pinned on the corkboard (Sat 28)", pin);
    ok(!errors.length, "no page errors", errors);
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
    await page.waitForSelector('[data-view="shop"] svg a');
    const k = await page.evaluate(() => { const g = document.querySelector('[data-view="shop"] svg [data-spot="kayaks"]'), b = g.getBoundingClientRect(); return { x: b.left + b.width * 0.5, y: b.top + b.height * 0.15 }; });
    await page.mouse.click(k.x, k.y);
    await page.waitForSelector('[data-view="trips"]', { timeout: 5000 }).catch(() => {});
    ok(/#\/trips$/.test(page.url()), "tapping the kayaks themselves opens Trips", page.url());
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // ---- signed in: opening the shop asks the crew, and the corkboard follows ----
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
    await page.waitForFunction(() => { const c = document.querySelector('[data-view="shop"] [data-pin-card]'); return c && c.getAttribute("data-pin-card") === "t2"; }, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    let pin = await pinOf(page);
    ok(calls.state === 1 && pin && pin.id === "t2" && /SUN/.test(pin.text) && /\b29\b/.test(pin.text), "opening the shop asks the crew for fresh state once, and the board pins what the crew has now (Sun 29, not the saved Sat 28)", { asked: calls.state, pin });
    // Back from Messages while on the shop: what the crew did meanwhile is asked for, and the board follows.
    server = [{ id: "t2", date: "2026-11-29", status: "done", title: "Coho on the Green", going: [] }, { id: "t3", date: "2026-11-30", status: "idea", title: "Squid at Redondo", from: 18, going: [] }];
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForFunction(() => { const c = document.querySelector('[data-view="shop"] [data-pin-card]'); return c && c.getAttribute("data-pin-card") === "t3"; }, null, { timeout: 5000 }).catch(() => {});
    pin = await pinOf(page);
    ok(calls.state === 2 && pin && pin.id === "t3" && /MON/.test(pin.text) && /\b30\b/.test(pin.text), "back on the shop from another app: the crew is asked again and the board repaints (Mon 30)", { asked: calls.state, pin });
    // All of it gone: the board is an empty pin again.
    server = [{ id: "t3", date: "2026-11-30", status: "done", title: "Squid at Redondo", going: [] }];
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForFunction(() => !document.querySelector('[data-view="shop"] [data-pin-card]') && !!document.querySelector('[data-view="shop"] [data-pin="empty"]'), null, { timeout: 5000 }).catch(() => {});
    ok(!(await pinOf(page)) && await page.locator('[data-view="shop"] [data-pin="empty"]').count() === 1, "and when nothing is ahead any more, the board is an empty pin");
    ok(!calls.other.length, "nothing else is asked of the crew servers", calls.other);
    ok(!errors.length, "no page errors", errors);
    await ctx.close();
  }

  // ---- the next trip is worked out once: the board pins Trips' first crew card ----
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
    await fake(ctx, { days: DAYS, now: NOW });
    // two on Sunday (the earlier start first), one with no start, one done, one past
    const trips = [{ id: "late", date: "2026-11-29", status: "idea", title: "Squid", from: 18, going: [] }, { id: "early", date: "2026-11-29", status: "planned", title: "Coho", from: 6, going: [] },
      { id: "open", date: "2026-11-29", status: "idea", title: "Chum", going: [] }, { id: "gone", date: "2026-11-28", status: "done", title: "Old", going: [] }, { id: "was", date: "2026-11-26", status: "planned", title: "Past", going: [] }];
    const calls = await crewServer(ctx, () => trips);
    await signedIn(ctx, trips);
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    await page.goto(base + "#/trips", { waitUntil: "load" });
    await page.waitForSelector("[data-cw-trips] [data-cw-trip]");
    const first = await page.getAttribute("[data-cw-trips] [data-cw-trip]", "data-cw-trip");
    await page.click(".dock [data-home]");
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    const pin = await pinOf(page);
    ok(first === "early" && pin && pin.id === first, "the corkboard pins the same trip the Trips tab lists first (" + first + ")", { first, pin });
    ok(!calls.other.length, "nothing else asked", calls.other);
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
      const others = [...v.querySelectorAll("[data-spot-label], [data-shop-lines], svg [data-kayak], svg [data-rod], svg [data-prop], svg [data-hook], svg [data-pin]")].map(R);
      const eave = v.querySelector(".sh-header"), dock = document.querySelector(".dock");
      return { text: e.textContent.replace(/\s+/g, " ").trim(), href: e.getAttribute("href"), box: b, own: !!(hit && e.contains(hit)), vw: innerWidth, vh: innerHeight,
        clash: others.filter((o) => b.x < o.r - 0.5 && o.x < b.r - 0.5 && b.y < o.b - 0.5 && o.y < b.b - 0.5).length,
        dock: Math.round(dock.getBoundingClientRect().bottom), eave: eave ? Math.round(eave.getBoundingClientRect().top) : null };
    });
    ok(go && go.text === "2 cards in this trip" && go.href === "#/trips" && go.own && go.box.x >= 0 && go.box.r <= go.vw && go.box.y >= go.dock && go.box.b <= go.eave && !go.clash,
      tag + " with a trip going: the shop says so on its sky (\"2 cards in this trip\"), under the dock, over the roof, covering nothing", go);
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
    const n = await page.evaluate(() => ({ labels: document.querySelectorAll("[data-spot-label]").length, svg: document.querySelectorAll("[data-shop] svg").length, rows: document.querySelectorAll("[data-shop-line]").length }));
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
  // Today says, never the card's height, so the picture is neither repainted
  // nor moved and the key that was on a plate (or the trip chip) stays on it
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
      return { paints: window.__paints, card: +c.height.toFixed(1), shop: s.clientWidth + "x" + s.clientHeight, top: +c.top.toFixed(1), focus: a.getAttribute("data-spot-label") || (a.hasAttribute("data-shop-going") ? "going" : a.tagName), today: (document.querySelector('[data-shop-line="today"] [data-line-head]') || {}).textContent }; });
    const tag = vp.width + "x" + vp.height;
    for (const target of ["going", "calendar"]) {
      await page.focus(target === "going" ? "[data-shop-going]" : '[data-view="shop"] [data-spot-label="calendar"]');
      const a = await snap();
      if (target === "going") { ok(/Checking/.test((await todayText(page))), tag + ": the forecast is still out, Today says it is checking", a); }
      else { release(); await picked(page); await page.waitForTimeout(350); }
      if (target === "going") { release(); await picked(page); await page.waitForTimeout(350); }
      const b = await snap();
      ok(a.card === b.card && a.shop === b.shop && a.top === b.top && a.paints === b.paints, tag + ": the forecast landing leaves the lines card the same height (" + a.card + " px) and the picture unpainted and unmoved (" + a.paints + " paints, box " + a.shop + ", then " + b.paints + ", " + b.shop + ")", [a, b]);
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
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press("Tab");
      seq.push(await page.evaluate(() => { const a = document.activeElement, b = a.getBoundingClientRect(); return a.hasAttribute("data-shop-going") ? { id: "going", y: b.top + b.height / 2, x: b.left + b.width / 2 } : a.getAttribute("data-spot-label") ? { id: a.getAttribute("data-spot-label"), y: b.top + b.height / 2, x: b.left + b.width / 2, h: b.height } : { id: a.tagName + (a.getAttribute("data-shop-line") || "") }; }));
    }
    const tag = vp.width + "x" + vp.height, labels = seq.filter((s) => s.id !== "going" && s.y != null);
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
  // ---- round 5: the picture runs under the card ---------------------------
  // The card crosses the picture's foot (identity rule 2): the picture's box
  // runs on under the card, the floor runs under its top edge, no ruled line
  // closes the room off above it, and the card keeps no blank room for a
  // longer pick (a longer one grows it up over the near floor, never moving
  // the picture). The room the eye sees is bigger for it. At seven sizes the
  // kayaks and the chest keep their shape (a short screen never stretches
  // them), and each plate stays small by its thing: the back wall's plates no
  // wider than what they name, and every plate under 45% of its thing.
  const SEVEN = [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 375, height: 667 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }];
  const ROOM_MIN = { "320x568": 190, "390x664": 300, "390x844": 470 };
  for (const vp of SEVEN) {
    const { ctx, page, errors } = await open({ viewport: vp });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await pinTrip(page);
    await page.waitForSelector('[data-view="shop"] [data-pin-card]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(200);
    const tag = vp.width + "x" + vp.height;
    const m = await page.evaluate(() => {
      const v = document.querySelector('[data-view="shop"]'), B = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const art = (g) => { let u = null; g.querySelectorAll("*:not(.sh-hit):not(.sh-cast):not(.sh-touch)").forEach((e) => { if (e.tagName === "g") return; const b = e.getBoundingClientRect(); if (!b.width && !b.height) return; u = u ? { x: Math.min(u.x, b.left), y: Math.min(u.y, b.top), r: Math.max(u.r, b.right), b: Math.max(u.b, b.bottom) } : { x: b.left, y: b.top, r: b.right, b: b.bottom }; }); return u; };
      const things = {}; v.querySelectorAll("svg g[data-spot]").forEach((g) => { things[g.getAttribute("data-spot")] = art(g); });
      const today = v.querySelector('[data-shop-line="today"]'), tx = today.querySelector(".tx"), cs = getComputedStyle(today);
      const cx = document.createElement("canvas").getContext("2d"), lum = (c) => { cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]; };
      const lines = B(v.querySelector("[data-shop-lines]")), header = B(v.querySelector(".sh-header"));
      // a dark rule right across the picture where the room meets the card (the old threshold lip): a flat dark fill, all but the picture's width, a few px tall, seen
      const seen = (e) => { let o = 1; for (let n = e; n && n !== v; n = n.parentNode) if (n.nodeType === 1) { const c = getComputedStyle(n); if (c.display === "none" || c.visibility === "hidden") return 0; o *= +c.opacity; } return o; };
      const rules = [...v.querySelectorAll("svg rect, svg path")].filter((e) => { const b = e.getBoundingClientRect(), f = getComputedStyle(e).fill; return b.width >= 0.9 * Math.min(innerWidth, v.getBoundingClientRect().width) && b.height > 0 && b.height <= 6 && b.top >= lines.y - 30 && b.top < lines.b && !/url/.test(f) && seen(e) > 0.3 && lum(f) < 90; }).map((e) => e.getAttribute("class"));
      return { vw: innerWidth, svg: B(v.querySelector("svg")), lines, header, apron: B(v.querySelector(".sh-apron")), rules,
        today: { h: +today.getBoundingClientRect().height.toFixed(1), content: +(tx.getBoundingClientRect().height + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)).toFixed(1) },
        hulls: [...v.querySelectorAll("[data-kayak]")].map((k) => ({ id: k.getAttribute("data-kayak"), hull: B(k.querySelector(".sh-k1, .sh-k2")) })), chest: B(v.querySelector('[data-prop="chest"] .sh-chest')),
        plates: [...v.querySelectorAll("[data-spot-label]")].map((l) => ({ id: l.getAttribute("data-spot-label"), box: B(l) })), things };
    });
    ok(m.svg.b >= m.lines.b - 1, tag + ": the picture runs on under the card (its foot " + Math.round(m.svg.b) + ", the card's " + Math.round(m.lines.b) + ")", [m.svg, m.lines]);
    ok(m.apron.y >= m.lines.y + 14, tag + ": the floor runs under the card's top edge (the threshold " + Math.round(m.apron.y - m.lines.y) + " px under it)", [m.apron.y, m.lines.y]);
    ok(!m.rules.length, tag + ": no dark rule runs across the picture between the room and the card", m.rules);
    ok(m.today.h - m.today.content <= 16, tag + ": the card keeps no blank room: Today's row is its words (" + m.today.content + " px of " + m.today.h + ")", m.today);
    if (ROOM_MIN[tag]) ok(m.lines.y - m.header.b >= ROOM_MIN[tag], tag + ": the room the eye sees, from the door's top to the card, is " + Math.round(m.lines.y - m.header.b) + " px (at least " + ROOM_MIN[tag] + ")", [m.header.b, m.lines.y]);
    const shape = m.hulls.map((k) => ({ id: k.id, r: +(k.hull.w / k.hull.h).toFixed(2), h: Math.round(k.hull.h) }));
    ok(shape.length === 2 && shape.every((k) => k.r >= 3.8 && k.r <= 6.5), tag + ": the kayaks keep their shape, never stretched by the screen (" + shape.map((k) => k.id + " " + k.r + ":1, " + k.h + " px deep").join("; ") + ")", shape);
    const ch = m.chest ? +(m.chest.w / m.chest.h).toFixed(2) : 0;
    ok(ch > 1.6 && ch <= 3.2, tag + ": the chest keeps a trunk's shape (its front " + ch + ":1)", m.chest);
    const area = (b) => (b.r - b.x) * (b.b - b.y);
    const loud = m.plates.filter((p) => { const t = m.things[p.id]; return !t || p.box.w * p.box.h > 0.45 * area(t) || (["kayaks", "calendar", "board"].indexOf(p.id) !== -1 && p.box.w > t.r - t.x + 0.5); });
    ok(m.plates.length === 6 && !loud.length, tag + ": each plate stays small by its thing, the back wall's no wider than what they name (" + m.plates.map((p) => { const t = m.things[p.id]; return p.id + " " + Math.round(p.box.w) + "/" + (t ? Math.round(t.r - t.x) : "-") + " w, " + (t ? Math.round(100 * p.box.w * p.box.h / area(t)) : "-") + "%"; }).join(", ") + ")", loud.map((p) => p.id));
    ok(!errors.length, tag + ": no page errors (round 5)", errors);
    await ctx.close();
  }

  // Rain falls past the door, never inside the garage, and as the scenes'
  // own fine grain ("rain is grain, not drops", scene.css): under the roof
  // the rain layer marks nothing; over the sky it shows.
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await sky(page, "rain");
    await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label],[data-view="shop"] [data-shop-going]{visibility:hidden!important}' });
    await page.waitForTimeout(150);
    const geo = await page.evaluate(() => { const v = document.querySelector('[data-view="shop"]'), B = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; };
      return { header: B(v.querySelector(".sh-header")), lines: B(v.querySelector("[data-shop-lines]")), dock: B(document.querySelector(".dock")),
        layers: [...v.querySelectorAll("[data-rain]")].map((e) => ({ tag: e.tagName.toLowerCase(), marks: e.querySelectorAll("path, line, rect, circle").length, bg: getComputedStyle(e).backgroundImage.slice(0, 40), op: +getComputedStyle(e).opacity })) }; });
    const on = decodePng(await page.screenshot());
    const hideRain = await page.addStyleTag({ content: '[data-view="shop"] [data-rain]{visibility:hidden!important}' });
    const off = decodePng(await page.screenshot());
    await hideRain.evaluate((n) => n.remove());
    const diff = (b) => { let n = 0, t = 0; for (let y = Math.max(0, Math.round(b.y)); y < Math.min(on.h, Math.round(b.b)); y++) for (let x = Math.max(0, Math.round(b.x)); x < Math.min(on.w, Math.round(b.r)); x++) { const i = (y * on.w + x) * on.bpp; t++; if (Math.abs(on.px[i] - off.px[i]) + Math.abs(on.px[i + 1] - off.px[i + 1]) + Math.abs(on.px[i + 2] - off.px[i + 2]) > 6) n++; } return { n, t }; };
    const inside = diff({ x: 0, y: geo.header.b + 1, r: on.w, b: geo.lines.y - 1 }), over = diff({ x: 0, y: geo.dock.b, r: on.w, b: geo.header.y - 1 });
    ok(inside.n === 0 && over.n >= 0.02 * over.t, "rain falls past the door, never inside the garage: under the roof the rain marks " + inside.n + " px, over the sky " + over.n + " of " + over.t, { inside, over });
    ok(geo.layers.length >= 1 && geo.layers.every((l) => l.marks === 0 && /repeating-linear-gradient/.test(l.bg) && l.op >= 0.5), "rain is the scenes' own fine grain, not drawn streaks", geo.layers);
    ok(!errors.length, "no page errors in the rain", errors);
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

  // welcome on the shop: after Join the note sits in the sky above the room
  for (const [vw, vh] of [[320, 568], [360, 640], [390, 844], [430, 932]]) {
    // a trip of two cards going puts the chip in the sky band; a 60 letter crew name is the longest the box takes
    const LONG = "Bonney Lake Cougars Fishing Crew And Friends Of The Dock";
    // pinned: the crew has a trip, so the corkboard repaints the picture (and a fresh chip) while the note is up;
    // signIn: in by the texted code ("You are signed in."), not a link
    for (const [crewName, going, pinned, signIn] of [["ZZTEST crew", false], ["", false], [LONG, false], ["ZZTEST crew", true], [LONG, true], ["ZZTEST crew", true, true], ["", true, true, true]]) {
      const { ctx, page, errors } = await open({ viewport: { width: vw, height: vh } });
      if (going) await tripGoing(ctx);
      const calls = await crewServer(ctx, () => pinned ? [{ id: "t1", date: "2026-11-28", status: "idea", title: "Chum on the Green", going: [] }] : []);
      await ctx.route(/functions\/v1\/castai-crew/, (r) => {
        const b = JSON.parse(r.request().postData() || "{}");
        if (b.action !== "join") return r.fallback();
        return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify(Object.assign({ ok: true, name: "Russell Grande", crew: crewName || "The crew", by: "Coach", nameOpen: !crewName }, b.peek ? {} : { token_hash: "h1" })) });
      });
      await ctx.route(/\/auth\/v1\/verify/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ access_token: "tok-123", refresh_token: "ref-123", expires_in: 3600, user: { id: "u-coach" } }) }));
      if (signIn) {
        await ctx.route(/\/auth\/v1\/otp/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" }));
        await page.goto(base + "#/crew", { waitUntil: "load" });
        await page.locator("[data-phone]").fill("(253) 555-0147");
        await page.click("[data-sendcode]");
        await page.locator("[data-code]").fill("123456");
        await page.click("[data-verify]");
      } else {
        await page.goto(base + "#/join/Ab3_dEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd", { waitUntil: "load" });
        await page.waitForSelector("[data-join-go]");
        await page.click("[data-join-go]");
      }
      await page.waitForSelector('[data-view="shop"]');
      await page.waitForSelector("[data-welcome]");
      // the crew's trip lands while the note is up: the picture is painted again, with a new chip
      if (pinned) await page.waitForSelector('[data-view="shop"] [data-pin-card]');
      await page.waitForTimeout(500);
      const w = await page.evaluate(() => {
        const R = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; };
        const t = document.querySelector("[data-welcome]"), tb = R(t);
        const hit = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
        const things = [...document.querySelectorAll('[data-view="shop"] svg a')].map((e) => ["spot " + ((e.querySelector("[data-spot]") || {}).getAttribute?.("data-spot")), R(e)])
          .concat([...document.querySelectorAll("[data-shop-going],.dock,[data-shop-lines],[data-shop-line],[data-spot-label]")].filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => [e.className || e.tagName, R(e)])).filter((x) => x[1].r - x[1].x > 0);
        const band = document.querySelector("[data-rain]"), chip = document.querySelector("[data-shop-going]");
        const chipBox = chip ? R(chip) : null, chipShown = !!chip && getComputedStyle(chip).visibility !== "hidden";
        const nb = t.querySelector("b"), cx = chipBox ? (chipBox.x + chipBox.r) / 2 : 0, cy = chipBox ? (chipBox.y + chipBox.b) / 2 : 0, atChip = chipBox ? document.elementFromPoint(cx, cy) : null;
        return { noClip: nb.scrollHeight <= nb.clientHeight + 1 && nb.scrollWidth <= nb.clientWidth + 1, chipOnLabel: !!chipBox && [...document.querySelectorAll("[data-spot-label]")].some((l) => hit(chipBox, R(l))), chipHit: !!(atChip && atChip.closest("[data-shop-going]")), chipInView: !!chipBox && chipBox.y >= 0 && chipBox.b <= innerHeight,
          text: t.textContent.replace(/\s+/g, " ").trim(), hash: location.hash, box: tb, bandB: band ? R(band).b : null, h: tb.b - tb.y, chip: !!chip, chipShown, chipBox,
          chipCovered: !!chip && chipShown && hit(tb, chipBox), covers: things.filter((x) => hit(tb, x[1])).map((x) => x[0]), sy: scrollY, sh: document.documentElement.scrollHeight, vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth,
          inView: tb.x >= 0 && tb.r <= innerWidth && tb.y >= 0 && tb.b <= innerHeight, face: !!t.querySelector(".av"), pin: !!document.querySelector('[data-view="shop"] [data-pin-card]') };
      });
      const tag = vw + "x" + vh + (signIn ? " signed in" : crewName === LONG ? " long name" : crewName ? " named" : " unnamed") + (going ? " going" : "") + (pinned ? " crew trip pinned" : "") + ": ";
      ok(w.hash === "#/", tag + (signIn ? "the code" : "Join") + " lands on the shop, not Hot Trips", w.hash);
      ok(w.text === (signIn ? "You are signed in." : "You are in, Russell." + (crewName ? " Welcome to " + crewName + "." : "")), tag + "the note says who is in" + (signIn ? "" : crewName ? " and the crew's name" : ", and no crew name is made up") , w.text);
      ok(!pinned || (calls.state > 0 && w.pin), tag + "the crew's trip is on the corkboard (the picture was painted again under the note)", { state: calls.state, pin: w.pin });
      ok(!/crew's week/.test(w.text), tag + "never the crew's week on the shop");
      ok(w.covers.length === 0 && w.inView, tag + "the note covers no plate, tap spot, trip chip, dock or line", w);
      ok(w.bandB && w.box.b <= w.bandB + 0.5 && w.box.y >= 0, tag + "the note sits inside the sky band (bottom " + Math.round(w.box.b) + " of " + Math.round(w.bandB) + "), one line (" + Math.round(w.h) + "px)", w);
      ok(!going || (w.chip && w.chipShown && w.chipHit && w.chipInView && !w.chipOnLabel && !w.chipCovered), tag + "a trip going: the chip stays visible, in view, and a tap at its centre lands on it (the note does not cover it)", w);
      ok(crewName === LONG || w.noClip, tag + "the crew's name is shown whole, not cut by an ellipsis", w);
      ok(w.sh <= w.vh && w.sw <= w.vw, tag + "the first screen still does not scroll", w);
      if (vw === 390 && !crewName && !pinned) {
        await page.click("[data-welcome]");
        ok(await page.locator("[data-welcome]").count() === 0, "a tap puts the note away");
      }
      if (pinned) {
        // the note goes: the chip is back where the picture put it, in the sky band
        await page.click("[data-welcome]");
        const back = await page.evaluate(() => {
          const c = document.querySelector("[data-shop-going]"), b = c && c.getBoundingClientRect(), band = document.querySelector("[data-rain]");
          return c ? { top0: c.hasAttribute("data-top0"), top: c.style.top, y: b.top, b: b.bottom, bandB: band ? band.getBoundingClientRect().bottom : null } : null;
        });
        ok(await page.locator("[data-welcome]").count() === 0 && back && !back.top0 && /%$/.test(back.top) && back.bandB && back.b <= back.bandB + 0.5, tag + "a tap puts the note away and the chip goes back to its place in the sky", back);
      }
      ok(!errors.length, tag + "no page errors", errors);
      await ctx.close();
    }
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
