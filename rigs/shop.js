// The shop's three lines: what today holds, what to learn next, what to get
// ready for. Pure logic, no drawing (the shop screen draws them). Reads the
// planner (trips.js), the read (read.js), the run cards (runs.js) and the
// library (library.js, loaded after the first screen).
(function (root) {
  "use strict";
  var RIG = (root.RIG = root.RIG || {});
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var CAST = "pendulum-cast";
  var AHEAD = 30;

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dayOf(iso) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || "");
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return { t: t, y: +m[1], m: +m[2], d: +m[3] };
  }
  function plus(day, n) {
    var d = new Date(day.t + n * 864e5);
    return { t: d.getTime(), y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: d.getUTCDay(),
      iso: d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) };
  }

  // The one list Learn these first shows: the library's first knots, then the
  // pier swing. renderLearn in index.html draws exactly this list.
  function learnFirst() {
    var L = RIG.library, out = [];
    if (!L) return out;
    (L.firstKnots || []).forEach(function (id) {
      var k = (L.knots || []).filter(function (x) { return x.id === id; })[0];
      if (k) out.push({ kind: "knot", id: k.id, name: k.name, href: "#/learn/knots/" + k.id });
    });
    var c = (L.casts || []).filter(function (x) { return x.id === CAST; })[0];
    if (c) out.push({ kind: "cast", id: c.id, name: c.name, href: "#/learn/casting/" + c.id });
    return out;
  }

  function learnLine(o) {
    var list = learnFirst(), day = dayOf(o.today), seen = o.seen || [];
    if (!list.length) return { head: "Learn", line: "Knots and casts", href: "#/learn" };
    var open = list.filter(function (x) { return seen.indexOf(x.id) === -1; });
    if (!open.length) open = list;
    var n = day ? Math.floor(day.t / 864e5) : 0;
    var pick = open[((n % open.length) + open.length) % open.length];
    return { head: "Learn", line: pick.name, href: pick.href };
  }

  function titleName(name) { return String(name || "").replace(/ at /, ", "); }

  function warn(what, e) {
    try { if (root.console && root.console.warn) root.console.warn("shop: " + what + ": " + (e && e.message ? e.message : e)); } catch (x) { /* nowhere to say it */ }
  }
  // The saved window for this kind of trip (night for a dark one, day for a
  // daylight one), unless the caller hands one in.
  function winFor(o, t) {
    if (o.win !== undefined) return o.win;
    var M = RIG.trips && RIG.trips.myWin;
    try { return M ? M.hours(M.get(M.kindOf(t.planId))) : null; } catch (e) { return null; }
  }

  function todayLine(o, src) {
    var loading = { head: "Today", line: "Checking the water", href: "#/trips" };
    var none = { head: "Today", line: "No forecast yet", href: "#/trips" };
    if (!src || !src.wx) return loading;
    var T = RIG.trips;
    if (!T || !T.plan || !T.theCall) return loading;
    var p, c;
    try {
      p = T.plan({ today: o.today, wx: src.wx, tides: src.tides || {}, flow: src.flow || {}, waters: src.waters });
      // A forecast that stops before today has no days: say so, never "nothing worth the drive".
      if (!p || !p.days || !p.days.length) return none;
      c = T.theCall(p, { nowHour: o.nowHour });
    } catch (e) { warn("the week", e); return none; }
    if (c.none) return { head: "Today", line: c.headline, href: "#/trips" };
    var t = c.trip, r = null, w = winFor(o, t);
    if (T.read) {
      try {
        r = T.read({ planId: t.planId, iso: c.day.iso, from: t.from, to: t.to,
          winFrom: w ? w.winFrom : null, winTo: w ? w.winTo : null,
          wx: src.wx, tides: src.tides || {}, flow: src.flow || {}, nowHour: c.day.iso === o.today ? o.nowHour : null });
      } catch (e) { warn("the read", e); r = null; }
    }
    var line = (r && r.headline) || t.when || t.slot || c.headline;
    // A pick for another day says its day ("Tomorrow evening", "Monday evening").
    if (c.day.iso !== o.today) {
      var day = String(c.headline || "").split(". ")[0];
      if (day) line = day + (line.indexOf(":") === -1 ? ": " : ", ") + line;
    }
    return { head: titleName(t.name), line: line, href: "#/trips/" + encodeURIComponent(c.day.iso + "~" + t.planId) };
  }

  function fishName(species) {
    var C = RIG.content, s = C && C.species ? C.species.filter(function (x) { return x.id === species; })[0] : null;
    if (s && s.name) return s.name;
    return species ? species.charAt(0).toUpperCase() + species.slice(1) : "";
  }

  // The first season to open in the next 30 days (a day in season whose day
  // before was not), for a plan that has a run card. Rules confirmed, a way in.
  function readyLine(o) {
    var T = RIG.trips, today = dayOf(o.today);
    if (!T || !T.plans || !T.season || !today || !T.runs) return null;
    var best = null, i, prev, cur;
    T.plans.forEach(function (p) {
      var run = T.runs[p.id];
      if (!run || p.gen || p.access) return;
      // Weekly closures (the Puyallup, Sunday to Tuesday) are masked: a Wednesday
      // reopening is not a new season.
      var open = {};
      for (var k in p) open[k] = p[k];
      open.closedDays = null;
      var on = function (d) { return !!T.season(open, d) && T.ruleOn(p, d) === "confirmed"; };
      prev = on(plus(today, 0));
      for (i = 1; i <= AHEAD; i++) {
        cur = plus(today, i);
        var now = on(cur);
        if (now && !prev) {
          if (!best || i < best.i) best = { i: i, plan: p, run: run, day: cur };
          return;
        }
        prev = now;
      }
    });
    if (!best) return null;
    var n = 0;
    (best.run.gear || []).forEach(function (g) { if (g.s === "need" || g.s === "check") n++; });
    var fish = fishName(best.plan.species), when = MON[best.day.m - 1] + " " + best.day.d;
    return {
      head: "Get ready",
      line: n ? fish + ", " + when + ": " + n + (n === 1 ? " thing" : " things") : "Next up: " + fish.toLowerCase() + ", " + when + ". You have the gear.",
      // The plan's own gear card: opens with no forecast day behind it.
      href: "#/trips/" + encodeURIComponent("~" + best.plan.id) + "/gear"
    };
  }

  // o: { today, nowHour, wx, tides, flow, win, seen, saved }
  function lines(o) {
    o = o || {};
    var src = o.wx ? o : (o.saved || null);
    return { today: todayLine(o, src), learn: learnLine(o), ready: readyLine(o) };
  }

  RIG.shop = { lines: lines, learnFirst: learnFirst };
})(typeof window !== "undefined" ? window : globalThis);
