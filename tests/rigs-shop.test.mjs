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
  const got = S.paint(el, { glow: null, today: "2026-11-27" });
  const h = el.innerHTML, count = (re) => (h.match(re) || []).length;
  ok(count(/<svg[ >][^>]*class="shop-art"/g) === 1 && count(/data-spot="/g) === 6 && count(/data-spot-label="/g) === 6, "one picture, six tap spots, six labels", [count(/class="shop-art"/g), count(/data-spot="/g), count(/data-spot-label="/g)]);
  ok(S.spots.every((x) => new RegExp('<a href="' + x.href.replace(/[/#]/g, "\\$&") + '"[^>]*><rect[^>]*data-spot="' + x.id + '"').test(h)), "each tap spot is a link to its own place", S.spots.map((x) => x.id));
  ok(!/<text\b/.test(h) && !/Shimano|Scimitar|Abu|Garcia|Black Max|Valor|Ascend|Ryobi|Yeti|jersey/i.test(h), "no words and no brand, model or jersey in the picture's markup");
  // the hooks: twelve points over the pegboard, in the picture's own pixels, for Task 5's tag
  const peg = (S.room && S.room.things && S.room.things.pegboard && S.room.things.pegboard.rect) || [0, 0, 0, 0];
  ok(got && Array.isArray(got.hooks) && got.hooks.length === 12 && got.hooks.every((p) => p.x >= peg[0] && p.x <= peg[2] && p.y >= peg[1] && p.y <= peg[3]) && count(/data-hook="/g) === 12,
    "paint returns twelve hooks spread over the pegboard (data-hook on each)", got && got.hooks);
  S.paint(el, { glow: "rods", ready: "#/trips/~steelhead-tokul/gear", today: "2026-11-27" });
  ok(/<a [^>]*data-glow[^>]*><rect[^>]*data-spot="rods"/.test(el.innerHTML), "glow marks its spot (room for the Get ready glow)");
  // (Task 5: the light is the Get ready line's; with no line to open, nothing glows or is marked)
  S.paint(el, { glow: "rods", today: "2026-11-27" });
  ok(!/data-glow|shop-glow/.test(el.innerHTML), "a glow with no Get ready line to open marks nothing");
}

// ---- review round 1: the painter's own hand, and only what is on record ----
{
  const src = readFileSync(resolve(ROOT, "rigs", "shop.js"), "utf8");
  const W = RIG.water && RIG.water.tools;
  ok(W && ["rnd", "poly", "smooth", "conifer", "clamp"].every((k) => typeof W[k] === "function"), "scene.js shares its tools (RIG.water.tools: rnd, poly, smooth, conifer, clamp)", W && Object.keys(W));
  const copies = ["rnd", "n1", "poly", "smooth", "clamp", "fir", "conifer"].filter((f) => new RegExp("function " + f + "\\s*\\(").test(src));
  ok(!copies.length, "shop.js keeps no copy of the scene painter's tools", copies);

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
  ok(!wrong.length, "each rod in the kit is as the records say it is: its reel where any record names one, its length where any states it", wrong);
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

// ---- review round 4 (paint): the room recomposed ----
{
  const src = readFileSync(resolve(ROOT, "rigs", "shop.js"), "utf8");
  const el = { clientWidth: 390, clientHeight: 670, innerHTML: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  S.paint(el, { glow: null, today: "2026-11-27", top: 70 });
  S.paint(el, { owned: { kayaks: 2, rods: 9 }, glow: null, today: "2026-11-27", pin: { id: "t1", dow: "Sat", day: 28 }, top: 70 });
  const h = el.innerHTML;
  // (fix round 1) the sky band over the door is sky only: its colour, its
  // light, its stars and its clouds. Drawn shapes (a ridge, firs, mist, an
  // eave shade) standing on a realistic painting read as clip art, so the
  // band draws none; the painting's top fades into the sky instead
  const sky = (/<svg class="shop-sky"[\s\S]*?<\/svg>/.exec(h) || [""])[0];
  const drawn = ["w-l1", "w-l2", "w-mist", "sh-eave"].filter((c) => sky.indexOf('class="' + c + '"') !== -1 || sky.indexOf('id="' + c + '"') !== -1);
  ok(sky && /w-stars/.test(sky) && /w-clouds/.test(sky) && /w-glow/.test(sky) && !drawn.length, "the sky band holds sky, light, stars and clouds, and no ridge, firs, mist or eave shade", drawn);
  // its stars and clouds keep their size on a tall band (the band meets its box, never slices it bigger)
  ok(/class="shop-sky"[^>]*preserveAspectRatio="xMidYMax meet"/.test(h), "the sky band is never blown up to fill a tall box (xMidYMax meet)", (/class="shop-sky"[^>]*preserveAspectRatio="([^"]+)"/.exec(h) || [])[1]);
  // the shop's CSS keeps the sky palette's own names: --dim is the palette's
  // dim ink colour, never redeclared as a number for the shop
  const css = readFileSync(resolve(ROOT, "rigs", "scene.css"), "utf8"), shopCss = css.slice(css.indexOf("the shop: the first screen"));
  ok(!/--dim\s*:/.test(shopCss) && !/var\(--dim\)/.test(shopCss), "the shop's CSS never redeclares or misuses --dim (the palette's dim ink colour)", (shopCss.match(/[^;{]*--dim[^;}]*/g) || []).slice(0, 4));
  // a short screen shows the same picture, all twelve hooks there
  const e2 = { clientWidth: 320, clientHeight: 374, innerHTML: "", setAttribute() {} };
  S.paint(e2, { today: "2026-11-27", top: 70 });
  ok((e2.innerHTML.match(/data-hook="/g) || []).length === 12 && (e2.innerHTML.match(/class="shop-art"/g) || []).length === 1, "320 wide: the picture and its twelve hooks", e2.innerHTML.length);
}

// ---- Task 3R: the shop is a realistic painting of the garage ----------------
{
  const SKIES8 = ["night", "firstLight", "dawn", "overcast", "rain", "bright", "golden", "dusk"];
  const WANTPIC = { night: "img/shop-night.webp", firstLight: "img/shop-night.webp", dawn: "img/shop-golden.webp", golden: "img/shop-golden.webp", dusk: "img/shop-night.webp", bright: "img/shop-bright.webp", overcast: "img/shop-rain.webp", rain: "img/shop-rain.webp" };
  // picture per sky: each of the eight skies maps to its file, the file is
  // in the checkout and in the offline shell, and the CSS swaps it by the
  // sky's own flag (no paint, no script, when the sky changes)
  const P = S.pictures || {};
  ok(SKIES8.every((id) => P[id] === WANTPIC[id]) && Object.keys(P).length === 8, "picture per sky: night, first light and dusk the night picture, dawn and golden the golden one, bright its own, overcast and rain the rain one", P);
  // (fix round 1) the picture keeps to the sky's own day or night: a dark sky
  // (the dock and the card go dark, the lamps come on) shows the lamp-lit
  // night picture, never a sunlit floor under a starry sky; a light one never does
  const darkWrong = SKIES8.filter((id) => !!(RIG.sky && RIG.sky.palettes[id] && RIG.sky.palettes[id].dark) !== (P[id] === "img/shop-night.webp"));
  ok(SKIES8.every((id) => RIG.sky && RIG.sky.palettes[id]) && !darkWrong.length, "every dark sky (night, first light, dusk) shows the night picture, and no light sky does", darkWrong.map((id) => id + " " + P[id]));
  const files = [...new Set(Object.values(WANTPIC))];
  const sw = readFileSync(resolve(ROOT, "rigs", "sw.js"), "utf8"), shell = (/const SHELL = \[([\s\S]*?)\];/.exec(sw) || [])[1] || "";
  ok(files.length === 4 && files.every((f) => existsSync(resolve(ROOT, "rigs", f)) && shell.indexOf('"/rigs/' + f + '"') !== -1), "the four pictures are in rigs/img and in sw.js SHELL", files.map((f) => f + " " + existsSync(resolve(ROOT, "rigs", f)) + " " + (shell.indexOf('"/rigs/' + f + '"') !== -1)));
  const size = (f) => (existsSync(resolve(ROOT, "rigs", f)) ? statSync(resolve(ROOT, "rigs", f)).size : -1);
  ok(files.every((f) => size(f) > 0 && size(f) < 120 * 1024), "each picture is a small webp (under 120 KB)", files.map((f) => f + " " + size(f)));
  const css = readFileSync(resolve(ROOT, "rigs", "scene.css"), "utf8");
  // (a rule may name several skies: each sky is found in its selector list)
  const ruleFor = (id) => { const re = /([^{}]*\.shop-art[^{}]*)\{([^}]*url\([^)]*\)[^}]*)\}/g; let m, hit = null; while ((m = re.exec(css))) { if (m[1].split(",").some((sel) => new RegExp(':root\\[data-sky="' + id + '"\\]\\s+\\.shop-art\\s*$').test(sel.trim()))) hit = (/url\(["']?([^"')]+)/.exec(m[2]) || [])[1]; } return hit; };
  ok(SKIES8.every((id) => ruleFor(id) === WANTPIC[id]), "scene.css shows each sky's picture by [data-sky] on .shop-art, the same map", SKIES8.map((id) => id + " " + ruleFor(id)));
  // (fix round 2) the halo past the picture's sides is the same picture,
  // blurred: under each sky it shows the sky's own file (the same rule, so
  // it never asks for another); and the sky band's sides feather by the
  // painting's own --fade, never a softer fixed fade of their own
  const haloFor = (id) => { const re = /([^{}]*\.shop-halo::after[^{}]*)\{([^}]*url\([^)]*\)[^}]*)\}/g; let m, hit = null; while ((m = re.exec(css))) { if (m[1].split(",").some((sel) => new RegExp(':root\\[data-sky="' + id + '"\\]\\s+\\.shop-halo::after\\s*$').test(sel.trim()))) hit = (/url\(["']?([^"')]+)/.exec(m[2]) || [])[1]; } return hit; };
  const haloRule = (/\.shop-halo\{([^}]*)\}/.exec(css) || [])[1] || "", skyRules = [...css.matchAll(/\.shop-sky\{([^}]*)\}/g)].map((m) => m[1]).join(" ");
  ok(SKIES8.every((id) => haloFor(id) === WANTPIC[id]) && /filter:blur\(\d+(\.\d+)?px\)/.test(haloRule), "the halo is the sky's own picture blurred (the same map, in the same rules as .shop-art)", SKIES8.map((id) => id + " " + haloFor(id)).concat([haloRule.slice(0, 80)]));
  ok(/var\(--fade/.test(skyRules) && !/#000 24px/.test(skyRules), "the sky band's sides feather by the painting's --fade, no fixed 24 px fade of their own", skyRules.slice(0, 200));

  ok(typeof S.fit === "function" && !!(S.room && S.room.things && S.room.keep) && Array.isArray(S.order), "RIG.shop.fit, RIG.shop.room and RIG.shop.order exist (the picture's fit and its things in picture pixels)", Object.keys(S));
  if (typeof S.fit === "function" && S.room && S.room.things && S.room.keep && Array.isArray(S.order)) {
    // keep region fits: the six things fit above the card, under the dock, at
    // the largest scale that fits, the keep region's foot 8 px over the card.
    // Box: the column (430 at most) by the screen less the 28 px under the
    // view; the dock's foot is 70 px down (measured on the app); the card is
    // 190 px with three rows, 140 with two, 255 with the longest pick. Under
    // 500 px tall the card sits below the picture (bottom = the box's foot).
    const K = S.room.keep, sizes = [[320, 568], [341, 568], [360, 780], [375, 667], [390, 664], [390, 844], [430, 932], [768, 1024], [1280, 800], [844, 390]];
    const bad = [];
    for (const [vw, vh] of sizes) for (const card of [190, 140, 255]) {
      const w = Math.min(vw, 430), hgt = vh - 28, under = vh < 500, bottom = under ? hgt : hgt - card;
      const f = S.fit({ w, h: hgt, top: 70, bottom });
      const k = [f.x + K[0] * f.s, f.y + K[1] * f.s, f.x + K[2] * f.s, f.y + K[3] * f.s], tag = vw + "x" + vh + (under ? " (card below)" : " card " + card);
      if (!(f.s > 0)) bad.push(tag + ": scale " + f.s);
      if (k[0] < -0.5 || k[2] > w + 0.5) bad.push(tag + ": keep runs off the side " + k.map(Math.round));
      if (k[1] < 70 - 0.5) bad.push(tag + ": keep under the dock " + k.map(Math.round));
      if (Math.abs(k[3] - (bottom - 8)) > 0.5) bad.push(tag + ": keep's foot not 8 px over the card " + Math.round(k[3]) + " vs " + bottom);
      if (Math.abs(k[2] - k[0] - w) > 0.5 && Math.abs(k[3] - k[1] - (bottom - 8 - 70)) > 0.5) bad.push(tag + ": not the largest scale " + f.s);
      if (Math.abs(f.pw - 1080 * f.s) > 0.01 || Math.abs(f.ph - 1920 * f.s) > 0.01) bad.push(tag + ": the picture is stretched");
    }
    ok(!bad.length, "keep region fits at ten sizes and three card heights: inside the box, under the dock, its foot 8 px over the card, at the largest scale, never stretched", bad);

    // (fix round 1) the picture's sides: where a side shows (the picture
    // narrower than the box, or the box a column on a wider screen) it
    // feathers into the dark over a few px only, so the rods, the pegboard
    // and its twelve hooks are never under the fade; where the picture fills
    // a phone's screen there is no fade at all
    const featherBad = [];
    for (const [vw, vh] of sizes) for (const card of [190, 140, 255]) {
      const w = Math.min(vw, 430), hgt = vh - 28, under = vh < 500, bottom = under ? hgt : hgt - card, wide = vw > 430;
      const f = S.fit({ w, h: hgt, top: 70, bottom, wide }), tag = vw + "x" + vh + " " + card;
      const shows = wide || f.x > 0.25 || w - (f.x + f.pw) > 0.25;
      if (shows && !(f.fade > 0 && f.fade <= 4)) featherBad.push(tag + ": a side shows, fade " + f.fade);
      if (!shows && f.fade !== 0) featherBad.push(tag + ": the picture fills the screen, fade " + f.fade);
      const hooks = S.paint ? (() => { const e = { clientWidth: w, clientHeight: hgt, innerHTML: "", setAttribute() {} }; return S.paint(e, { top: 70, bottom, wide }).hooks; })() : [];
      hooks.forEach((k, i) => { const cx = f.x + k.x * f.s, r = 6 * f.s; if (cx - r < f.x + f.fade || cx + r > f.x + f.pw - f.fade) featherBad.push(tag + ": hook " + i + " under the side fade"); });
      ["rods", "pegboard"].forEach((id) => { const q = S.room.things[id].rect, l = f.x + q[0] * f.s, r = f.x + q[2] * f.s; if (Math.max(0, f.x + f.fade - l) > 4 || Math.max(0, r - (f.x + f.pw - f.fade)) > 4) featherBad.push(tag + ": " + id + ", more than 4 px under the fade"); });
      // (fix round 2) a side that shows is never a hard edge: past it the
      // painting's own light runs on softly into the dark (the halo, at
      // least 24 px), outside the picture's things; none where no side shows
      if (shows && !(f.halo >= 24)) featherBad.push(tag + ": a side shows, no soft halo past it (" + f.halo + ")");
      if (!shows && f.halo) featherBad.push(tag + ": the picture fills the screen, halo " + f.halo);
    }
    ok(!featherBad.length, "the picture's own sides feather over 4 px at most, only where a side shows (the rods, the pegboard and every hook clear of it), and past each such side a soft halo of 24 px or more fades into the dark", featherBad.slice(0, 12));

    // (fix round 2) the halo in the markup: behind the sky band and the
    // picture, as wide as the picture and its halo each side; the sky band's
    // sides take the same feather as the painting's (one soft edge from the
    // sky down to the floor); where no side shows the halo is not drawn
    const haloBad = [];
    for (const [w, h, side] of [[320, 540, true], [375, 520, true], [430, 996, true], [390, 816, false]]) {
      const e = { clientWidth: w, clientHeight: h, innerHTML: "", setAttribute() {} }, wide = w === 430 && h > 900;
      S.paint(e, { top: 70, bottom: h - 190, wide });
      const f = S.fit({ w, h, top: 70, bottom: h - 190, wide }), m = e.innerHTML, tag = w + "x" + h;
      const halo = (/<i class="shop-halo"[^>]*style="([^"]*)"/.exec(m) || [])[1], skyS = (/<svg class="shop-sky"[^>]*style="([^"]*)"/.exec(m) || [])[1] || "", artS = (/<svg class="shop-art"[^>]*style="([^"]*)"/.exec(m) || [])[1] || "";
      const px = (st, k) => { const r = new RegExp("(?:^|;)" + k + ":(-?[\\d.]+)px").exec(st || ""); return r ? +r[1] : null; };
      if (halo === undefined) { haloBad.push(tag + ": no halo element"); continue; }
      if (m.indexOf('class="shop-halo"') > m.indexOf('class="shop-sky"')) haloBad.push(tag + ": the halo is not behind the sky band and the picture");
      if (px(skyS, "--fade") !== px(artS, "--fade")) haloBad.push(tag + ": the sky band's sides (" + px(skyS, "--fade") + ") are not the painting's (" + px(artS, "--fade") + ")");
      if (side) {
        if (/display:none/.test(halo) || !(px(halo, "--halo") >= 24)) haloBad.push(tag + ": a side shows, the halo is off or short (" + halo + ")");
        if (Math.abs(px(halo, "left") - (f.x - f.halo)) > 0.11 || Math.abs(px(halo, "width") - (f.pw + 2 * f.halo)) > 0.11) haloBad.push(tag + ": the halo is not the picture's width and its halo each side (" + halo + ")");
      } else if (!/display:none/.test(halo)) haloBad.push(tag + ": no side shows, yet the halo is drawn (" + halo + ")");
    }
    ok(!haloBad.length, "the halo sits behind the sky band and the picture, the picture's width and its halo each side, only where a side shows, and the band's sides feather as the painting's do", haloBad);

    // (fix round 1) a tall box (a tablet) gets no more than 200 px of sky
    // under the dock: above that the band's top fades into the shop's dark,
    // so the garage, not the sky, is the screen; no phone's band is cut
    const capBad = [];
    for (const [vw, vh, cut] of [[320, 568, 0], [360, 780, 0], [375, 667, 0], [390, 664, 0], [390, 844, 0], [412, 915, 0], [430, 932, 0], [768, 1024, 1], [1024, 1366, 1], [834, 1194, 1]]) for (const card of [190, 140]) {
      const w = Math.min(vw, 430), hgt = vh - 28, f = S.fit({ w, h: hgt, top: 70, bottom: hgt - card, wide: vw > 430 }), tag = vw + "x" + vh + " " + card;
      if (!f.sky || f.sky.length !== 2) { capBad.push(tag + ": no sky place " + JSON.stringify(f.sky)); continue; }
      const full = f.sky[0] + f.sky[1];
      if (f.band - Math.max(70, full) > 200.5) capBad.push(tag + ": " + Math.round(f.band - Math.max(70, full)) + " px of sky under the dock");
      if (!cut && (f.sky[0] !== 0 || f.sky[1] !== 0)) capBad.push(tag + ": a phone's sky is cut " + f.sky);
      if (cut && !(f.sky[1] > 0)) capBad.push(tag + ": the cut sky does not fade into the dark");
    }
    ok(!capBad.length, "the sky band is capped at 200 px under the dock on tablets (its top fading into the dark), and never cut on a phone", capBad);

    // tap rects: at 320 by 568 each is at least 44 px each way after growth,
    // each holds its whole thing, none overlaps another, none reaches under
    // the card or the dock; at every other size and card, the same but 44
    const over = (a, b) => a[0] < b[2] - 0.01 && b[0] < a[2] - 0.01 && a[1] < b[3] - 0.01 && b[1] < a[3] - 0.01;
    const tapBad = [], small = [];
    for (const [vw, vh] of sizes) for (const card of [190, 140, 255]) {
      const w = Math.min(vw, 430), hgt = vh - 28, under = vh < 500, bottom = under ? hgt : hgt - card, f = S.fit({ w, h: hgt, top: 70, bottom }), tag = vw + "x" + vh + " " + card;
      const ids = Object.keys(f.taps);
      if (ids.length !== 6) tapBad.push(tag + ": " + ids.length + " taps");
      ids.forEach((id, i) => {
        const t = f.taps[id], r = S.room.things[id].rect, own = [f.x + r[0] * f.s, f.y + r[1] * f.s, f.x + r[2] * f.s, f.y + r[3] * f.s];
        // (at most 2 px of a thing's edge may go to a neighbour's thumb square, and only where 44 px needs it)
      if (t[0] > own[0] + 2.01 || t[1] > own[1] + 2.01 || t[2] < own[2] - 2.01 || t[3] < own[3] - 2.01) tapBad.push(tag + ": " + id + " does not hold its thing");
      if (vw >= 390 && card === 190 && (t[0] > own[0] + 0.01 || t[1] > own[1] + 0.01 || t[2] < own[2] - 0.01 || t[3] < own[3] - 0.01)) tapBad.push(tag + ": " + id + " gives up its edge where there is room");
        if (t[3] > bottom - 8 + 0.01 || t[1] < 70 - 0.01 || t[0] < -0.01 || t[2] > w + 0.01) tapBad.push(tag + ": " + id + " leaves the room between dock and card " + t.map(Math.round));
        ids.slice(i + 1).forEach((j) => { if (over(t, f.taps[j])) tapBad.push(tag + ": " + id + " overlaps " + j); });
        if (vw === 320 && vh === 568 && card === 190 && (t[2] - t[0] < 44 - 0.01 || t[3] - t[1] < 44 - 0.01)) small.push(id + " " + (t[2] - t[0]).toFixed(1) + "x" + (t[3] - t[1]).toFixed(1));
      });
    }
    ok(!small.length, "tap rects at 320 by 568: each at least 44 by 44 CSS px after growth", small);
    ok(!tapBad.length, "tap rects at every size: each holds its thing (all of it where there is room, never less than all but 2 px of an edge), none overlaps another, none under the card or the dock", tapBad.slice(0, 12));

    // plates: small, one per thing, beside or on the lower edge of it, never
    // over any thing's key shape (the hulls, the chest's face, the calendar
    // sheet, the corkboard face, the pegboard face, the reels), never on one
    // another, always between the dock and the card and inside the box
    const plateBad = [];
    for (const [vw, vh] of sizes) for (const card of [190, 140, 255]) {
      const w = Math.min(vw, 430), hgt = vh - 28, under = vh < 500, bottom = under ? hgt : hgt - card, f = S.fit({ w, h: hgt, top: 70, bottom }), tag = vw + "x" + vh + " " + card;
      const ids = Object.keys(f.plates);
      if (ids.length !== 6) plateBad.push(tag + ": " + ids.length + " plates");
      ids.forEach((id, i) => {
        const p = f.plates[id];
        Object.keys(S.room.things).forEach((t) => S.room.things[t].key.forEach((k) => { const kk = [f.x + k[0] * f.s, f.y + k[1] * f.s, f.x + k[2] * f.s, f.y + k[3] * f.s]; if (over(p, kk)) plateBad.push(tag + ": " + id + " plate on the " + t + "'s key shape"); }));
        ids.slice(i + 1).forEach((j) => { if (over(p, f.plates[j])) plateBad.push(tag + ": " + id + " plate on " + j + "'s"); });
        if (p[3] > bottom - 0.01 || p[1] < 70 || p[0] < 4 - 0.01 || p[2] > w - 4 + 0.01) plateBad.push(tag + ": " + id + " plate out of the room " + p.map(Math.round));
      });
      if (f.fs < 10 || f.fs > 12) plateBad.push(tag + ": plate type " + f.fs);
    }
    ok(!plateBad.length, "plates at every size: 10 to 12 px type, none over a key shape or another plate, all between the dock and the card", plateBad.slice(0, 12));
    // the keyboard order is the picture's: top to bottom, left to right
    const f390 = S.fit({ w: 390, h: 816, top: 70, bottom: 626 });
    const read = Object.keys(f390.plates).map((id) => ({ id, x: (f390.plates[id][0] + f390.plates[id][2]) / 2, y: (f390.plates[id][1] + f390.plates[id][3]) / 2, h: f390.plates[id][3] - f390.plates[id][1] }))
      .sort((a, b) => (Math.abs(a.y - b.y) < a.h ? a.x - b.x : a.y - b.y)).map((x) => x.id);
    ok(S.order && S.order.join() === read.join(), "the plates' keyboard order follows the picture: " + read.join(", "), [S.order, read]);
    const e3 = { clientWidth: 390, clientHeight: 816, innerHTML: "", setAttribute() {} };
    S.paint(e3, { top: 70, bottom: 626 });
    const dom = [...e3.innerHTML.matchAll(/data-spot-label="([a-z]+)"/g)].map((m) => m[1]);
    ok(dom.join() === read.join(), "and the plates are written in that order", dom);
    // the old drawn room is gone: none of its parts are drawn
    const OLD = /sh-(wall|door|k1|k2|deck|chest|chlid|peg|pegf|rack|blank|reel|cork|mat|bulb|strip|cone|wet|header|floor|paper|caltext)\b|data-(kayak|rod|prop|pin|month|lamp|bracket)=/;
    ok(!OLD.test(e3.innerHTML), "none of the old drawn room's parts are drawn (walls, door, kayaks, rack, rods, chest, pegboard, mat, lamps, strips, rain)", (OLD.exec(e3.innerHTML) || [""])[0]);
  }
}

// ---- Task 3R fix round 3: the read keeps its time, its other words step down ----
// A short screen holds Today's read on one line. Where all of it does not
// fit, its words step down, one step at a time, and the time window never:
// 1 the part of the day (the time says it), 2 "No river reading yet" to "No
// reading", 3 the day's short name (Wed; tomorrow's own, Sat), 4 "best",
// 5 the day words themselves. readParts says which words go at which step
// (drop), and the line is its pieces, word for word.
{
  ok(typeof S.readParts === "function", "RIG.shop.readParts exists", Object.keys(S));
  const parts = (line, lead, day) => (S.readParts ? S.readParts(line, lead, day) : undefined);
  // the words that show at a step: a piece shows until its own step; the
  // day's short name from step 3; the day words go whole at step 5
  const at = (P, n) => {
    const bit = (p) => (p.abbr ? (n >= 3 ? p.abbr : "") : !p.drop || p.drop > n ? p.t : "");
    return (n >= 5 ? "" : P.lead.map(bit).join("")) + P.say.map(bit).join("") + P.time.map(bit).join("");
  };
  const text = (P) => P.lead.concat(P.say, P.time).map((p) => (p.abbr ? "" : p.t)).join("");
  const steps = (P) => [0, 1, 2, 3, 4, 5].map((n) => at(P, n));
  // the real read for a river pick with no gauge reading for its day (read.js)
  const D = "2026-12-02", wxR = {};
  for (const s of T.spots) {
    const hours = [], sun = { [D]: { rise: 7.7, set: 16.3 } };
    for (let h = 0; h < 24; h++) hours.push({ t: `${D}T${pad(h)}:00`, temp: 45, rain: 0, pop: 0, wind: 3, gust: 6, clouds: 60 });
    wxR[s.id] = { hours, sun };
  }
  const real = T.read({ planId: "steelhead-tokul", iso: D, from: 10.5, to: 12.5, wx: wxR, tides: {}, flow: {}, nowHour: null }).headline;
  ok(real === "No river reading yet, 10:30 AM to 12:30 PM", "fixture: the read for a river with no reading that day says so, then its time", real);
  const R = parts(real, "", null);
  ok(R && text(R) === real && !R.lead.length, "the real read's pieces are its words, word for word (no day words on today's own pick)", R);
  ok(R && steps(R).join(" | ") === [real, real, "No reading, 10:30 AM to 12:30 PM", "No reading, 10:30 AM to 12:30 PM", "No reading, 10:30 AM to 12:30 PM", "No reading, 10:30 AM to 12:30 PM"].join(" | "),
    "today's no-reading read steps down to 'No reading', its time whole", R && steps(R));
  // another day, no reading: every step, the time last to the end
  const W = "Wednesday evening, No river reading yet, best 5:00 to 6:30 PM";
  const P = parts(W, "Wednesday evening, ", D);
  ok(P && text(P) === W, "another day's pieces are its line, word for word", P);
  ok(P && steps(P).join(" | ") === [W, "Wednesday, No river reading yet, best 5:00 to 6:30 PM", "Wednesday, No reading, best 5:00 to 6:30 PM",
    "Wed, No reading, best 5:00 to 6:30 PM", "Wed, No reading, 5:00 to 6:30 PM", "No reading, 5:00 to 6:30 PM"].join(" | "),
    "another day's no-reading read: the part of the day, 'No reading', the day's short name, 'best', then the day, in that order", P && steps(P));
  // tomorrow's short name is its own weekday (11/28 is a Saturday)
  const M = "Tomorrow morning, Go, best 10:30 AM to 12:30 PM", Q = parts(M, "Tomorrow morning, ", "2026-11-28");
  ok(Q && text(Q) === M && steps(Q)[3] === "Sat, Go, best 10:30 AM to 12:30 PM" && steps(Q)[1] === "Tomorrow, Go, best 10:30 AM to 12:30 PM", "tomorrow's day words step down to its weekday's short name (Sat)", Q && steps(Q));
  // a colon after the day (no clock in the read) keeps its colon
  const C = parts("Tomorrow evening: Go, best 5:00 to 6:30 PM", "Tomorrow evening: ", "2026-11-28");
  ok(C && steps(C)[1] === "Tomorrow: Go, best 5:00 to 6:30 PM" && steps(C)[3] === "Sat: Go, best 5:00 to 6:30 PM", "the day's own colon stays with it", C && steps(C));
  // until: "best until" steps down to "until"; the time is never a drop
  const U = parts("Go, best until 7:00 PM", "", null);
  ok(U && steps(U)[4] === "Go, until 7:00 PM" && U.time.filter((p) => !p.drop).map((p) => p.t).join("") === "until 7:00 PM", "'best until 7:00 PM' steps down to 'until 7:00 PM'", U);
  // the time window is whole at every step, in every shape read.js says it
  const shapes = ["Go, best 5:00 to 6:30 PM", "Slow, 10:30 AM to 12:30 PM", "Go, until 7:00 PM", "No river reading yet, best 7:48 to 10:00 AM", real];
  const bad = shapes.filter((l) => { const X = parts(l, "", null); const tm = /\d{1,2}(?::\d\d)?(?: [AP]M)? to \d{1,2}(?::\d\d)? [AP]M|until \d{1,2}(?::\d\d)? [AP]M/.exec(l)[0]; return !X || steps(X).some((s) => s.indexOf(tm) === -1); });
  ok(!bad.length, "every shape keeps its time window whole at every step", bad);
  // reads with no time at their end and no day words are left as they are
  const plain = ["Done for today", "8 to 12: fair, not great", "No, out of season that day", "Checking the water", "No forecast yet"].filter((l) => parts(l, "", null) !== null);
  ok(S.readParts && !plain.length, "a read with no time at its end and no day words has no pieces (it stays one span)", plain);
  // day words over a read with no time: the day still steps, the read is kept
  const N = parts("Wednesday evening: No, out of season that day", "Wednesday evening: ", D);
  ok(N && !N.time.length && steps(N)[3] === "Wed: No, out of season that day", "day words over a read with no time still step down", N && steps(N));
  // the real later-day line from lines() parses: its day words and its time
  const windy = forecast([NIGHT, "2026-11-28", "2026-11-29"]);
  for (const id of Object.keys(windy)) for (const h of windy[id].hours) if (h.t.startsWith(NIGHT)) { h.wind = 30; h.gust = 40; }
  const L = S.lines({ ...base, wx: windy, nowHour: 12 }).today, LP = parts(L.line, L.lead, L.day);
  ok(LP && text(LP) === L.line && LP.lead.length && LP.time.length && steps(LP)[3].indexOf("Sat") === 0, "lines()' own later-day line (" + L.line + ") steps down to Sat, its time kept", LP && steps(LP));
}

// ---- Task 5: the live shop, as tags on the picture ---------------------------
// Nothing new is drawn on the painting: the rods glow and carry a Get ready
// tag when there is a Get ready line, the Catches plate names the newest
// catch on this phone, and the Gear plate counts what the next season still
// needs, the same number the Gear screen shows.
{
  const html = readFileSync(resolve(ROOT, "rigs", "index.html"), "utf8");
  // a function in index.html, whole (its braces matched)
  const fn = (name) => {
    const i = html.indexOf("\n  function " + name + "(");
    if (i < 0) return "";
    let d = 0, j = html.indexOf("{", i);
    for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; }
    return html.slice(i + 1, j + 1);
  };
  const DAY3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const parts = ["isoDay", "dayDate", "tripDay", "crewSt", "catchesNewest", "newestCatch"].map(fn);
  ok(parts.every(Boolean), "newestCatch, catchesNewest and tripDay are functions in index.html", ["isoDay", "dayDate", "tripDay", "crewSt", "catchesNewest", "newestCatch"].filter((n, i) => !parts[i]));
  const make = (session, cr, whole) => {
    const R = { crew: { session: () => session, cached: () => cr, cachedTrip: (id) => whole[id] || null } };
    try { return new Function("RIG", "DAY3", "MON3", parts.join("\n") + "\nreturn { newestCatch: newestCatch, catchesNewest: catchesNewest };")(R, DAY3, MON3); }
    catch (e) { return { newestCatch: () => "threw: " + e.message, catchesNewest: () => [] }; }
  };
  const ses = { token: "t", userId: "u" };
  const tA = { id: "tA", date: "2026-11-20", title: "Coho on the Green" }, tB = { id: "tB", date: "2026-11-24", title: "Chum at Kennedy Creek" };
  const a1 = { id: "a1", species: "coho", at: "2026-11-21T10:00:00-08:00", lengthIn: 22 }, b1 = { id: "b1", species: "chum", at: null };
  // a catch with no time counts on its trip's day: Nov 24 is after Nov 21
  const A = parts.every(Boolean) ? make(ses, { trips: [tA, tB] }, { tA: { trip: tA, catches: [a1] }, tB: { trip: tB, catches: [b1] } }).newestCatch() : null;
  ok(A && A.species === "Chum" && A.tripId === "tB" && A.at === null && A.day === "Nov 24", "newest catch picks by at, then trip date: a catch with no time counts on its trip's day (Chum, Nov 24 beats a coho logged Nov 21)", A);
  const tB2 = Object.assign({}, tB, { date: "2026-11-19" });
  const B = parts.every(Boolean) ? make(ses, { trips: [tB2, tA] }, { tA: { trip: tA, catches: [a1] }, tB: { trip: tB2, catches: [b1] } }).newestCatch() : null;
  ok(B && B.species === "Coho" && B.tripId === "tA" && B.at === a1.at && B.day === "Nov 21", "and a catch's own time beats an older trip's day (Coho, Nov 21 over a Nov 19 trip's chum)", B);
  // within a trip, the later time wins
  const a2 = { id: "a2", species: "pink", at: "2026-11-21T15:30:00-08:00" };
  const C = parts.every(Boolean) ? make(ses, { trips: [tA] }, { tA: { trip: tA, catches: [a2, a1] } }).catchesNewest({ trips: [tA] }) : [];
  ok(C.length === 2 && C[0].c.id === "a2" && C[1].c.id === "a1", "catchesNewest lists every held catch, newest first", C.map((x) => x.c && x.c.id));
  // nothing to name: signed out, nothing held, no catches, a trip never opened on this phone
  const none = parts.every(Boolean) ? [make(null, { trips: [tA] }, { tA: { trip: tA, catches: [a1] } }), make(ses, { trips: [] }, {}), make(ses, { trips: [tA] }, { tA: { trip: tA, catches: [] } }), make(ses, { trips: [tA] }, {})].map((m) => m.newestCatch()) : ["missing"];
  ok(none.every((x) => x === null), "no newest catch when signed out, with nothing held, with no catches, or with only a trip never opened here", none);
  // one rule, written once: the Catches screen's order is catchesNewest's
  const rc = fn("renderCatches");
  // (a catch's time read as its key: the comments' own times are another thing)
  const KEY = /c\.at \? Date\.parse\(c\.at\) : NaN/g;
  const key1 = new RegExp(KEY.source);
  ok(/catchesNewest\(/.test(rc) && !key1.test(rc) && (html.match(KEY) || []).length === 1 && /catchesNewest\(/.test(fn("newestCatch")) && key1.test(fn("catchesNewest")),
    "the Catches screen's order and the shop's newest catch are one rule (catchesNewest), written once", { renderCatches: /catchesNewest\(/.test(rc), copies: (html.match(KEY) || []).length });
  // the pegboard's count: the Gear screen's own path (nextSeason with no 30 day limit, then gearSum), written once
  const sg = fn("seasonGear");
  ok(/nextSeason\(\{ today: todayIso\(\) \}, 366\)/.test(sg) && /gearSum\(/.test(sg) && /gearStat\(/.test(fn("gearSum")) && /seasonGear\(/.test(fn("shopTagsWork")) && (html.match(/nextSeason\(/g) || []).length === 1,
    "the Gear plate's number is one path (seasonGear: nextSeason for a year, then gearSum, which reads the inventory through gearStat), written once", { seasonGear: sg.slice(0, 200), calls: (html.match(/nextSeason\(/g) || []).length });
  // the Gear plate says the count in the app's own words for it: things (to get or check), never "to get"
  // for things only to check. Worked out by shopTagsWork itself, the season stubbed: need and check mixed,
  // one thing, all owned, and real run cards that are mostly checks (razor clams: 2 to get, 4 to check) or only
  // checks (coho on the Green: nothing to get)
  const plateSays = (gear) => {
    const R = { shop: { nextSeason: () => ({ run: { gear } }) } };
    try {
      return new Function("RIG", "var shopReady = null, shopTags = null;\nfunction newestCatch() { return null; }\nfunction shopWarn() {}\nfunction todayIso() { return \"2026-11-27\"; }\nfunction gearHas() { return false; }\n" +
        ["gearStat", "gearSum", "gearThings", "seasonGear", "shopTagsWork"].map(fn).join("\n") + "\nshopTagsWork();\nreturn shopTags.subs.pegboard;")(R);
    } catch (e) { return "threw: " + e.message; }
  };
  const G = (k) => ({ id: k, name: k, s: k.split(":")[0] });
  const clams = T.runs["clams-ocean-shores"], cs = clams ? gs0(clams.gear) : null, coho = T.runs["coho-green-river"], co = coho ? gs0(coho.gear) : null;
  function gs0(g) { return { need: g.filter((x) => x.s === "need").length, check: g.filter((x) => x.s === "check").length }; }
  const said = { mixed: plateSays(["need:a", "need:b", "check:c", "check:d", "check:e"].map(G)), one: plateSays(["check:a", "have:b"].map(G)), owned: plateSays(["have:a", "have:b"].map(G)), clams: clams ? plateSays(clams.gear) : "no run", coho: coho ? plateSays(coho.gear) : "no run" };
  ok(said.mixed === "5 things" && said.one === "1 thing" && said.owned === undefined && cs && cs.need && cs.check && said.clams === cs.need + cs.check + " things" && co && !co.need && co.check && said.coho === co.check + " things",
    "the Gear plate counts things to get or check as things (5 things; 1 thing; razor clams " + (cs ? cs.need + " to get and " + cs.check + " to check: " : "") + said.clams + "; coho on the Green " + (co ? co.need + " to get and " + co.check + " to check: " : "") + said.coho + "), never all of them as to get; all owned: one line", said);
  // each tag under its own guard, logged through shopWarn
  const tw = fn("shopTagsWork");
  ok((tw.match(/try \{/g) || []).length >= 3 && (tw.match(/shopWarn\(/g) || []).length >= 3, "each tag is worked out under its own guard, a throw said through shopWarn", tw.slice(0, 300));

  // the picture's own part: fit places the tags with everything else
  const TAGS = { glow: "rods", ready: "#/trips/~steelhead-tokul/gear", subs: { chest: "Cutthroat trout, Nov 22", pegboard: "9 things" } };
  const over = (a, b) => a[0] < b[2] - 0.01 && b[0] < a[2] - 0.01 && a[1] < b[3] - 0.01 && b[1] < a[3] - 0.01;
  // (the Learn plate as it draws, 3.85 em measured: fit's plate guess, 4.2 em, is a generous one; the smoke measures the page)
  const drawnOf = (f, id) => (id === "rods" ? [f.plates.rods[0], f.plates.rods[1], f.plates.rods[0] + 3.9 * f.fs, f.plates.rods[3]] : f.plates[id]);
  const thingOf = (f, r) => [f.x + r[0] * f.s, f.y + r[1] * f.s, f.x + r[2] * f.s, f.y + r[3] * f.s];
  // the plates at one fit: none on a key shape or another plate, all between the dock (top) and the card (bottom), inside the box
  const plateFaults = (f, tag, w, top, bottom) => {
    const out = [];
    Object.keys(f.plates).forEach((id, i, ids) => {
      const q = f.plates[id];
      Object.keys(S.room.things).forEach((th) => S.room.things[th].key.forEach((k) => { if (over(q, thingOf(f, k))) out.push(tag + ": the " + id + " plate on the " + th + "'s key shape"); }));
      ids.slice(i + 1).forEach((j) => { if (over(q, f.plates[j])) out.push(tag + ": " + id + " plate on " + j + "'s"); });
      if (q[3] > bottom - 0.01 || q[1] < top || q[0] < 4 - 0.01 || q[2] > w - 4 + 0.01) out.push(tag + ": " + id + " plate out of the room " + q.map(Math.round));
    });
    return out;
  };
  // What is wrong with the tags at one fit (f, with them; f0, without them), the room's top and the card's top
  // given: bad (the tag's rules and the six taps'), plates (the plates with their second lines) and small (a tap under a thumb). On the rack (side "rack": a picture too small for
  // the floor beside it) the rods' tap is cut across: the Get ready tag takes the rack above, Learn keeps its
  // reels and plate below, the two together holding the whole rack.
  const tagFaults = (f, f0, tag, w, top, bottom) => {
    const bad = [], small = [], plates = plateFaults(f, tag, w, top, bottom);
    if (!f.ready || !f.ready.tap || !f.ready.pill) return { bad: [tag + ": no Get ready tag"], small, plates };
    const t = f.ready.tap, p = f.ready.pill, rack = f.ready.side === "rack";
    if (!f.glow || f.glowId !== "rods") bad.push(tag + ": a Get ready tag with no light on the rods");
    // a thumb's square where the picture's own taps hold one (landscape at 568x320 is under 44 for all of them: Task 3R)
    const own = Math.min(...Object.values(f0.taps).map((q) => Math.min(q[2] - q[0], q[3] - q[1])));
    if (Math.min(t[2] - t[0], t[3] - t[1]) < Math.min(44, own) - 0.01) small.push(tag + " " + (t[2] - t[0]).toFixed(1) + "x" + (t[3] - t[1]).toFixed(1) + " (own " + own.toFixed(1) + ")");
    Object.keys(f.taps).forEach((id) => { if (over(t, f.taps[id])) bad.push(tag + ": the Get ready tap on " + id + "'s"); });
    Object.keys(f.plates).forEach((id) => { if (over(t, drawnOf(f, id))) bad.push(tag + ": the Get ready tap on the " + id + " plate"); if (over(p, drawnOf(f, id))) bad.push(tag + ": the Get ready tag on the " + id + " plate"); });
    if (p[0] < t[0] - 0.01 || p[1] < t[1] - 0.01 || p[2] > t[2] + 0.01 || p[3] > t[3] + 0.01) bad.push(tag + ": the tag is not inside its own tap " + p.map(Math.round) + " in " + t.map(Math.round));
    if (t[3] > bottom - 8 + 0.01 || t[1] < top - 0.01 || t[0] < -0.01 || t[2] > w + 0.01) bad.push(tag + ": the Get ready tap leaves the room " + t.map(Math.round));
    Object.keys(S.room.things).forEach((id) => S.room.things[id].key.forEach((k) => { if (over(p, thingOf(f, k))) bad.push(tag + ": the Get ready tag on the " + id + "'s key shape"); }));
    // beside the Learn plate: on its row (feet within a px or two), never further than a thumb from it;
    // on the rack, stacked over it (the reels between), no more than a thumb above it
    const L = f.plates.rods;
    if (rack ? !(p[0] < L[2] && L[0] < p[2] && p[3] <= L[1] + 0.01 && L[1] - p[3] <= 44) : Math.abs(p[3] - L[3]) > 2 || Math.max(L[0] - p[2], p[0] - L[2]) > 30) bad.push(tag + ": the tag is not beside the Learn plate " + p.map(Math.round) + " / " + L.map(Math.round));
    // the six keep their thumbs: none overlaps another, each holds its thing within 2 px, each as big as its own fit gives it
    Object.keys(f.taps).forEach((id, i, ids) => {
      const q = f.taps[id], th = thingOf(f, S.room.things[id].rect), q0 = f0.taps[id];
      // (on the rack the rods' tap is the Get ready tap's foot down: the two share their sides and hold the rack between them, Learn's its reels and its plate)
      const hold = rack && id === "rods" ? [q[0], t[1], q[2], q[3]] : q;
      if (rack && id === "rods") {
        const reels = thingOf(f, S.room.things.rods.key[0]);
        if (Math.abs(t[0] - q[0]) > 0.01 || Math.abs(t[2] - q[2]) > 0.01 || Math.abs(t[3] - q[1]) > 0.01 || q[1] > reels[1] + 0.01 || q[1] > L[1] + 0.01) bad.push(tag + ": on the rack, the Get ready tap and Learn's do not split the rods' tap across, over the reels " + t.map(Math.round) + " / " + q.map(Math.round));
      }
      // (the chest, a wide thing, may yield up to 6 px of its left edge to the Get ready tag on the floor beside it, and only as far as the tag's thumb needs)
      const left = id === "chest" && f.ready.side === "right" ? 6.01 : 2.01;
      if (hold[0] > th[0] + left || hold[1] > th[1] + 2.01 || hold[2] < th[2] - 2.01 || hold[3] < th[3] - 2.01) bad.push(tag + ": " + id + " no longer holds its thing");
      if (id === "chest" && q[0] > th[0] + 2.01 && (t[2] - t[0] > 44.3 || Math.abs(t[2] - q[0]) > 0.01)) bad.push(tag + ": the chest gave more of its edge than the Get ready tag's thumb needs (" + (q[0] - th[0]).toFixed(2) + ", the tag " + (t[2] - t[0]).toFixed(2) + ")");
      if (Math.min(q[2] - q[0], q[3] - q[1]) < Math.min(44, q0[2] - q0[0], q0[3] - q0[1]) - 0.01) bad.push(tag + ": " + id + " shrank under its thumb " + (q[2] - q[0]).toFixed(1));
      ids.slice(i + 1).forEach((j) => { if (over(q, f.taps[j])) bad.push(tag + ": " + id + " overlaps " + j); });
    });
    // plates with a second line: none on a key shape or another plate, all between the dock and the card, inside the box
    ["chest", "pegboard"].forEach((id) => { if (!(f.plates[id][3] - f.plates[id][1] > f0.plates[id][3] - f0.plates[id][1] + 0.9 * f.fs)) plates.push(tag + ": the " + id + " plate has no room for its second line"); if (!(f.subw && f.subw[id] >= 3.5 * f.fs)) plates.push(tag + ": the " + id + " plate's second line has no width (" + (f.subw && f.subw[id]) + ")"); });
    // the glow lies over the rod rack, no higher than its top (never under a note above the six things)
    const g = f.glow, rr = thingOf(f, S.room.things.rods.rect);
    if (!g || g[0] > rr[0] + 0.01 || g[2] < rr[2] - 0.01 || g[1] < rr[1] - 0.01 || g[3] > rr[3] + 0.01 || g[1] > rr[1] + (rr[3] - rr[1]) * 0.2) bad.push(tag + ": the glow is not over the rod rack " + (g || []).map(Math.round) + " / " + rr.map(Math.round));
    // no tags: nothing of them, and the picture's own fit unchanged
    if (f0.ready || f0.glow) bad.push(tag + ": a tag with nothing to say");
    return { bad, small, plates };
  };
  // (the short phones: 375x548 an iPhone SE in Safari, 360x560 a small Android, 320 wide from 500 tall)
  const sizes = [[320, 568], [341, 568], [360, 640], [375, 548], [360, 560], [320, 500], [320, 528], [320, 540], [375, 667], [390, 664], [390, 844], [430, 932], [768, 1024], [1280, 800], [844, 390], [568, 320]];
  const bad = [], small = [], moved = [], sides = {};
  for (const [vw, vh] of sizes) for (const card of [190, 140, 255]) {
    const under = vh < 500, w = Math.min(vw, 430), hgt = vh - 28, bottom = under ? hgt : hgt - card, wide = vw > 430, tag = vw + "x" + vh + (under ? "" : " " + card);
    // (the longest card is real only where Today has two lines: short phones hold it to one)
    if (card === 255 && vh < 620) continue;
    const f0 = S.fit({ w, h: hgt, top: 70, bottom, wide }), f = S.fit(Object.assign({ w, h: hgt, top: 70, bottom, wide }, TAGS));
    const r = tagFaults(f, f0, tag, w, 70, bottom);
    bad.push(...r.bad, ...r.plates); small.push(...r.small);
    if (f.ready) sides[f.ready.side] = (sides[f.ready.side] || []).concat(tag);
    if (vw >= 390 && vh >= 620 && card === 190) Object.keys(f.taps).forEach((id) => { if (f.taps[id].some((v, k) => Math.abs(v - f0.taps[id][k]) > 0.01)) moved.push(tag + " " + id); });
  }
  ok(!small.length, "the Get ready tag is a thumb's tap: at least 44 by 44 at every phone size (as big as the picture's own taps where those are smaller)", small);
  ok(!bad.length, "tags at every size: the Get ready tag beside the Learn plate, inside its own tap, on no other tap, plate or key shape; the six taps keep their thumbs; plates with a second line clear of every key shape and plate; the glow over the rack", bad.slice(0, 14));
  ok(!moved.length, "where there is room (390 wide and up, upright) the tags move none of the six taps", moved);
  // (where it stands: on the floor where a thumb fits there, left of the picture in phone landscape, on the rack on the shortest phones)
  ok((sides.right || []).includes("390x844 190") && (sides.left || []).includes("568x320") && (sides.rack || []).includes("320x500 190") && (sides.rack || []).includes("320x528 190"),
    "the tag stands on the floor at 390x844, left of the picture at 568x320, on the rack at 320x500 and 320x528", Object.fromEntries(Object.entries(sides).map(([k, v]) => [k, v.length + ": " + v.slice(0, 6).join(", ")])));
  // where the floor between the rack and the chest cannot hold a thumb (320 wide with the picture fitted
  // about 10% smaller under a welcome note: the dock's foot 28 px lower) the tag stands on the rack, over
  // its Learn plate, the rods lit; the other five taps are what they are without it, the rods' cut across
  const fw0 = S.fit({ w: 320, h: 540, top: 98, bottom: 350 }), fw = S.fit(Object.assign({ w: 320, h: 540, top: 98, bottom: 350 }, TAGS)), rw = tagFaults(fw, fw0, "320x540 top 98", 320, 98, 350);
  const five = Object.keys(fw0.taps).filter((id) => id !== "rods").every((id) => JSON.stringify(fw.taps[id]) === JSON.stringify(fw0.taps[id]));
  ok(fw.s < 0.27 && fw.ready && fw.ready.side === "rack" && fw.glowId === "rods" && !rw.bad.length && !rw.plates.length && !rw.small.length && five && fw.subs.chest && fw.subs.pegboard,
    "too narrow a floor for a thumb (scale " + fw.s.toFixed(3) + "): the Get ready tag stands on the rack over the Learn plate, the rods lit, a thumb's tap (" + (fw.ready ? (fw.ready.tap[2] - fw.ready.tap[0]).toFixed(1) + "x" + (fw.ready.tap[3] - fw.ready.tap[1]).toFixed(1) : "none") + "); the second lines stay, the other five taps as without it", { s: fw.s, ready: fw.ready, faults: rw });
  // the short phones a person holds (an iPhone SE in Safari, 375x548; a small Android, 360x560), at the
  // page's own box and card: the rods glow and their tag shows, a thumb's tap beside the Learn plate
  for (const [tag, box] of [["375x548", { w: 375, h: 520, top: 70, bottom: 338.75 }], ["360x560", { w: 360, h: 532, top: 70, bottom: 336.47 }], ["320x528", { w: 320, h: 500, top: 70, bottom: 309.86 }], ["320x540", { w: 320, h: 512, top: 70, bottom: 321.86 }]]) {
    const f = S.fit(Object.assign({}, box, TAGS)), t = f.ready && f.ready.tap, r = tagFaults(f, S.fit(box), tag, box.w, box.top, box.bottom);
    ok(t && t[2] - t[0] >= 44 - 0.01 && t[3] - t[1] >= 44 - 0.01 && f.glowId === "rods" && !r.bad.length && !r.plates.length, tag + " at the page's own fit (scale " + f.s.toFixed(4) + "): the rods glow and carry their Get ready tag" + (f.ready ? " (" + f.ready.side + ")" : "") + ", a thumb's tap (" + (t ? (t[2] - t[0]).toFixed(1) + "x" + (t[3] - t[1]).toFixed(1) : "none") + ")", { ready: f.ready, glow: f.glowId, bad: r.bad.concat(r.plates) });
  }
  // a Get ready line always lights the rods and tags them: every upright phone from 320 to 430 wide and 500
  // to 760 tall, the card as short phones draw it, and the picture refitted under a welcome note (the dock's
  // foot up to 30 px lower), each fit held to the same rules (the plates' own where the bare picture's
  // plates hold: under a scale of about .21, a note's refit on a 500 px phone, Task 3R's plates meet key
  // shapes with no tag at all)
  const lone = [], loneBad = [];
  for (let vw = 320; vw <= 430; vw += 5) for (let vh = 500; vh <= 760; vh += 4) for (const top of [70, 85, 100]) {
    const box = { w: vw, h: vh - 28, top, bottom: vh - 28 - 190 }, f = S.fit(Object.assign({}, box, TAGS)), k = vw + "x" + vh + (top > 70 ? " top " + top : "") + " s" + f.s.toFixed(4);
    if (!f.ready || !f.glow || f.glowId !== "rods") { lone.push(k + (f.ready ? " tag, no light" : f.glow ? " light, no tag" : " neither")); continue; }
    const f0 = S.fit(box), r = tagFaults(f, f0, k, vw, top, box.bottom);
    loneBad.push(...r.bad, ...r.small, ...(plateFaults(f0, k, vw, top, box.bottom).length ? [] : r.plates));
  }
  ok(!lone.length && !loneBad.length, "a Get ready line lights the rods and tags them at every upright phone size and under a welcome note, by the same rules (" + lone.length + " sizes without both, " + loneBad.length + " faults)", lone.slice(0, 8).concat(loneBad.slice(0, 8)));
  // and at every other shape a page takes: upright under 500 tall (the card below the picture, the page
  // scrolling) and taller than 760, phone landscape and short wide windows (the picture in its 430 column),
  // tablets and desktops. Nowhere does the light wait for a tag that cannot stand, nor show without one
  // (the first build lit 56 of these fits, under 500 tall, with no tag; round 1 had both wait on the
  // 261 short phones the sweep above counts)
  const shapes = [];
  for (let vw = 320; vw <= 430; vw += 5) { for (let vh = 400; vh < 500; vh += 8) shapes.push([vw, vh]); for (let vh = 764; vh <= 1000; vh += 12) shapes.push([vw, vh]); }
  for (let vw = 480; vw <= 1000; vw += 16) for (let vh = 280; vh < 500; vh += 12) if (vw > vh) shapes.push([vw, vh]);
  shapes.push([500, 800], [600, 960], [768, 1024], [820, 1180], [1024, 1366], [1280, 800], [1366, 1024], [1440, 900], [1920, 1080]);
  const lone2 = [], bad2 = [];
  for (const [vw, vh] of shapes) for (const top of [70, 100]) {
    const under = vh < 500, hgt = vh - 28, box = { w: Math.min(vw, 430), h: hgt, top, bottom: under ? hgt : hgt - 190, wide: vw > 430 };
    const f = S.fit(Object.assign({}, box, TAGS)), k = vw + "x" + vh + (top > 70 ? " top " + top : "") + " s" + f.s.toFixed(4);
    if (!f.ready || !f.glow || f.glowId !== "rods") { lone2.push(k + (f.ready ? " tag, no light" : f.glow ? " light, no tag" : " neither")); continue; }
    const f0 = S.fit(box), r = tagFaults(f, f0, k, box.w, top, box.bottom);
    bad2.push(...r.bad, ...r.small, ...(plateFaults(f0, k, box.w, top, box.bottom).length ? [] : r.plates));
  }
  ok(shapes.length > 1000 && !lone2.length && !bad2.length, "and at every other page shape (" + shapes.length * 2 + " fits: upright under 500 and over 760 tall, landscape, tablets): the rods lit and tagged, by the same rules (" + lone2.length + " without both, " + bad2.length + " faults)", lone2.slice(0, 8).concat(bad2.slice(0, 8)));
  const e5 = { clientWidth: 390, clientHeight: 816, innerHTML: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  S.paint(e5, Object.assign({ top: 70, bottom: 626 }, TAGS));
  const m5 = e5.innerHTML, rt = (/<a [^>]*data-shop-ready[^>]*>[\s\S]*?<\/a>/.exec(m5) || [""])[0];
  ok(e5.attrs["data-glow"] === "rods" && /class="shop-glow"/.test(m5) && /href="#\/trips\/~steelhead-tokul\/gear"/.test(rt) && />Get ready</.test(rt), "paint: the shop carries data-glow=\"rods\", the glow and a Get ready tag to the Get ready line's own link", { attrs: e5.attrs, tag: rt });
  const sub = (id) => (new RegExp('data-spot-label="' + id + '"[^>]*>[^<]*<span class="shop-sub" data-plate-sub>([^<]*)<').exec(m5) || [])[1];
  ok(sub("chest") === "Cutthroat trout, Nov 22" && sub("pegboard") === "9 things" && ["board", "kayaks", "calendar", "rods"].every((id) => sub(id) === undefined), "paint: the Catches and Gear plates carry their second lines, the others none", { chest: sub("chest"), pegboard: sub("pegboard") });
  const dom5 = [...m5.matchAll(/data-spot-label="([a-z]+)"|data-shop-ready/g)].map((x) => x[1] || "ready");
  ok(dom5.join() === "board,kayaks,calendar,pegboard,rods,ready,chest", "the Get ready tag is read (and tabbed) after Learn, before Catches", dom5);
  // on the rack (the picture fitted small under a welcome note at 320 wide) it stands over the Learn plate:
  // read (and tabbed) just before it; the rods' tap drawn from the tag's foot down, the rods lit
  const e7 = { clientWidth: 320, clientHeight: 540, innerHTML: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  S.paint(e7, Object.assign({ top: 98, bottom: 350 }, TAGS));
  const m7 = e7.innerHTML, dom7 = [...m7.matchAll(/data-spot-label="([a-z]+)"|data-shop-ready/g)].map((x) => x[1] || "ready"), f7 = S.fit(Object.assign({ w: 320, h: 540, top: 98, bottom: 350 }, TAGS));
  const rodsY = +((/<rect class="sh-hit" x="[^"]*" y="([^"]*)"[^>]*data-spot="rods"/.exec(m7) || [])[1]);
  ok(f7.ready && f7.ready.side === "rack" && dom7.join() === "board,kayaks,calendar,pegboard,ready,rods,chest" && e7.attrs["data-glow"] === "rods" && /class="shop-glow"/.test(m7) && Math.abs(rodsY - f7.ready.tapAt[3]) < 0.06,
    "on the rack the Get ready tag is read (and tabbed) just before Learn under it; the rods' tap starts at the tag's foot; the rods glow", { dom7, rodsY, foot: f7.ready && f7.ready.tapAt[3], glow: e7.attrs["data-glow"] });
  const e6 = { clientWidth: 390, clientHeight: 816, innerHTML: "", attrs: { "data-glow": "rods" }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  S.paint(e6, { top: 70, bottom: 626, glow: null, ready: null, subs: {} });
  ok(!("data-glow" in e6.attrs) && !/shop-glow|data-shop-ready|data-plate-sub/.test(e6.innerHTML), "with nothing to say: no glow, no attribute, no tag, one-line plates", { attrs: e6.attrs });
  // the light is the sky's own gold, soft and round, nothing drawn: no edge, no outline
  const css5 = readFileSync(resolve(ROOT, "rigs", "scene.css"), "utf8"), gl = (/\.shop-glow\{([^}]*)\}/.exec(css5) || [])[1] || "";
  ok(/radial-gradient\([^;]*var\(--gold\)/.test(gl) && /pointer-events:none/.test(gl) && !/border|outline|box-shadow|url\(/.test(gl), "the glow is a radial light in the sky's gold, untappable, with no edge or outline", gl);
  const sb = (/\.shop-sub\{([^}]*)\}/.exec(css5) || [])[1] || "";
  ok(/white-space:nowrap/.test(sb) && /overflow:hidden/.test(sb) && /text-overflow:ellipsis/.test(sb) && /max-width:var\(--subw/.test(sb), "a second line is one line, cut with an ellipsis when long", sb);
  // the browser files stay ES5 and say no em dash
  const shopSrc = readFileSync(resolve(ROOT, "rigs", "shop.js"), "utf8");
  ok(!/=>|\blet |\bconst |\?\.|\(\?<[=!]|—/.test(shopSrc), "shop.js stays ES5 (no arrow, let, const, optional chaining or lookbehind) and has no em dash", (/=>|\blet |\bconst |\?\.|\(\?<[=!]|—/.exec(shopSrc) || [""])[0]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
