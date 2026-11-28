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
// crew's next trip; the dock's home button goes home. Nothing here reaches a
// real server (the weather is faked, the crew is stubbed).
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
const watchdog = setTimeout(() => { console.log("FAIL watchdog\n\n" + pass + " passed, " + (fail + 1) + " failed"); process.exit(1); }, 300000);
watchdog.unref?.();

// 2026-11-27, the day after Thanksgiving, noon: Task 2's fixture day
// (steelhead opens Dec 1, so Get ready has a line).
const NOW = new Date("2026-11-27T12:00:00-08:00");
const DAYS = ["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"];
// 2027-01-15: every season already running, so nothing starts within 30 days.
const JAN = new Date("2027-01-15T12:00:00-08:00");
const JAN_DAYS = ["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18", "2027-01-19", "2027-01-20", "2027-01-21"];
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
    ok(r.every((x) => /Today|Learn|Get ready/.test(x.text)), "each row says which line it is", r.map((x) => x.text));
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
    const page = await ctx.newPage(); await page.clock.setFixedTime(NOW);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    const at0 = await page.evaluate(() => ({ labels: document.querySelectorAll("[data-spot-label]").length,
      today: (document.querySelector('[data-shop-line="today"]') || {}).textContent || "" }));
    ok(at0.labels === 6 && /Checking the water/.test(at0.today), "no forecast yet: the shop and its six labels draw at once, Today says it is checking", at0);
    release();
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 15000 }).catch(() => {});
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
      today: !!document.querySelector('[data-shop-line="today"]') }));
    ok(s.view && s.labels.length === 6 && s.labels.every(([id, t, h]) => WANT[id] && WANT[id][0] === t && WANT[id][1] === h) && s.today, "shop.js missing: the first screen still stands with its six ways in and Today", s);
    ok(!errors.length, "no page errors without shop.js", errors);
    await ctx.close();
  }

  // ---- tap spots and labels at 360, 390x664 and 1280 ------------------------
  for (const vp of [{ width: 360, height: 780 }, { width: 390, height: 664 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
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
    ok(b.labels.every((l) => { const s = b.spots.find((x) => x.id === l.id); const cx = l.box.x + l.box.w / 2, cy = l.box.y + l.box.h / 2; return s && cx >= s.box.x - 12 && cx <= s.box.r + 12 && cy >= s.box.y - 12 && cy <= s.box.b + 12; }), tag + ": each label sits on its own thing");
    ok(b.lines.b <= b.vh, tag + ": the three lines are inside the first screen", [b.lines, b.vh]);
    ok(b.sw <= b.vw, tag + ": nothing runs off the side", b.sw);
    // the dock still holds the four tabs and the sky button, none cut
    const dock = await page.evaluate(() => [...document.querySelectorAll(".dock [data-tab], .dock [data-skymode], .dock [data-home]")].map((e) => ({ t: e.textContent.trim(), cut: e.scrollWidth > e.clientWidth + 1, w: e.getBoundingClientRect().width })));
    ok(dock.length === 6 && dock.every((d) => !d.cut && d.w >= 40), tag + ": the dock fits: home, four tabs, the sky, none cut", dock);
    ok(!errors.length, tag + ": no page errors", errors);
    await ctx.close();
  }

  // ---- contrast under all eight skies, and night is lit --------------------
  {
    const { ctx, page, errors } = await open();
    await page.goto(base, { waitUntil: "load" });
    await page.waitForSelector('[data-view="shop"] [data-spot-label]');
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-head]'); return t && t.textContent !== "Today"; }, null, { timeout: 8000 }).catch(() => {});
    for (const id of SKIES) {
      await sky(page, id);
      const u = await unreadable(page, '[data-view="shop"]');
      ok(u.n >= 6 + 3 && !u.bad.length, id + ": every label and line on the shop can be read (" + u.n + " pieces of text)", u.bad);
    }
    // night: the lights are on and their light falls on the wall
    const lit = async (id) => {
      await sky(page, id);
      const m = await page.evaluate(() => {
        const g = document.querySelector('[data-view="shop"] [data-shop-light]'), w = document.querySelector('[data-view="shop"] [data-shop-wall]');
        const b = w && w.getBoundingClientRect();
        return { light: !!g, op: g ? +getComputedStyle(g).opacity : 0, lamps: +getComputedStyle(document.documentElement).getPropertyValue("--lamps") || 0,
          box: b ? { x: Math.max(0, b.left), y: Math.max(0, b.top), w: Math.min(innerWidth, b.right) - Math.max(0, b.left), h: Math.min(innerHeight, b.bottom) - Math.max(0, b.top) } : null };
      });
      if (!m.box || m.box.w < 20 || m.box.h < 20) return Object.assign(m, { peak: null });
      // the words off, so only the painting is measured
      const st = await page.addStyleTag({ content: '[data-view="shop"] [data-spot-label]{visibility:hidden!important}' });
      const img = decodePng(await page.screenshot({ clip: { x: m.box.x, y: m.box.y, width: m.box.w, height: m.box.h } }));
      await st.evaluate((n) => n.remove());
      const L = [];
      let peak = null, best = -1;
      for (let i = 0; i < img.w * img.h; i++) {
        const p = i * img.bpp, c = [img.px[p], img.px[p + 1], img.px[p + 2]], lv = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        L.push(lv);
        if (c[0] - c[2] >= 30 && lv > best) { best = lv; peak = c; }
      }
      L.sort((a, b) => a - b);
      const med = L[Math.floor(L.length / 2)];
      return Object.assign(m, { peak, med: Math.round(med), ratio: peak ? +contrast(peak, [med, med, med]).toFixed(2) : 0 });
    };
    const night = await lit("night");
    ok(night.light && night.lamps > 0.5 && night.op > 0.5, "night: the shop's light group is there and on (the pier's lit threshold, --lamps over .5)", night);
    ok(night.peak && night.peak[0] >= 170 && night.ratio >= 3, "night: the brightest warm light on the wall stands well clear of the wall around it (peak " + (night.peak || []).join(",") + ", wall median " + night.med + ", " + night.ratio + " to 1)", night);
    const day = await lit("overcast");
    ok(day.light && day.op < 0.3, "overcast day: the shop lights are off, the day comes in the door", day);
    ok(!errors.length, "no page errors across the skies", errors);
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
    ok(g.kitRods >= 5 && g.rods === Math.min(g.kitRods, g.rack) && g.rack >= g.kitRods, "the rack holds his rods, one drawn for each owned rod", g);
    ok(g.lures === 0, "no lures on the pegboard yet: none drawn that no data confirms", g.lures);
    ok(!/Shimano|Scimitar|Abu|Garcia|Black Max|Valor|Ascend|Ryobi|Yeti|YETI|GRANDE|TORTILLA/i.test(g.text) && g.jersey === 0, "no brand or model names and no jerseys in the drawing", g.text);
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
} catch (e) {
  fail++;
  console.log("FAIL threw:", e.message.split("\n")[0]);
} finally {
  clearTimeout(watchdog);
  if (browser) await browser.close();
  server.close();
}
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
