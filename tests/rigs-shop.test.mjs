// The shop's three lines: Today, Learn, Get ready. Pure logic, fixtures only.
// Run: node tests/rigs-shop.test.mjs
// Fixtures are 2026-11-27 (the day after Thanksgiving), with NOAA's real
// tide predictions for Tacoma that night (the same as tests/rigs-read.test.mjs).
// The forecast only covers the four squid piers, so the week's best trip is
// squid (a razor clam dig tonight would otherwise win the call).
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const load = (files) => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  ctx.window = ctx;
  for (const f of files) vm.runInContext(readFileSync(resolve(ROOT, "rigs", f), "utf8"), ctx);
  return ctx;
};
const ctx = load(["sky.js", "scene.js", "content.js", "trips.js", "runs.js", "rules.js", "waters.js", "read.js", "guides.js", "library.js", "shop.js"]);
const RIG = ctx.RIG, T = RIG.trips, S = RIG.shop;

let pass = 0, fail = 0;
const ok = (c, m, extra) => {
  if (c) { pass++; console.log("ok  ", m); }
  else { fail++; console.log("FAIL", m, extra === undefined ? "" : String(typeof extra === "string" ? extra : JSON.stringify(extra)).slice(0, 500)); }
};
const pad = (n) => String(n).padStart(2, "0");

ok(S && typeof S.lines === "function", "RIG.shop.lines exists");
if (!S || !S.lines) { console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); }

const NIGHT = "2026-11-27";
const SQUID = ["redondo", "les-davis", "des-moines-pier", "point-defiance"];
function forecast(days) {
  const wx = {};
  for (const s of T.spots.filter((x) => SQUID.indexOf(x.id) !== -1)) {
    const hours = [], sun = {};
    for (const d of days) {
      sun[d] = { rise: 7.55, set: 16.35 };
      for (let h = 0; h < 24; h++) hours.push({ t: `${d}T${pad(h)}:00`, temp: 45, rain: 0, pop: 0, wind: 4, gust: 8, clouds: 80 });
    }
    wx[s.id] = { hours, sun };
  }
  return wx;
}
const noaa = (rows) => rows.map(([t, v, type]) => ({ t, v, type }));
const TIDES = { "9446484": noaa([["2026-11-27 00:00", "-3.77", "L"], ["2026-11-27 07:39", "13.025", "H"], ["2026-11-27 13:04", "8.086", "L"], ["2026-11-27 17:36", "11.307", "H"],
  ["2026-11-28 00:50", "-3.133", "L"], ["2026-11-28 08:32", "12.893", "H"], ["2026-11-28 14:09", "7.683", "L"], ["2026-11-28 18:37", "10.494", "H"]]) };
const wx = forecast([NIGHT, "2026-11-28", "2026-11-29"]);
const base = { today: NIGHT, nowHour: 12, wx, tides: TIDES, flow: {}, win: null, seen: [], saved: null };

// ---- today -------------------------------------------------------------------
{
  const win = { winFrom: 20, winTo: 0 };
  const p = T.plan({ today: NIGHT, wx, tides: TIDES, flow: {} });
  const c = T.theCall(p, { nowHour: 12 });
  const r = T.read({ planId: c.trip.planId, iso: c.day.iso, from: c.trip.from, to: c.trip.to, winFrom: 20, winTo: 0, wx, tides: TIDES, flow: {}, nowHour: 12 });
  const L = S.lines({ ...base, win });
  ok(L.today && /^Squid, /.test(L.today.head), "today head is the call's trip, said short", L.today);
  ok(L.today.head === c.trip.name.replace(" at ", ", "), "head comes from the same pick as the call card", [L.today.head, c.trip.name]);
  ok(L.today.line === r.headline && /^8 to 12: fair/.test(L.today.line), "today line is the read's own headline over the saved window", L.today.line);
  ok(L.today.href === "#/trips/" + encodeURIComponent(c.day.iso + "~" + c.trip.planId), "href is that trip's run card", L.today.href);
  const noWin = S.lines({ ...base });
  ok(/^Go, best/.test(noWin.today.line), "with no saved window the read is the trip's own hours", noWin.today.line);
}

// ---- while the forecast loads and offline -------------------------------------
{
  const L = S.lines({ ...base, wx: null, tides: null, flow: null });
  ok(JSON.stringify(L.today) === JSON.stringify({ head: "Today", line: "Checking the water", href: "#/trips", when: "This week", loading: true }), "wx null: Checking the water, marked as loading (the screen reads the flag, not the words)", L.today);
  const saved = { wx, tides: TIDES, flow: {}, at: Date.now() };
  const S2 = S.lines({ ...base, wx: null, tides: null, flow: null, saved, win: { winFrom: 20, winTo: 0 } });
  ok(/^Squid, /.test(S2.today.head) && /^8 to 12: fair/.test(S2.today.line), "wx null with a saved read: the saved read is shown", S2.today);
  const bad = S.lines({ ...base, wx: {}, tides: {}, flow: {} });
  ok(bad.today && typeof bad.today.line === "string" && bad.today.line.length > 0, "an empty forecast never throws, never blank", bad.today);
  ok(bad.today.line === "No forecast yet", "an empty forecast says so, never 'Nothing worth the drive'", bad.today);
  // A saved read from weeks ago no longer covers today: plan() has no days.
  const old = { wx: forecast(["2026-11-10", "2026-11-11", "2026-11-12"]), tides: {}, flow: {} };
  const stale = S.lines({ ...base, wx: null, tides: null, flow: null, saved: old }).today;
  ok(stale.line === "No forecast yet" && !/worth the drive/.test(stale.line), "a stale saved read says No forecast yet, not a false 'nothing worth the drive'", stale);
}

// ---- errors are not hidden as a load ---------------------------------------------
{
  const warns = [], keep = ctx.console.warn;
  ctx.console.warn = (...a) => { warns.push(a.join(" ")); };
  const boom = S.lines({ ...base, wx: null, tides: null, flow: null, saved: { wx: { redondo: { hours: [{}] } }, tides: {}, flow: {} } }).today;
  ok(boom.line !== "Checking the water" && boom.head === "Today" && boom.line, "a planner error never claims 'Checking the water'", boom);
  ok(warns.length > 0, "and it is logged with console.warn", warns);
  // Only the read is guarded: a read that throws falls back to the trip's own words, the pick stays.
  warns.length = 0;
  const realRead = T.read;
  T.read = () => { throw new Error("read broke"); };
  const rb = S.lines({ ...base }).today;
  T.read = realRead;
  ok(/^Squid, /.test(rb.head) && rb.line && rb.line !== "Checking the water" && /^#\/trips\/2026-/.test(rb.href), "a read that throws keeps the call's pick and a real line", rb);
  ok(warns.some((w) => /read broke/.test(w)), "the read failure is logged", warns);
  ctx.console.warn = keep;
}

// ---- today: the day, and the saved window per kind -----------------------------
{
  // 30 mph tonight, calm tomorrow: the call is tomorrow evening, and the line says so.
  const windy = forecast([NIGHT, "2026-11-28", "2026-11-29"]);
  for (const id of Object.keys(windy)) for (const h of windy[id].hours) if (h.t.startsWith(NIGHT)) { h.wind = 30; h.gust = 40; }
  const b = { ...base, wx: windy, nowHour: 12 };
  const p = T.plan({ today: NIGHT, wx: windy, tides: TIDES, flow: {} });
  const c = T.theCall(p, { nowHour: 12 });
  ok(c.day.iso !== NIGHT, "fixture sanity: the call is a later day", c.day.iso);
  const L = S.lines(b).today;
  const words = c.headline.split(". ")[0];
  ok(L.line.indexOf(words) === 0, "a later day's pick says its day first: " + words, L);
  ok(L.href === "#/trips/" + encodeURIComponent(c.day.iso + "~" + c.trip.planId), "and its href is that day's trip", L.href);
  const t2 = S.lines({ ...b, nowHour: 22 }).today;
  ok(t2.line.indexOf(c.day.iso === NIGHT ? "Tonight" : words) === 0, "late tonight too", t2);
  // A pick for today carries no day word.
  const td = S.lines({ ...base }).today;
  ok(!/^(Tonight|This |Tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)/.test(td.line), "today's own pick has no day word", td.line);
  // (fix round 2) the line says which words are the day (lead), so a short
  // screen can give them way before the time: the line is the lead and the
  // read, word for word; today's own pick has no lead
  ok(L.lead && L.lead.indexOf(words) === 0 && /[,:] $/.test(L.lead) && L.line.indexOf(L.lead) === 0 && /\d/.test(L.line.slice(L.lead.length)) && !td.lead, "a later day's pick names its day words (" + L.lead + ") and the line is those words and the read; today's has none", [L.lead, L.line, td.lead]);
  // The row's eyebrow: "Today" only over a pick for today; a pick for
  // another day is the week's best, so "This week" (ruling, 11/27).
  ok(td.when === "Today" && td.day === NIGHT, "a pick for today: its eyebrow is Today", td);
  ok(L.when === "This week" && L.day === c.day.iso, "a pick for another day (" + c.day.iso + "): its eyebrow is This week, never Today", L);
  ok(t2.when === (t2.day === NIGHT ? "Today" : "This week"), "late tonight the eyebrow still follows the pick's day", t2);
  // No pick at all is not today's pick either; only the loading line is marked as loading.
  const none = S.lines({ ...base, wx: {}, tides: {}, flow: {} }).today, wait = S.lines({ ...base, wx: null, tides: null, flow: null }).today;
  ok(none.when === "This week" && !none.loading && wait.when === "This week" && wait.loading === true && !td.loading && !L.loading, "no pick: This week; only Checking the water carries loading", [none, wait]);
}
{
  // The saved window is kept per kind: night for squid, day for a trout pond or the river.
  const store = {};
  ctx.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const M = T.myWin;
  // Squid night (dark kind), saved night window 20-0, saved day window 7-11 as well.
  M.set("dark", "20:00", "00:00"); M.set("day", "07:00", "11:00");
  const night = S.lines({ ...base, win: undefined }).today;
  ok(/^8 to 12: fair/.test(night.line), "a dark pick reads through the saved night window", night);
  // A day pick: trout at Bonney Lake on 12/05 with evenings windy.
  const D5 = "2026-12-05", spots = T.spots;
  const wx5 = {};
  for (const s of spots) {
    const hours = [], sun = { [D5]: { rise: 7.6, set: 16.3 } };
    for (let h = 0; h < 24; h++) hours.push({ t: `${D5}T${pad(h)}:00`, temp: 48, rain: 0, pop: 0, wind: h >= 15 ? 30 : 3, gust: h >= 15 ? 40 : 6, clouds: 40 });
    wx5[s.id] = { hours, sun };
  }
  const p5 = T.plan({ today: D5, wx: wx5, tides: {}, flow: {} });
  const c5 = T.theCall(p5, { nowHour: 6 });
  const kind5 = !c5.none && M.kindOf(c5.trip.planId);
  console.log("note: 12/05 call", c5.none ? "none" : c5.trip.planId + " " + kind5 + " " + c5.day.iso);
  if (!c5.none && kind5 === "day") {
    const day = S.lines({ ...base, today: D5, nowHour: 6, wx: wx5, tides: {}, win: undefined }).today;
    ok(!/dark by then|after dark/.test(day.line), "a day pick is not judged by the night window", day.line);
    const own = S.lines({ ...base, today: D5, nowHour: 6, wx: wx5, tides: {}, win: M.hours(M.get("day")) }).today;
    ok(day.line === own.line, "it reads through the saved day window", [day.line, own.line]);
  } else ok(false, "fixture: a day-kind pick on 12/05", c5.none ? "none" : c5.trip.planId);
  // An explicit win still overrides.
  const over = S.lines({ ...base, win: { winFrom: 20, winTo: 0 } }).today;
  ok(over.line === night.line, "an explicit win overrides the saved ones", over.line);
  M.clear("dark"); M.clear("day");
  delete ctx.localStorage;
}

// ---- learn of the day ----------------------------------------------------------
{
  const first = RIG.library.firstKnots.concat(["pendulum-cast"]);
  ok(first.join() === "arbor-knot,double-uni,palomar,dropper-loop,pendulum-cast", "the list is the four first knots then the pier swing", first);
  const list = S.learnFirst();
  ok(list.map((x) => x.id).join() === first.join(), "learnFirst is exactly that list, the one Learn these first draws", list.map((x) => x.id));
  const hrefs = list.map((x) => x.href);
  const dayN = (i) => { const d = new Date(Date.UTC(2026, 10, 27 + i)); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); };
  const picks = [0, 1, 2, 3, 4, 5].map((i) => S.lines({ ...base, today: dayN(i) }).learn);
  ok(picks.every((x) => x.head === "Learn" && x.line && hrefs.indexOf(x.href) !== -1), "every day has a pick from the list, never empty", picks);
  ok(new Set(picks.slice(0, 5).map((x) => x.href)).size === 5, "five days in a row show five different ones", picks.map((x) => x.href));
  ok(picks[5].href === picks[0].href, "then it starts over", picks.map((x) => x.href));
  const again = S.lines({ ...base, today: dayN(0) }).learn;
  ok(again.href === picks[0].href, "the same day gives the same pick", again);
  const seen = list.slice(0, 4).map((x) => x.id);
  const rest = [0, 1, 2].map((i) => S.lines({ ...base, today: dayN(i), seen }).learn.href);
  ok(rest.every((h) => h === list[4].href), "seen ids are skipped: one left, that one", rest);
  const all = S.lines({ ...base, seen: first }).learn;
  ok(all.line && hrefs.indexOf(all.href) !== -1, "all seen: starts over, never empty", all);
  const none = S.lines({ ...base, seen: undefined }).learn;
  ok(none.line && none.href, "no seen list is fine", none);
}

// ---- get ready -------------------------------------------------------------------
{
  const L = S.lines({ ...base });
  const tokul = T.runs["steelhead-tokul"].gear.filter((g) => g.s === "need" || g.s === "check").length;
  ok(tokul > 0, "fixture sanity: the next season's run card has gear to get or check", tokul);
  ok(L.ready && L.ready.head === "Get ready", "ready has its head", L.ready);
  ok(L.ready.line === `Steelhead, Dec 1: ${tokul} things`, "the real data on 11/27: steelhead opens Dec 1, count = need + check", L.ready.line);
  ok(L.ready.href === "#/trips/~steelhead-tokul/gear", "href is the plan's own gear card, which needs no forecast day", L.ready.href);
  ok(/^#\/trips\/~[a-z0-9-]+\/gear$/.test(L.ready.href) && T.runs[L.ready.href.split("/")[2].slice(1)] && T.plans.some((p) => p.id === L.ready.href.split("/")[2].slice(1)), "and that plan has a run card to open", L.ready.href);

  // Nothing to get: the same season with every item owned. Stub the run card, restore after.
  const run = T.runs["steelhead-tokul"], keep = run.gear;
  run.gear = keep.map((g) => ({ ...g, s: "have" }));
  const none = S.lines({ ...base }).ready;
  ok(none.line === "Next up: steelhead, Dec 1. You have the gear.", "no need or check items: Next up, you have the gear", none.line);
  run.gear = keep.slice(0, 1).map((g) => ({ ...g, s: "need" }));
  ok(S.lines({ ...base }).ready.line === "Steelhead, Dec 1: 1 thing", "one thing is singular", S.lines({ ...base }).ready.line);
  run.gear = keep;

  // The Puyallup shuts Sun to Tue; its Wednesday reopening is not a season start.
  for (const d of ["2026-08-19", "2026-09-02", "2026-09-16", "2026-09-23"]) {
    const r = S.lines({ ...base, today: d }).ready;
    ok(!r || !/^(King, (Aug 26|Sep 2|Sep 9)|Coho, (Sep 23|Sep 30))\b/.test(r.line), "no weekly Puyallup reopening as a start on " + d, r);
  }
  const sep2 = S.lines({ ...base, today: "2026-09-02" }).ready;
  ok(!sep2 || !/^King, Sep 9/.test(sep2.line), "2026-09-02 is not 'King, Sep 9'", sep2);

  // No season starts within 30 days: ready is null. 2027-01-15 has the squid, steelhead and the rest all running.
  const mid = S.lines({ ...base, today: "2027-01-15" });
  ok(mid.ready === null, "no season starts within 30 days: ready is null", mid.ready);
  ok(mid.today !== undefined && mid.learn && mid.learn.line, "the other two lines still stand", mid);
}

// ---- the lines, one at a time ------------------------------------------------
{
  for (const k of ["today", "learn", "ready"]) ok(JSON.stringify(S.line(k, { ...base })) === JSON.stringify(S.lines({ ...base })[k]), "line('" + k + "') is the same as lines()." + k);
  ok(S.line("nope", base) === null, "an unknown line is null");
  // the sheet's Next season and Gear rows read the pieces of the Get ready line
  const r = S.lines({ ...base }).ready;
  ok(r && r.fish === "Steelhead" && r.when === "Dec 1" && r.n > 0 && r.line === `Steelhead, Dec 1: ${r.n} things`, "the Get ready line carries its fish, day and count for the sheet's rows", r);
}

// ---- review round 1 (behaviour): the crew's next trip is worked out once ----
{
  // The crew screen's picture and the Trips tab's crew group both need "the
  // soonest trip not done, today or later". One function answers both, so
  // they can never name different trips. (Task 3R: the shop's corkboard is
  // part of the painting now and pins nothing.)
  const html = readFileSync(resolve(ROOT, "rigs", "index.html"), "utf8");
  const body = (name) => { const i = html.indexOf("function " + name + "("); if (i < 0) return ""; const j = html.indexOf("\n  function ", i + 10); return html.slice(i, j < 0 ? i + 4000 : j); };
  const rule = (html.match(/\(a\.from == null \? 99 : a\.from\)/g) || []).length;
  const split = (html.match(/function crewTripsSplit\(/g) || []).length;
  ok(rule === 1 && split === 1, "the next-trip rule (date, then the start hour) is written once in index.html (" + rule + " copies)", { rule, split });
  const reads = (name) => /crewTripsSplit\(|nextCrewTrip\(/.test(body(name)) && !/\.sort\(/.test(body(name));
  ok(reads("crewTripsHtml") && /crewTripsSplit\(/.test(body("nextCrewTrip")) && !/\.sort\(/.test(body("nextCrewTrip")),
    "the crew screen's picture (nextCrewTrip) and the Trips tab's crew group (crewTripsHtml) both read it from crewTripsSplit", { nextCrewTrip: body("nextCrewTrip").slice(0, 300) });
  ok(!/function shopPin\(|shopPinSync|pin: pin/.test(html), "the shop passes no pin to the picture: nothing drawn shows it", (/function shopPin\(|shopPinSync|pin: pin/.exec(html) || [""])[0]);
}

// ---- the new home: four cards, new art, a sliding sheet --------------------
{
  const rd = (f) => readFileSync(resolve(ROOT, "rigs", f), "utf8");
  const html = rd("index.html"), css = rd("scene.css"), sw = rd("sw.js");
  ok(typeof S.readParts === "undefined" && typeof S.paint === "undefined" && typeof S.fit === "undefined" && typeof S.kit === "undefined", "the old painter, plates and read pieces are gone from RIG.shop", Object.keys(S));
  // the four cards, each with its way in
  const want = [["gear", "#/gear"], ["seasons", "#/learn/guides/year"], ["catches", "#/catches"], ["crew", "#/crew"]];
  const m = /var SHOP_CARDS = (\[\[[^;]*\]\]);/.exec(html);
  const cards = m ? JSON.parse(m[1]) : [];
  ok(cards.length === 4 && want.every(([id, h], i) => cards[i][0] === id && cards[i][2] === h), "four cards with their hrefs: Gear, Seasons, Catches, Crew", cards);
  // dead code stays deleted
  ok(!/data-spot-label|shop-tag|shop-art|shop-glow|shop-halo|shop-lines\b|\.sl-one|shopBox|welcomeRoom|RIG\.shop\.(paint|place|fit)/.test(html.replace(/data-shop-lines/g, "") + css), "no plates, tags, fit or lines-card code is left in index.html or scene.css");
  // one picture per sky, in the CSS, and every file is there
  const skyFile = { night: "shop-night", firstLight: "shop-night", dusk: "shop-night", dawn: "shop-golden", golden: "shop-golden", bright: "shop-bright", overcast: "shop-rain", rain: "shop-rain" };
  const flat = css.replace(/\n\s*/g, " ");
  const bad = Object.keys(skyFile).filter((k) => !new RegExp('\\[data-sky="' + k + '"\\] \\.shop-pic[^{]*\\{[^}]*img/' + skyFile[k] + "\\.webp").test(flat) || !existsSync(resolve(ROOT, "rigs/img", skyFile[k] + ".webp")));
  ok(!bad.length, "all eight skies show their garage picture (scene.css), the files exist", bad);
  ok(/\.shop-pic\{[^}]*background-size:cover/.test(css) && /\.shop\{[^}]*position:fixed;inset:0/.test(css), "the picture is scaled to cover the whole screen");
  // the art: four new pictures, each its own, in their own file and in the shell
  const H = load(["sky.js", "homeart.js"]).RIG.homeart, names = ["gear", "seasons", "catches", "crew"];
  const out = names.map((n) => (H && typeof H[n] === "function" ? H[n]("t" + n) : ""));
  ok(out.every((x, i) => /^<svg /.test(x) && x.indexOf('data-art="' + names[i] + '"') !== -1 && x.length > 3000) && new Set(out).size === 4, "RIG.homeart draws four different pictures", out.map((x) => x.length));
  ok(out.every((x) => !/<text\b|<image\b|href=/.test(x)), "the art is drawn shapes only (no words, no stored picture)");
  const srcs = ["scene.js", "spots-scene.js", "fish.js", "lakefish.js"].map(rd);
  ok(names.every((n, i) => !srcs.some((t) => t.indexOf(out[i].slice(60, 400)) !== -1)), "none of the four is a picture the app already draws elsewhere");
  ok(/rigs\/homeart\.js/.test(sw) && /CACHE = "rigs-v\d+"/.test(sw) && /src="\/rigs\/homeart\.js"/.test(html), "homeart.js is in the page and the shell, with a cache version");
  // the browser files stay ES5 and say no em dash
  ok(["shop.js", "homeart.js"].map(rd).every((t) => !/=>|\blet |\bconst |\?\.|\(\?<[=!]|—/.test(t)), "shop.js and homeart.js stay ES5 (no arrow, let, const, optional chaining or lookbehind) and have no em dash");
  ok(!/—/.test(html.slice(html.indexOf("the shop: the first screen"), html.indexOf("Gear and Catches: the shop"))) && !/—/.test(css.slice(css.indexOf("the shop: the first screen"), css.indexOf("the dock's way home"))), "no em dash in the shop's code");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
