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
const ctx = load(["content.js", "trips.js", "runs.js", "rules.js", "waters.js", "read.js", "guides.js", "library.js", "shop.js"]);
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
  ok(JSON.stringify(L.today) === JSON.stringify({ head: "Today", line: "Checking the water", href: "#/trips" }), "wx null: Checking the water", L.today);
  const saved = { wx, tides: TIDES, flow: {}, at: Date.now() };
  const S2 = S.lines({ ...base, wx: null, tides: null, flow: null, saved, win: { winFrom: 20, winTo: 0 } });
  ok(/^Squid, /.test(S2.today.head) && /^8 to 12: fair/.test(S2.today.line), "wx null with a saved read: the saved read is shown", S2.today);
  const bad = S.lines({ ...base, wx: {}, tides: {}, flow: {} });
  ok(bad.today && typeof bad.today.line === "string" && bad.today.line.length > 0, "an empty forecast never throws, never blank", bad.today);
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
  ok(L.ready.href === "#/trips/" + encodeURIComponent("2026-12-01~steelhead-tokul") + "/gear", "href is the run card's gear section", L.ready.href);

  // Nothing to get: the same season with every item owned. Stub the run card, restore after.
  const run = T.runs["steelhead-tokul"], keep = run.gear;
  run.gear = keep.map((g) => ({ ...g, s: "have" }));
  const none = S.lines({ ...base }).ready;
  ok(none.line === "Next up: steelhead, Dec 1. You have the gear.", "no need or check items: Next up, you have the gear", none.line);
  run.gear = keep.slice(0, 1).map((g) => ({ ...g, s: "need" }));
  ok(S.lines({ ...base }).ready.line === "Steelhead, Dec 1: 1 thing", "one thing is singular", S.lines({ ...base }).ready.line);
  run.gear = keep;

  // No season starts within 30 days: ready is null. 2027-01-15 has the squid, steelhead and the rest all running.
  const mid = S.lines({ ...base, today: "2027-01-15" });
  ok(mid.ready === null, "no season starts within 30 days: ready is null", mid.ready);
  ok(mid.today !== undefined && mid.learn && mid.learn.line, "the other two lines still stand", mid);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
