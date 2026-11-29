// The shop's three lines, the logic only: what today holds (the hot trip),
// what to learn next, and what to get ready for. They read the planner
// (trips.js), the read (read.js), the run cards (runs.js) and the library
// (library.js, which index.html loads as the shop opens). The shop screen
// itself (the picture, the four cards, the sliding sheet) is index.html's.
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

  // when: the row's eyebrow. "Today" only over a pick for today; a pick for
  // another day is the week's best, and no pick at all is not today's either,
  // so "This week". day: the pick's day. loading: the forecast is not here
  // yet (the screen reads this, never the words, to say when it will not come).
  function todayLine(o, src) {
    var loading = { head: "Today", line: "Checking the water", href: "#/trips", when: "This week", loading: true };
    var none = { head: "Today", line: "No forecast yet", href: "#/trips", when: "This week" };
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
    if (c.none) return { head: "Today", line: c.headline, href: "#/trips", when: "This week" };
    var t = c.trip, r = null, w = winFor(o, t);
    if (T.read) {
      try {
        r = T.read({ planId: t.planId, iso: c.day.iso, from: t.from, to: t.to,
          winFrom: w ? w.winFrom : null, winTo: w ? w.winTo : null,
          wx: src.wx, tides: src.tides || {}, flow: src.flow || {}, nowHour: c.day.iso === o.today ? o.nowHour : null });
      } catch (e) { warn("the read", e); r = null; }
    }
    var line = (r && r.headline) || t.when || t.slot || c.headline, lead = "";
    // A pick for another day says its day ("Tomorrow evening", "Monday evening")
    // and which words those are (lead), so a short screen can give them way
    // before the time.
    if (c.day.iso !== o.today) {
      var day = String(c.headline || "").split(". ")[0];
      if (day) { lead = day + (line.indexOf(":") === -1 ? ": " : ", "); line = lead + line; }
    }
    return { head: titleName(t.name), line: line, href: "#/trips/" + encodeURIComponent(c.day.iso + "~" + t.planId),
      when: c.day.iso === o.today ? "Today" : "This week", day: c.day.iso, lead: lead };
  }

  function fishName(species) {
    var C = RIG.content, s = C && C.species ? C.species.filter(function (x) { return x.id === species; })[0] : null;
    if (s && s.name) return s.name;
    return species ? species.charAt(0).toUpperCase() + species.slice(1) : "";
  }

  // The first season to open today or within `ahead` days (a day in season
  // whose day before was not), for a plan that has a run card. Rules
  // confirmed, a way in. The shop's Get ready line asks for 30 days and the
  // Gear screen for a year, so the two always name the same season and the
  // same gear. o.today: the day, as YYYY-MM-DD.
  // Returns { i, plan, run, day, fish, when, n } or null; n is the run card's
  // things to get or check.
  // A gear item the phone's inventory already covers (RIG.gearOwned, set by
  // the app; none set: nothing is owned beyond the run card's own "have").
  function owned(g) {
    try { return !!(RIG.gearOwned && RIG.gearOwned(g.i || g.name)); } catch (e) { return false; }
  }
  // Every plan's next opening within `ahead` days, soonest first: each
  // { i, plan, run, day, fish, when, n } (n: things to get or check that the
  // inventory does not cover). max: how many (all when absent).
  function upcoming(o, ahead, max) {
    var T = RIG.trips, today = dayOf(o && o.today);
    if (!T || !T.plans || !T.season || !today || !T.runs) return [];
    var found = [], i, prev, cur;
    T.plans.forEach(function (p) {
      var run = T.runs[p.id];
      if (!run || p.gen || p.access) return;
      // Weekly closures (the Puyallup, Sunday to Tuesday) are masked: a Wednesday
      // reopening is not a new season.
      var open = {};
      for (var k in p) open[k] = p[k];
      open.closedDays = null;
      var on = function (d) { return !!T.season(open, d) && T.ruleOn(p, d) === "confirmed"; };
      // (the day before today seeds the scan, so a season that opens today counts)
      prev = on(plus(today, -1));
      for (i = 0; i <= ahead; i++) {
        cur = plus(today, i);
        var now = on(cur);
        if (now && !prev) { found.push({ i: i, plan: p, run: run, day: cur }); return; }
        prev = now;
      }
    });
    // (a stable sort: the same day keeps the plans' own order)
    found = found.map(function (f, k) { return { f: f, k: k }; }).sort(function (a, b) { return a.f.i - b.f.i || a.k - b.k; }).map(function (x) { return x.f; });
    if (max) found = found.slice(0, max);
    found.forEach(function (best) {
      var n = 0;
      (best.run.gear || []).forEach(function (g) { if ((g.s === "need" || g.s === "check") && !owned(g)) n++; });
      best.n = n;
      best.fish = fishName(best.plan.species);
      best.when = MON[best.day.m - 1] + " " + best.day.d;
    });
    return found;
  }
  function nextSeason(o, ahead) { return upcoming(o, ahead, 1)[0] || null; }
  function readyLine(o) {
    var best = nextSeason(o, AHEAD);
    if (!best) return null;
    var n = best.n, fish = best.fish, when = best.when;
    return {
      head: "Get ready",
      line: n ? fish + ", " + when + ": " + n + (n === 1 ? " thing" : " things") : "Next up: " + fish.toLowerCase() + ", " + when + ". You have the gear.",
      // the pieces, for the sheet's Next season and Gear rows
      fish: fish, when: when, n: n,
      // The plan's own gear card: opens with no forecast day behind it.
      href: "#/trips/" + encodeURIComponent("~" + best.plan.id) + "/gear"
    };
  }

  // One line on its own, so the shop screen can work each out under its own
  // guard (a throw in one hides only that one). which: today, learn, ready.
  // o: { today, nowHour, wx, tides, flow, win, seen, saved }
  function line(which, o) {
    o = o || {};
    if (which === "today") return todayLine(o, o.wx ? o : (o.saved || null));
    if (which === "learn") return learnLine(o);
    if (which === "ready") return readyLine(o);
    return null;
  }
  function lines(o) {
    return { today: line("today", o), learn: line("learn", o), ready: line("ready", o) };
  }

  RIG.shop = { lines: lines, line: line, learnFirst: learnFirst, nextSeason: nextSeason, upcoming: upcoming };
})(typeof window !== "undefined" ? window : globalThis);
