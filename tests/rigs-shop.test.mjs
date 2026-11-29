// The shop's three lines: Today, Learn, Get ready. Pure logic, fixtures only.
// Run: node tests/rigs-shop.test.mjs
// Fixtures are 2026-11-27 (the day after Thanksgiving), with NOAA's real
// tide predictions for Tacoma that night (the same as tests/rigs-read.test.mjs).
// The forecast only covers the four squid piers, so the week's best trip is
// squid (a razor clam dig tonight would otherwise win the call).
import { readFileSync } from "node:fs";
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
// sky.js and scene.js first, as in index.html: the painter draws with the
// scene painter's own tools (RIG.water.tools), never a copy of them.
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

// ---- the painter's data: the six spots, what he owns, one line at a time ----
{
  const want = [["kayaks", "Trips", "#/trips"], ["rods", "Learn", "#/learn"], ["board", "Crew", "#/crew"], ["pegboard", "Gear", "#/gear"], ["chest", "Catches", "#/catches"], ["calendar", "Seasons", "#/learn/guides/year"]];
  ok(Array.isArray(S.spots) && S.spots.length === 6 && want.every(([id, l, h], i) => S.spots[i].id === id && S.spots[i].label === l && S.spots[i].href === h), "RIG.shop.spots: the six, each with its label and place", S.spots);
  const K = S.kit;
  ok(K && K.kayaks === 2, "two kayaks owned", K && K.kayaks);
  const ids = (K.rods || []).map((r) => r.id);
  ok(ids.length === 9 && new Set(ids).size === ids.length, "nine rods, each once (the same rod named two ways counted once)", ids);
  ok((K.rods || []).every((r) => r.ft > 0 && ["spin", "cast", "fly", "surf"].indexOf(r.kind) !== -1), "every rod has a kind and a length", K.rods);
  ok(K.rods.length <= S.rack, "the rack holds them all", [K.rods.length, S.rack]);
  // the source comment on every rod line in shop.js
  const src = readFileSync(resolve(ROOT, "rigs", "shop.js"), "utf8").split("\n").filter((l) => /\{ id: "[a-z0-9-]+", kind: /.test(l));
  ok(src.length === 9 && src.every((l) => /\/\/ .*(FISHING-INVENTORY\.md|runs\.js)/.test(l)), "each rod entry names its source", src.length);
  for (const k of ["today", "learn", "ready"]) ok(JSON.stringify(S.line(k, { ...base })) === JSON.stringify(S.lines({ ...base })[k]), "line('" + k + "') is the same as lines()." + k);
  ok(S.line("nope", base) === null, "an unknown line is null");

  // painted into a stand-in element (no layout: the default shape)
  const el = { clientWidth: 0, clientHeight: 0, innerHTML: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  S.paint(el, { owned: { kayaks: 2, rods: 9 }, night: false, glow: null, today: "2026-11-27", pin: null });
  const h = el.innerHTML, count = (re) => (h.match(re) || []).length;
  ok(count(/<svg /g) === 1 && count(/data-spot="/g) === 6 && count(/data-spot-label="/g) === 6, "one SVG, six spots, six labels", [count(/<svg /g), count(/data-spot="/g), count(/data-spot-label="/g)]);
  ok(count(/data-rod="/g) === 9 && count(/data-kayak="/g) === 2 && count(/data-hook/g) === 12, "nine rods, two kayaks and the pegboard's twelve hooks", [count(/data-rod="/g), count(/data-kayak="/g), count(/data-hook/g)]);
  // The pegboard is the board and its twelve hooks and nothing hung on them
  // (lures arrive with Task 5): every shape in it is the board's or a hook's
  // own, whatever else is drawn there (a lure, a tag, a word) fails this.
  const PEG = ["sh-hit", "sh-cast", "sh-touch", "sh-pegf", "sh-propl", "sh-peg", "sh-pegsh", "sh-propf", "sh-pegholes", "sh-pegdot", "sh-hookb", "sh-hook", "sh-iron"];
  const pegSpot = (/<g data-spot="pegboard"[\s\S]*?<\/g><\/a>/.exec(h) || [""])[0];
  const pegCls = [...new Set([...pegSpot.matchAll(/class="([^"]+)"/g)].map((m) => m[1]))], pegExtra = pegCls.filter((c) => PEG.indexOf(c) === -1);
  const pegData = [...new Set([...pegSpot.matchAll(/\s(data-[a-z-]+)=/g)].map((m) => m[1]))].filter((d) => ["data-spot", "data-on-wall", "data-prop", "data-hook"].indexOf(d) === -1);
  ok(pegSpot.length > 500 && !pegExtra.length && !pegData.length && !/<(text|image|use)\b/.test(pegSpot), "the pegboard draws only its board and twelve bare hooks: nothing hangs on them that no data confirms", { pegExtra, pegData });
  ok(/data-month="2026-11"/.test(h) && />NOV</.test(h), "the calendar is November 2026");
  ok(/data-pin="empty"/.test(h) && !/data-pin-card/.test(h), "no crew trip: an empty pin");
  const words = (h.match(/<text[^>]*>([^<]*)<\/text>/g) || []).map((x) => x.replace(/<[^>]+>/g, ""));
  ok(words.length === 1 && words[0] === "NOV", "the only words drawn are the month", words);
  ok(!/Shimano|Scimitar|Abu|Garcia|Black Max|Valor|Ascend|Ryobi|Yeti|jersey/i.test(h), "no brand, model or jersey in the drawing");
  // and the painter never prints what a kit entry says about its make: give
  // a rod a brand, a model and a name, and none of it reaches the drawing
  {
    const r0 = S.kit.rods[0], extra = { brand: "Zorbo", model: "Quantum Nine", name: "Zorbo Quantum Nine", title: "Zorbo Quantum Nine", label: "Zorbo Quantum Nine", make: "Zorbo" }, e4 = { clientWidth: 0, clientHeight: 0, innerHTML: "", setAttribute() {} };
    try {
      Object.assign(r0, extra);
      S.paint(e4, { owned: { kayaks: 2, rods: 9 }, glow: null, today: "2026-11-27", pin: null });
    } finally { Object.keys(extra).forEach((k) => { delete r0[k]; }); }
    ok(e4.innerHTML.length > 5000 && !/Zorbo|Quantum/i.test(e4.innerHTML), "a rod's make, model or name in the kit never reaches the drawing (no brand or model on the drawn gear)", (/.{30}(Zorbo|Quantum).{30}/i.exec(e4.innerHTML) || [""])[0]);
  }
  S.paint(el, { owned: { kayaks: 1, rods: 3 }, today: "2027-01-15", pin: { id: "t1", dow: "Sat", day: 28 } });
  const h2 = el.innerHTML;
  ok((h2.match(/data-rod="/g) || []).length === 3 && (h2.match(/data-kayak="/g) || []).length === 1, "fewer owned, fewer drawn", h2.length);
  ok(/data-pin-card="t1"/.test(h2) && />SAT</.test(h2) && />28</.test(h2) && /data-month="2027-01"/.test(h2) && />JAN</.test(h2), "a pinned trip shows its day; January is January");
  S.paint(el, { glow: "rods", today: "2026-11-27" });
  ok(/<a [^>]*data-glow[^>]*><g data-spot="rods"/.test(el.innerHTML), "glow marks its spot (room for the Get ready glow)");
}

// ---- review round 1: the painter's own hand, and only what is on record ----
{
  const src = readFileSync(resolve(ROOT, "rigs", "shop.js"), "utf8");
  const W = RIG.water && RIG.water.tools;
  ok(W && ["rnd", "poly", "smooth", "conifer", "clamp"].every((k) => typeof W[k] === "function"), "scene.js shares its tools (RIG.water.tools: rnd, poly, smooth, conifer, clamp)", W && Object.keys(W));
  const copies = ["rnd", "n1", "poly", "smooth", "clamp", "fir", "conifer"].filter((f) => new RegExp("function " + f + "\\s*\\(").test(src));
  ok(!copies.length, "shop.js keeps no copy of the scene painter's tools", copies);

  const el = { clientWidth: 0, clientHeight: 0, innerHTML: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  S.paint(el, { owned: { kayaks: 2, rods: 9 }, glow: null, today: "2026-11-27", pin: { id: "t1", dow: "Sat", day: 28 } });
  const h = el.innerHTML;
  // each rod's own group: a reel is drawn only where the kit says one is on record
  const rodSvg = {};
  (h.match(/<g data-rod="[^"]+">[\s\S]*?<\/g>/g) || []).forEach((g) => { rodSvg[/data-rod="([^"]+)"/.exec(g)[1]] = g; });
  const noReel = S.kit.rods.filter((r) => !r.reel), withReel = S.kit.rods.filter((r) => r.reel);
  ok(noReel.length >= 1 && noReel.every((r) => rodSvg[r.id] && !/sh-reel/.test(rodSvg[r.id])), "a rod with no reel on record is drawn with no reel", noReel.map((r) => r.id + ":" + /sh-reel/.test(rodSvg[r.id] || "")));
  ok(withReel.every((r) => /class="sh-reel"/.test(rodSvg[r.id] || "")), "a rod with its reel on record is drawn with it", withReel.map((r) => r.id));

  // the kit is the one authority on reels, and each entry's own source note
  // is what it answers to: a rod says it has a reel only where its note names
  // one (up to the note's "no reel" / "reel not on record"), and every phrase
  // the note quotes from runs.js or content.js is really in that file
  const kitLines = src.split("\n").filter((l) => /\{ id: "[a-z0-9-]+", kind: /.test(l));
  const facts = (readFileSync(resolve(ROOT, "rigs", "runs.js"), "utf8") + " " + readFileSync(resolve(ROOT, "rigs", "content.js"), "utf8")).replace(/\s+/g, " ").toLowerCase();
  const wrong = [], unquoted = [];
  S.kit.rods.forEach((r) => {
    const line = kitLines.filter((l) => l.indexOf('id: "' + r.id + '"') !== -1)[0] || "", note = line.split("//").slice(1).join("//"), neg = /\bno reel\b|reel not on record/i.exec(note);
    const says = /reel|spooled/i.test(neg ? note.slice(0, neg.index) : note);
    if (!note || says !== !!r.reel) wrong.push(r.id + ":" + r.reel + " vs note " + says);
    note.split(";").filter((seg) => /runs\.js|content\.js/.test(seg)).forEach((seg) => (seg.match(/"[^"]+"/g) || []).forEach((q) => { if (facts.indexOf(q.slice(1, -1).replace(/\s+/g, " ").toLowerCase()) === -1) unquoted.push(r.id + " " + q); }));
  });
  ok(!wrong.length, "each rod's reel flag matches what its own source note says (a reel only where one is named)", wrong);
  ok(!unquoted.length, "every phrase a rod's note quotes from runs.js or content.js is in that file", unquoted);

  // every prop has value: a main tone, a lit edge toward the light, a shaded
  // fold, a tight contact shadow and a wide soft one
  const spot = (id) => { const m = new RegExp('<g data-spot="' + id + '"[\\s\\S]*?</g></a>').exec(h); return m ? m[0] : ""; };
  const props = ["kayaks", "rods", "calendar", "board", "pegboard", "chest"].map((id) => ({ id, lit: /class="sh-propl"/.test(spot(id)), fold: /class="sh-propf"/.test(spot(id)), touch: /class="sh-touch"/.test(spot(id)), cast: /class="sh-cast"/.test(spot(id)) }));
  ok(props.every((p) => p.lit && p.fold && p.touch && p.cast), "the kayaks, rods, calendar, corkboard, pegboard and chest each have a lit edge, a shaded fold, a contact shadow and a soft one", props);

  // never mirrored: seen from the door line a step left of its middle (round
  // 4's art direction), the right wall angling toward you, and the two lamps
  // not a pair
  const eye = /data-eye="([\d.-]+),([\d.-]+)"/.exec(h);
  ok(eye && 195 - +eye[1] >= 20, "the room is never seen mirrored: the eye stands left of the middle (" + (eye && eye[1]) + ")", eye && eye[0]);
  ok(/class="sh-sidew"/.test(h) && /data-wall="right"/.test(h) && /<g data-spot="pegboard"[^>]*data-on-wall="right"/.test(h), "the right wall angles toward you and holds the pegboard", /data-on-wall="[a-z]+"/.exec(h));
  const lamps = [...h.matchAll(/data-lamp="([\d.-]+),([\d.-]+)"/g)].map((m) => [+m[1], +m[2]]);
  ok(lamps.length === 2 && (Math.abs((lamps[0][0] + lamps[1][0]) / 2 - 195) >= 10 || Math.abs(lamps[0][1] - lamps[1][1]) >= 6), "the two lamps are not a mirrored pair", lamps);
  // no brand, no logo, no number on the drawn gear, the mat included
  ok(!/<text[^>]*>[^<]*\d[^<]*<\/text>/.test(h.replace(/<g data-pin-card[\s\S]*?<\/g>/, "")) && !/data-logo|sh-logo/.test(h), "no numbers, logos or words on the gear or the mat (only the calendar's month and the pinned day)");
  // the lights follow the sky in the CSS: nothing in the drawing is fixed on or off
  const lit = (night) => { const e = { clientWidth: 0, clientHeight: 0, innerHTML: "", setAttribute() {} }; S.paint(e, { owned: { kayaks: 2 }, night, glow: null, today: "2026-11-27", pin: null }); return e.innerHTML; };
  ok(lit(true) === lit(false) && !/\sdata-on(?=[\s=>])|data-night/.test(lit(true)), "the drawing carries no fixed day or night: the sky's own flag lights it (scene.css), so a sky change needs no repaint");

  // the CSS that paints it: no rule for a class the painter never draws, and
  // no switch the painter never sets (a dead [data-on])
  const css = readFileSync(resolve(ROOT, "rigs", "scene.css"), "utf8"), shopCss = css.slice(css.indexOf("the shop: the first screen"));
  const drawn = new Set([...src.matchAll(/sh-[a-z0-9]+/g)].map((m) => m[0]));
  const dead = [...new Set([...shopCss.matchAll(/\.(sh-[a-z0-9]+)/g)].map((m) => m[1]))].filter((c) => !drawn.has(c));
  ok(!dead.length && !/\[data-on\]/.test(shopCss), "every shop rule in scene.css paints something shop.js draws (no dead rules, no [data-on])", dead);
}

// ---- review round 5: the kit answers to the records, not to its own notes ----
{
  // Each rod is found in the records by what they call it, written here on
  // their own (never read from the kit or its comments): the run cards and
  // the guides (runs.js, content.js) and, on this Mac, the garage inventory
  // (~/Workspace/ops/FISHING-INVENTORY.md, the system of record for what he
  // owns). Every sentence about a rod is read: where one names a reel, the
  // kit must draw it; where one gives a length, the kit's length must be it.
  const WHO = { "fly-4": /\bfly rod\b|\b4 weight\b|\byour combo\b/i, baitcaster: /\bbaitcaster\b/i, "surf-1": /\bsurf rods?\b/i, "surf-2": /\bsurf rods?\b/i,
    micro: /\bmicro rod\b/i, "river-1": /\briver (?:rod|reel)s?\b/i, "river-2": /\briver (?:rod|reel)s?\b/i, "spin-7": /\bvalor\b|\b7 ft medium heavy\b/i, "salmon-86": /\bscimitar\b/i };
  const REEL = /\breels?\b|\bspooled\b|\barbor\b/i;
  // (a rod the records have no name for matches nothing: it is caught as unsourced below)
  const who = (id) => WHO[id] || /(?!)/;
  const lengths = (t) => [...t.matchAll(/(\d+(?:\.\d+)?)\s*(?:ft|foot|feet)\b(?:\s*(\d+)\s*in\b)?|(\d+)'(\d+)"/gi)].map((m) => m[3] ? +m[3] + m[4] / 12 : +m[1] + (m[2] ? m[2] / 12 : 0));
  const repo = (readFileSync(resolve(ROOT, "rigs", "runs.js"), "utf8") + "\n" + readFileSync(resolve(ROOT, "rigs", "content.js"), "utf8")).replace(/<[^>]+>/g, " ");
  const said = repo.split(/(?<=[.!?])\s+|\n/).map((x) => x.trim()).filter(Boolean);
  const INV = resolve(process.env.HOME || "/nonexistent", "Workspace", "ops", "FISHING-INVENTORY.md");
  let inv = null;
  try { inv = readFileSync(INV, "utf8"); } catch (e) { inv = null; }
  // the inventory's Rods table: one row per item, "x2" for two; a length marked "~" or "I think" is not a record
  const invRows = inv ? ((/## Rods\n([\s\S]*?)\n## /.exec(inv) || [])[1] || "").split("\n").filter((l) => /^\|/.test(l) && !/^\|\s*(Item|---)/.test(l)) : [];
  const wrong = [];
  S.kit.rods.forEach((r) => {
    const mine = said.filter((x) => who(r.id).test(x)), rows = invRows.filter((x) => who(r.id).test(x));
    const reelSaid = mine.concat(rows).filter((x) => REEL.test(x));
    if (reelSaid.length && !r.reel) wrong.push(r.id + ": a record names its reel (\"" + reelSaid[0].slice(0, 90) + "\") but the kit draws none");
    mine.concat(rows.filter((x) => !/~|I think/.test(x))).forEach((x) => lengths(x).forEach((ft) => { if (Math.abs(ft - r.ft) > 0.01) wrong.push(r.id + ": a record says " + ft + " ft (\"" + x.slice(0, 90) + "\") but the kit draws " + r.ft + " ft"); }));
  });
  ok(!wrong.length, "each rod is drawn as the records say it is: its reel where any record names one, its length where any states it", wrong);
  // the rods in the kit are the rods on record: each one named in the run
  // cards (one he has) or the inventory, and each rod on record in the kit
  const have = repo.split("\n").filter((l) => /s: "have"/.test(l));
  const count = (x) => (/x(\d+)\b/.exec(x) ? +/x(\d+)\b/.exec(x)[1] : /\btwo\b/i.test(x) ? 2 : 1);
  const unsourced = S.kit.rods.filter((r) => !have.some((l) => who(r.id).test(l)) && !invRows.some((l) => who(r.id).test(l))).map((r) => r.id);
  const short = invRows.map((row) => { const ids = Object.keys(WHO).filter((id) => WHO[id].test(row) && id.replace(/-\d+$/, "") === Object.keys(WHO).filter((k) => WHO[k].test(row))[0].replace(/-\d+$/, "")); return { row: row.split("|")[1].trim(), want: count(row), got: S.kit.rods.filter((r) => ids.indexOf(r.id) !== -1).length }; }).filter((x) => x.got < x.want || x.want === 0);
  const unmatched = invRows.filter((row) => !Object.keys(WHO).some((id) => WHO[id].test(row))).map((row) => row.split("|")[1].trim());
  // (on a machine without the inventory, a rod on record only there cannot be told from one with no record: the run cards are checked, the rest is said)
  ok((!inv || !unsourced.length) && !short.length && !unmatched.length, "the kit holds the rods on record: each named by a run card or the inventory, and each inventory rod in the kit" + (inv ? "" : " (inventory not on this machine: not named by a run card, unchecked: " + unsourced.join(", ") + ")"), { unsourced, short, unmatched, inventory: !!inv });
  const kinds = S.kit.rods.reduce((m, r) => { m[r.kind] = (m[r.kind] || 0) + 1; return m; }, {});
  ok(kinds.surf === 2 && kinds.fly === 1 && kinds.cast === 1 && kinds.spin === 5, "two surf rods, one fly rod, one baitcaster and five spinning rods", kinds);
  // and the drawing follows the kit: each rod is drawn as long as the kit says
  const el = { clientWidth: 0, clientHeight: 0, innerHTML: "", setAttribute() {} };
  S.paint(el, { owned: { kayaks: 2, rods: 9 }, today: "2026-11-27", pin: null });
  const drawnFt = {};
  (el.innerHTML.match(/<g data-rod="[^"]+">[\s\S]*?<\/g>/g) || []).forEach((g) => {
    const d = (/class="sh-blank" d="([^"]+)"/.exec(g) || [])[1] || "", ys = [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => +m[2]);
    drawnFt[/data-rod="([^"]+)"/.exec(g)[1]] = ys.length ? +((Math.max(...ys) - Math.min(...ys)) / 22).toFixed(2) : 0;
  });
  const off = S.kit.rods.filter((r) => Math.abs((drawnFt[r.id] || 0) - r.ft) > 0.05).map((r) => r.id + " " + drawnFt[r.id] + " vs " + r.ft);
  ok(!off.length, "each rod is drawn its own length on record (" + Object.keys(drawnFt).map((k) => k + " " + drawnFt[k]).join(", ") + ")", off);
  // a fly rod with its reel on record wears a fly reel: a round reel at its butt, never a spinning or casting reel
  const fly = (el.innerHTML.match(/<g data-rod="fly-4">[\s\S]*?<\/g>/) || [""])[0], flyKit = S.kit.rods.filter((r) => r.id === "fly-4")[0];
  ok(!flyKit.reel || (/data-reel="fly"/.test(fly) && /class="sh-reel"/.test(fly)), "the fly rod with its large arbor reel on record is drawn wearing a fly reel", fly.slice(0, 200));
}

// ---- review round 1 (behaviour): the crew's next trip is worked out once ----
{
  // The corkboard and the Trips tab's crew group both need "the soonest trip
  // not done, today or later". One function answers both, so they can never
  // pin and list different trips.
  const html = readFileSync(resolve(ROOT, "rigs", "index.html"), "utf8");
  const body = (name) => { const i = html.indexOf("function " + name + "("); if (i < 0) return ""; const j = html.indexOf("\n  function ", i + 10); return html.slice(i, j < 0 ? i + 4000 : j); };
  const rule = (html.match(/\(a\.from == null \? 99 : a\.from\)/g) || []).length;
  const split = (html.match(/function crewTripsSplit\(/g) || []).length;
  ok(rule === 1 && split === 1, "the next-trip rule (date, then the start hour) is written once in index.html (" + rule + " copies)", { rule, split });
  const reads = (name) => /crewTripsSplit\(|nextCrewTrip\(/.test(body(name)) && !/\.sort\(/.test(body(name));
  ok(reads("shopPin") && reads("crewTripsHtml") && /crewTripsSplit\(/.test(body("nextCrewTrip")) && !/\.sort\(/.test(body("nextCrewTrip")),
    "the corkboard (shopPin), the crew screen's picture (nextCrewTrip) and the Trips tab's crew group (crewTripsHtml) all read it from crewTripsSplit", { shopPin: body("shopPin").slice(0, 300) });
}

// ---- review round 4 (paint): the room recomposed ----
{
  const src = readFileSync(resolve(ROOT, "rigs", "shop.js"), "utf8");
  const el = { clientWidth: 390, clientHeight: 670, innerHTML: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  S.paint(el, { owned: { kayaks: 2, rods: 9 }, glow: null, today: "2026-11-27", pin: { id: "t1", dow: "Sat", day: 28 }, top: 70 });
  const h = el.innerHTML;
  // the far tree line over the roof is the scene painter's ridge (soft swells,
  // small rounded crowns), never a row of teeth
  const W = RIG.water && RIG.water.tools;
  ok(W && typeof W.ridgeLine === "function", "scene.js shares its far ridge (RIG.water.tools.ridgeLine)", W && Object.keys(W));
  const far = /class="w-l1" d="([^"]+)"/.exec(h), farD = far ? far[1] : "";
  ok((farD.match(/Q/g) || []).length >= 20 && (farD.match(/L/g) || []).length <= 3, "the far tree line is a ridge of rounded crowns, never teeth (" + (farD.match(/Q/g) || []).length + " curves, " + (farD.match(/L/g) || []).length + " straight runs)", farD.slice(0, 120));
  // nothing on the kayaks but the boat: no rod holder, handle or hatch the
  // app has no record of; each one its hull, deck, sheer, cockpit and seat
  const BOAT = ["sh-cast", "sh-k1", "sh-k2", "sh-hullsh", "sh-deck", "sh-decklit", "sh-sheer", "sh-cockpit", "sh-coaming", "sh-seatb", "sh-klit", "sh-keel"];
  const boats = (h.match(/<g data-kayak="[^"]+">[\s\S]*?<\/g>/g) || []).map((g) => ({ id: /data-kayak="([^"]+)"/.exec(g)[1], cls: [...new Set([...g.matchAll(/class="([^"]+)"/g)].map((m) => m[1]))] }));
  ok(boats.length === 2 && boats.every((b) => b.cls.every((c) => BOAT.indexOf(c) !== -1) && b.cls.indexOf("sh-cockpit") !== -1 && b.cls.indexOf("sh-deck") !== -1 && b.cls.indexOf("sh-sheer") !== -1),
    "each kayak is only the boat: hull, deck, sheer line, dark cockpit and seat; no rod holder, handle or hatch", boats.map((b) => b.id + ": " + b.cls.filter((c) => BOAT.indexOf(c) === -1).join(",")));
  // the rod rack throws no slab of shadow: its soft shadows hug the foot and the rods
  const rods = (/<g data-spot="rods"[\s\S]*?<\/g><\/a>/.exec(h) || [""])[0];
  const slabs = [...rods.matchAll(/class="sh-cast" d="M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)Z"/g)].map((m) => { const xs = [m[1], m[3], m[5], m[7]].map(Number); return Math.max(...xs) - Math.min(...xs); }).filter((w) => w > 10);
  ok(rods && !slabs.length, "the rod rack casts no solid rectangle of shadow (" + slabs.length + " wide four-cornered shadows)", slabs);
  // the shop's CSS keeps the sky palette's own names: --dim is the palette's
  // dim ink colour, never redeclared as a number for the shop
  const css = readFileSync(resolve(ROOT, "rigs", "scene.css"), "utf8"), shopCss = css.slice(css.indexOf("the shop: the first screen"));
  ok(!/--dim\s*:/.test(shopCss) && !/var\(--dim\)/.test(shopCss), "the shop's CSS never redeclares or misuses --dim (the palette's dim ink colour)", (shopCss.match(/[^;{]*--dim[^;}]*/g) || []).slice(0, 4));
  // a short screen paints the same room (a different shape, every part there)
  const e2 = { clientWidth: 320, clientHeight: 374, innerHTML: "", setAttribute() {} };
  S.paint(e2, { owned: { kayaks: 2, rods: 9 }, today: "2026-11-27", pin: null, top: 70 });
  ok((e2.innerHTML.match(/data-hook="/g) || []).length === 12 && (e2.innerHTML.match(/data-kayak="/g) || []).length === 2 && (e2.innerHTML.match(/data-bracket/g) || []).length === 4, "320 wide: twelve hooks, two kayaks, four brackets", e2.innerHTML.length);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
