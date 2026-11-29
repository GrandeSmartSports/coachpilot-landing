// The shop, the first screen, in two halves. The three lines (what today
// holds, what to learn next, what to get ready for) are pure logic: they read
// the planner (trips.js), the read (read.js), the run cards (runs.js) and the
// library (library.js, which index.html loads as the shop opens). The painter
// (RIG.shop.paint, below them) draws the shop itself with its six ways in.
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
    var line = (r && r.headline) || t.when || t.slot || c.headline;
    // A pick for another day says its day ("Tomorrow evening", "Monday evening").
    if (c.day.iso !== o.today) {
      var day = String(c.headline || "").split(". ")[0];
      if (day) line = day + (line.indexOf(":") === -1 ? ": " : ", ") + line;
    }
    return { head: titleName(t.name), line: line, href: "#/trips/" + encodeURIComponent(c.day.iso + "~" + t.planId),
      when: c.day.iso === o.today ? "Today" : "This week", day: c.day.iso };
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

  // ===================== the painter ========================================
  // The shop, painted in the hand of the spot pictures (rigs/scene.js, whose
  // own small tools it borrows): filled shapes with value, nothing outlined,
  // and every fill a class that rigs/scene.css mixes out of the sky engine's
  // variables, so one drawing becomes eight. It is the room in Coach's own
  // picture (11/27), seen from the driveway in three quarters, a step left of
  // the door's middle: the real sky over the roof, the door rolled up
  // overhead on its tracks, the back wall square on with his two kayaks on
  // their racks, his rods in their floor rack, this month's calendar, the
  // corkboard and the old chest; the right wall angling toward you with the
  // pegboard and bare shelves; the floor coming toward you with the mat on it.
  // By day the light comes in the door; after dark (--lamps) the two lamps
  // and the strips under the kayaks light the room. Nothing in the drawing
  // says day or night: scene.css switches it with the sky, so a change of
  // sky needs no repaint.

  // What he owns. Only what a source says he has is drawn, and nothing drawn
  // carries a brand, a model name or a number. Each entry names its source.
  var KIT = {
    // Coach's own picture of his garage (11/27): two kayaks on the wall, a
    // darker grey one above a white one; rigs/runs.js "Kayak, PFD, anchor
    // with 150 ft rode" (s: "have").
    kayaks: 2,
    // The rods, one per rod (the same rod named two ways is one). ft is the
    // length on record; where none is, the usual for its kind (marked).
    // reel: a reel is on record for this rod. The kit is the one authority:
    // a rod with none on record is drawn bare.
    rods: [
      { id: "surf-1", kind: "surf", ft: 10.5, reel: false },     // FISHING-INVENTORY.md Rods: "Surf rod x2, heavy duty" (stated); runs.js "Your two heavy surf rods" (have). Length and reel not on record: a surf rod's usual length, no reel drawn
      { id: "river-1", kind: "spin", ft: 7.5, reel: true },      // FISHING-INVENTORY.md Rods: "Spinning rod x2, 7.5 ft river rods, 30 lb braid" (stated); runs.js "River rod, 7.5 ft, 30 lb braid" and "Your river reels carry 30 lb braid" (have)
      { id: "salmon-86", kind: "spin", ft: 8.5, reel: true },    // FISHING-INVENTORY.md Rods: the 8 ft 6 in medium fast spinning rod bought 2026-11-27, "on one of the old spinning reels"
      { id: "micro", kind: "spin", ft: 5, reel: false },         // FISHING-INVENTORY.md Rods: "Micro rod, short, light test" (stated); runs.js "your micro rod" and "Micro rod or a light spinning rod" (have). Length not on record: drawn short. No reel on record (the inventory lists every reel as a gap): none drawn
      { id: "fly-4", kind: "fly", ft: 9, reel: false },          // runs.js cutthroat at Dash Point: "Fly rod, your 4 weight" (have). Length not on record: a 4 weight's usual 9 ft. No reel on record: none drawn
      { id: "baitcaster", kind: "cast", ft: 6.5, reel: true },   // FISHING-INVENTORY.md Rods: "Baitcaster ~7.5 ft" (stated, "I think"); runs.js and content.js: the same baitcaster, 6 ft 6 in medium, its reel "spooled with 20 lb mono"
      { id: "spin-7", kind: "spin", ft: 7, reel: false },        // runs.js "7 ft medium heavy spinning, 15 lb mono" (have); content.js "What is in the garage today". Not one of the 7.5 ft river rods: another length, another line. The line is on record, no reel is: none drawn
      { id: "river-2", kind: "spin", ft: 7.5, reel: true },      // FISHING-INVENTORY.md Rods: the second of the two 7.5 ft river rods (stated); runs.js "Your river reels" (have)
      { id: "surf-2", kind: "surf", ft: 10.5, reel: false }      // FISHING-INVENTORY.md Rods: the second of the two surf rods (stated)
    ]
  };
  var RACK = 10;   // rod holes in the floor rack
  // the order they stand in it, left to right
  var RACKED = ["surf-1", "river-1", "micro", "salmon-86", "fly-4", "spin-7", "baitcaster", "river-2", "surf-2"];

  // The six things that open the app's places.
  var SPOTS = [
    { id: "kayaks", label: "Trips", href: "#/trips" },
    { id: "rods", label: "Learn", href: "#/learn" },
    { id: "board", label: "Crew", href: "#/crew" },
    { id: "pegboard", label: "Gear", href: "#/gear" },
    { id: "chest", label: "Catches", href: "#/catches" },
    { id: "calendar", label: "Seasons", href: "#/learn/guides/year" }
  ];

  // The scene painter's own small tools (rigs/scene.js shares them as
  // RIG.water.tools), so the shop is drawn in the same hand and never
  // drifts from it. Borrowed when the shop is painted: the lines need none.
  var rnd, n1, poly, smooth, clamp, conifer;
  function borrow() {
    var t = RIG.water && RIG.water.tools;
    if (!t) throw new Error("the scene painter (rigs/scene.js) is not loaded");
    rnd = t.rnd; n1 = t.n; poly = t.poly; smooth = t.smooth; clamp = t.clamp; conifer = t.conifer;
  }
  function P(cls, d, extra) { return '<path class="' + cls + '" d="' + d + '"' + (extra || "") + "/>"; }
  function R(cls, x, y, w, h, extra) { return '<rect class="' + cls + '" x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(w) + '" height="' + n1(h) + '"' + (extra || "") + "/>"; }
  function E(cls, cx, cy, rx, ry, extra) { return '<ellipse class="' + cls + '" cx="' + n1(cx) + '" cy="' + n1(cy) + '" rx="' + n1(rx) + '" ry="' + n1(ry) + '"' + (extra || "") + "/>"; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function k3(v) { return Math.round(v * 1000) / 1000; }

  // ---- the room in three quarters ----
  // One-point perspective with the eye left of the door's middle: the back
  // wall square on, and the right wall, the floor and the door's underside
  // running toward the eye. A point in the room is (x, y, d): x across the
  // back wall from its left and y up it (negative, the picture's own way),
  // both in wall units, and d its depth, 0 at the back wall and 1 at the door.
  function roomOf(g) {
    var q = 1 - 1 / g.K;
    g.s = function (d) { return 1 / (1 - (d || 0) * q); };
    g.pt = function (x, y, d) { var k = g.s(d); return [g.vx + k * (g.bl + x * g.sc - g.vx), g.vy + k * (g.bb + y * g.sc - g.vy)]; };
    // a plane square on at depth d (the back wall, the chest's front): wall units to the picture
    g.plane = function (d) {
      var k = g.s(d), a = k3(k * g.sc);
      return ' transform="matrix(' + a + " 0 0 " + a + " " + k3(g.vx + k * (g.bl - g.vx)) + " " + k3(g.vy + k * (g.bb - g.vy)) + ')"';
    };
    // the depth on the right wall that stands at picture x
    g.dAt = function (x) { var k = (x - g.vx) / (g.bl + g.wd * g.sc - g.vx); return (1 - 1 / k) / q; };
    g.quad = function (a) { return poly(a.map(function (p) { return g.pt(p[0], p[1], p[2]); })); };
    return g;
  }

  // ---- the parts on the back wall, in wall units ----
  // A kayak on its wall rack, side on and a little above you: the hull's
  // side, its belly darker below the chine, the gunwale catching the light,
  // the long sheen on its shoulder, the seat back over it, the bow sweeping
  // up at the right. y is the gunwale amidships, d the hull's depth there.
  // Returns the drawing and where its keel runs (for the rack's arms).
  function kayak(x0, x1, y, d, grey, seat) {
    var L = x1 - x0, top = [], keel = [], chine = [], i, N = 26;
    for (i = 0; i <= N; i++) {
      var u = i / N, x = x0 + L * u;
      var up = Math.pow(Math.max(0, (u - 0.72) / 0.28), 2.2) * d * 0.36 + Math.pow(Math.max(0, (0.14 - u) / 0.14), 2) * d * 0.18;
      var dep = d * (1 - Math.pow(Math.abs(2 * u - 1), 3.2) * 0.72);
      top.push([x, y - up]);
      keel.push([x, y + dep - up * 0.55]);
      chine.push([x, y + dep * 0.46 - up * 0.5]);
    }
    var bow = [x1 + d * 0.26, y - d * 0.6], stern = [x0 - d * 0.07, y + d * 0.1];
    var hull = top.concat([bow], keel.slice().reverse(), [stern]);
    var belly = chine.concat([bow], keel.slice().reverse());
    var lip = top.concat([bow]).concat(top.slice().reverse().map(function (p) { return [p[0], p[1] + d * 0.12]; }));
    var sheen = [], k;
    for (k = 3; k <= N - 5; k++) sheen.push([top[k][0], top[k][1] + d * 0.24]);
    for (k = N - 5; k >= 3; k--) sheen.push([top[k][0], top[k][1] + d * (0.3 + 0.05 * Math.sin(k))]);
    var c = grey ? "sh-k1" : "sh-k2";
    var sx = x0 + L * seat, sb = [[sx - 9, y + 0.5], [sx - 11, y - d * 0.36], [sx - 9.4, y - d * 0.46], [sx + 2.4, y - d * 0.42], [sx + 5, y + 0.5]];
    var html = '<g data-kayak="' + (grey ? "grey" : "white") + '">' +
      // its soft shadow on the wall (which way it falls is the sky's: scene.css)
      P("sh-cast", smooth(hull), ' filter="url(#sh-b3)"') +
      P("sh-seatb", poly(sb)) + P(c, smooth(hull)) + P("sh-hullsh", smooth(hull), ' fill="url(#sh-hullfall)"') + P("sh-propf", smooth(belly)) + P("sh-klit", smooth(sheen)) + P("sh-propl", smooth(lip)) +
      // a carry handle at the bow, the hatch behind the seat, a rod holder
      P("sh-seat", poly([[x1 - d * 0.52, y - d * 0.44], [x1 - d * 0.12, y - d * 0.54], [x1 - d * 0.1, y - d * 0.42], [x1 - d * 0.5, y - d * 0.33]])) +
      R("sh-seat", x0 + 4, y + d * 0.08, d * 0.34, d * 0.1, ' rx=".6"') + E("sh-seat", sx - L * 0.13, y + d * 0.06, 1.7, 1) + "</g>";
    return { html: html, keel: function (u) { return keel[Math.round(clamp(u, 0, 1) * N)][1]; } };
  }
  // a wall rack's arm under a hull: the plate on the wall, the arm, its pad,
  // and the pad's dark line where the hull sits on it
  function bracket(x, y0, y1) {
    return R("sh-iron", x - 1.7, y0 - 2, 3.4, y1 - y0 + 4, ' rx=".6"') + R("sh-ironlit", x - 1.7, y0 - 2, 0.9, y1 - y0 + 4) +
      P("sh-iron", poly([[x - 1.4, y0 + 1.2], [x + 7, y0 - 3.4], [x + 8, y0 - 1.5], [x + 1.4, y0 + 4.6]])) +
      R("sh-pad", x - 4.6, y0 - 3.6, 12.6, 2.6, ' rx="1"') + R("sh-touch", x - 4, y0 - 4.2, 11.4, 1, ' rx=".5"');
  }
  // A spinning reel on a standing rod: the stem out to the side, the body,
  // the spool on top of it toward the tip, the crank and its knob. m is the
  // reel seat, o the side it hangs to (into the rack, never over the wall).
  function spinner(m, o) {
    var x = m[0], y = m[1], bx = x + o * 7.4;
    return '<g class="sh-reels">' + R("sh-reel", x - 1.7, y - 5.4, 3.4, 10.8, ' rx="1"') +
      P("sh-reel", poly([[x, y - 2.4], [x + o * 5.4, y - 0.8], [x + o * 5.4, y + 1.8], [x, y + 2.4]])) +
      E("sh-reel", bx, y + 3.2, 4.8, 6.2) + E("sh-reellit", bx - o * 2, y + 2.2, 1.5, 3.6) +
      R("sh-reel", bx - 4.8, y - 10.4, 9.6, 8, ' rx="2"') + R("sh-spool", bx - 4, y - 9.4, 8, 3.8, ' rx="1.5"') + R("sh-reel", bx - 5.6, y - 3.4, 11.2, 2.2, ' rx="1"') +
      P("sh-reel", poly([[bx + o * 2.6, y + 6], [bx + o * 5.6, y + 10.6], [bx + o * 4.2, y + 11.8], [bx + o * 1.2, y + 8]])) + E("sh-reel", bx + o * 5.2, y + 12.2, 2.5, 2.2) +
      "</g>";
  }
  // A baitcaster sits on the rod: its round body with the side plate lit,
  // the crank out to its left with its two knobs.
  function caster(m) {
    var x = m[0], y = m[1];
    return '<g class="sh-reels">' + E("sh-reel", x, y, 6.6, 8.4) + E("sh-spool", x + 0.8, y - 0.6, 4.4, 5.6) + E("sh-reel", x + 0.8, y - 0.6, 1.5, 1.5) + E("sh-reellit", x + 3, y - 3.2, 1.7, 2.5) +
      P("sh-reel", poly([[x - 5.2, y + 0.4], [x - 12.6, y - 1.2], [x - 12.6, y + 1.8], [x - 5.2, y + 3.2]])) +
      E("sh-reel", x - 13.2, y - 3.4, 2.6, 2.1) + E("sh-reel", x - 13.2, y + 4.2, 2.6, 2.1) + "</g>";
  }
  // One rod standing in the rack: the blank tapering to the tip with its lit
  // side, the cork, the reel seat, a few guides, and its reel only where the
  // kit records one.
  function rod(x, rodIn, lean, side, lift) {
    var len = rodIn.ft * 22, k = rodIn.kind, sy = Math.round(len * 0.2 + (lift || 0));
    var w0 = k === "surf" ? 3.2 : k === "fly" ? 2 : 2.5, w1 = k === "fly" ? 0.45 : 0.7;
    function at(u) { return [x + lean * u, -len * u]; }
    function blank(u0, u1, a, b, dx) { var p0 = at(u0), p1 = at(u1); dx = dx || 0; return poly([[p0[0] - a / 2 + dx, p0[1]], [p1[0] - b / 2 + dx, p1[1]], [p1[0] + b / 2 + dx, p1[1]], [p0[0] + a / 2 + dx, p0[1]]]); }
    var ug = function (dy) { return dy / len; }, gw = w0 + 1.9, s = P("sh-blank", blank(0, 1, w0, w1)) + P("sh-bllit", blank(0.08, 0.94, w0 * 0.32, w1 * 0.4, -w0 * 0.22));
    if (k === "fly") s += P("sh-cork", blank(ug(6), ug(30), gw, gw - 0.5));
    else if (k === "surf") s += P("sh-cork", blank(ug(4), ug(44), gw, gw)) + P("sh-iron", blank(ug(44), ug(57), w0 + 1.2, w0 + 1.2)) + P("sh-cork", blank(ug(57), ug(70), gw, gw - 0.3));
    else s += P("sh-cork", blank(ug(3), ug(sy - 5), gw, gw)) + P("sh-iron", blank(ug(sy - 5), ug(sy + 5), w0 + 1.1, w0 + 1.1)) + P("sh-cork", blank(ug(sy + 5), ug(sy + 15), gw, gw - 0.3));
    // the guides: small dark knots up the blank, closer toward the tip
    for (var i = 1; i <= 5; i++) { var g = at(0.3 + 0.62 * (1 - Math.pow(1 - i / 5.6, 1.6))); s += E("sh-blank", g[0], g[1], 1.3 - i * 0.12, 0.7); }
    if (rodIn.reel) s += k === "cast" ? caster(at(ug(sy))) : spinner(at(ug(sy)), side);
    return '<g data-rod="' + esc(rodIn.id) + '">' + s + "</g>";
  }
  // This month on the wall: a picture of the water at the top, the month on
  // its band, the days as squares, today in gold, the days gone darker.
  // cx, yb: its middle and its foot.
  function calendar(day, cx, yb) {
    var y = day.y, m = day.m, d = day.d, first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), len = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var W = 58, Hh = 72, x0 = cx - W / 2, y0 = yb - Hh, cw = 6.2, ch = 3.7, gx = 1.1, gy = 1, gl = cx - (7 * cw + 6 * gx) / 2, gt = y0 + 38, cells = "", r = rnd(5);
    for (var i = 1; i <= len; i++) {
      var p = first + i - 1, ccx = gl + (p % 7) * (cw + gx), ccy = gt + Math.floor(p / 7) * (ch + gy);
      cells += R(i === d ? "sh-caltoday" : i < d ? "sh-calpast" : "sh-calday", ccx, ccy, cw, ch, ' rx=".6"' + (i === d ? " data-today" : ""));
    }
    var hill = [[x0 + 3, y0 + 14]], hx = x0 + 3;
    while (hx < x0 + W - 3) { hx += 2 + r() * 3; hill.push([Math.min(hx, x0 + W - 3), y0 + 7 + r() * 4 + (hx > x0 + 30 ? -2 : 1)]); }
    hill.push([x0 + W - 3, y0 + 14]);
    return '<g data-prop="calendar">' + R("sh-cast", x0, y0, W, Hh, ' rx="1.4" filter="url(#sh-b3)"') + R("sh-touch", x0 + 0.6, y0 + 0.8, W, Hh, ' rx="1.4"') +
      R("sh-paper", x0, y0, W, Hh, ' rx="1.4"') + R("sh-calsky", x0 + 3, y0 + 3, W - 6, 13, ' rx=".8"') + P("sh-calhill", poly(hill)) + R("sh-calwater", x0 + 3, y0 + 14, W - 6, 2.4) +
      R("sh-calband", x0, y0 + 18, W, 17) +
      '<text class="sh-caltext" x="' + n1(cx) + '" y="' + n1(y0 + 32) + '" text-anchor="middle">' + ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][m - 1] + "</text>" +
      cells + R("sh-propl", x0, y0, W, 1, ' rx=".5"') + R("sh-propf", x0 + W - 1.4, y0 + 1, 1.4, Hh - 1) + R("sh-propf", x0, yb - 1.6, W, 1.6) +
      E("sh-nail", cx, y0 - 2.6, 1.4, 1.4) + "</g>";
  }
  // The corkboard, and on it the crew's next trip as a pinned card (its day),
  // or a pin with nothing on it. cx, yb: its middle and its foot.
  function board(pin, cx, yb) {
    var W = 88, Hh = 62, x0 = cx - W / 2, y0 = yb - Hh, r = rnd(19), s = "", i;
    s += R("sh-cast", x0, y0, W, Hh, ' filter="url(#sh-b3)"') + R("sh-touch", x0 + 0.7, y0 + 0.9, W, Hh, ' rx="1.5"') +
      R("sh-frame", x0, y0, W, Hh, ' rx="1.5"') + R("sh-propl", x0, y0, W, 1.3, ' rx=".6"') + R("sh-propf", x0 + 1.5, yb - 1.8, W - 1.5, 1.8) + R("sh-propf", x0 + W - 1.8, y0 + 1.3, 1.8, Hh - 1.3) +
      R("sh-corkb", x0 + 3.4, y0 + 3.4, W - 6.8, Hh - 6.8) + R("sh-speck", x0 + 3.4, y0 + 3.4, W - 6.8, Hh - 6.8, ' fill="url(#sh-specks)"') +
      R("sh-corksh", x0 + 3.4, y0 + 3.4, W - 6.8, 2.2);
    // old pin holes: the board has been used
    for (i = 0; i < 10; i++) s += E("sh-hole", x0 + 8 + r() * (W - 16), y0 + 8 + r() * (Hh - 16), 0.5, 0.5);
    var pcx = x0 + W * 0.42, pcy = y0 + 6;
    if (pin) {
      s += '<g data-pin-card="' + esc(pin.id || "") + '" transform="rotate(-4 ' + n1(pcx) + " " + n1(pcy + 20) + ')">' +
        R("sh-cast", pcx - 19, pcy, 38, 46, ' filter="url(#sh-b1)"') + R("sh-paper", pcx - 19, pcy, 38, 46, ' rx="1.2"') +
        R("sh-pinband", pcx - 19, pcy, 38, 16, ' rx="1.2"') + R("sh-pinband", pcx - 19, pcy + 8, 38, 8) +
        '<text class="sh-pindow" x="' + n1(pcx) + '" y="' + n1(pcy + 12.6) + '" text-anchor="middle">' + esc(String(pin.dow || "").toUpperCase()) + "</text>" +
        '<text class="sh-pinday" x="' + n1(pcx) + '" y="' + n1(pcy + 40.4) + '" text-anchor="middle">' + esc(String(pin.day || "")) + "</text>" + "</g>" +
        '<g data-pin="card">' + E("sh-pin", pcx + 0.4, pcy + 1.6, 2.5, 2.5) + E("sh-pinlit", pcx - 0.4, pcy + 0.8, 0.9, 0.8) + "</g>";
    } else {
      s += '<g data-pin="empty">' + E("sh-touch", pcx + 2, pcy + 22, 2.6, 1.6) + E("sh-pin", pcx, pcy + 20, 2.5, 2.5) + E("sh-pinlit", pcx - 0.8, pcy + 19.2, 0.9, 0.8) + "</g>";
    }
    return '<g data-prop="board">' + s + "</g>";
  }

  // ---- the parts on the right wall, in the picture's own units ----
  // The pegboard on the right wall, between depths d0 and d1: its wooden
  // frame, the board with its holes, and its empty hooks, three along and
  // four down, each sticking out into the room. The lures he owns hang from
  // these hooks once the app knows them; hooks lists where each hook's tip
  // is and how big a thing hanging there is drawn.
  function pegboard(g, d0, d1) {
    var X = g.wd, yt = -196, yb = -92, s = "", hooks = [], i, j;
    var fr = g.quad([[X, yt - 4, d0 - 0.02], [X, yt - 4, d1 + 0.02], [X, yb + 4, d1 + 0.02], [X, yb + 4, d0 - 0.02]]);
    s += P("sh-cast", fr, ' filter="url(#sh-b3)"') + P("sh-touch", g.quad([[X, yt - 2.6, d0 - 0.018], [X, yt - 2.6, d1 + 0.024], [X, yb + 5.4, d1 + 0.024], [X, yb + 5.4, d0 - 0.018]]));
    s += P("sh-pegf", fr) + P("sh-propl", g.quad([[X, yt - 4, d0 - 0.02], [X, yt - 4, d1 + 0.02], [X, yt - 2.6, d1 + 0.02], [X, yt - 2.6, d0 - 0.02]]));
    s += P("sh-peg", g.quad([[X, yt, d0], [X, yt, d1], [X, yb, d1], [X, yb, d0]]));
    s += P("sh-propf", g.quad([[X, yb - 3, d0], [X, yb - 3, d1], [X, yb, d1], [X, yb, d0]]));
    // the holes, in rows and columns on the board
    var cols = 13, rows = 16, holes = "";
    for (i = 0; i < cols; i++) for (j = 0; j < rows; j++) {
      var d = d0 + (d1 - d0) * (i + 0.5) / cols, y = yt + (yb - yt) * (j + 0.5) / rows, p = g.pt(X, y, d), m = g.s(d) * g.sc;
      holes += E("sh-pegdot", p[0], p[1], 0.42 * m, 0.7 * m);
    }
    s += '<g class="sh-pegholes">' + holes + "</g>";
    for (j = 0; j < 4; j++) for (i = 0; i < 3; i++) {
      var hd = d0 + (d1 - d0) * (0.2 + 0.3 * i), hy = yt + 14 + j * 24, b = g.pt(X, hy, hd), a = g.pt(X - 10, hy, hd), mm = g.s(hd) * g.sc, t = [a[0] - 0.4 * mm, a[1] - 2.6 * mm];
      hooks.push({ x: a[0], y: a[1], k: mm });
      s += E("sh-hookb", b[0], b[1], 0.7 * mm, 1.3 * mm) + '<path class="sh-hook" data-hook="' + n1(a[0]) + "," + n1(a[1]) + "," + k3(mm) + '" d="' + poly([[b[0], b[1] - 0.6 * mm], [a[0] + 0.3 * mm, a[1] - 0.6 * mm], [t[0] + 0.5 * mm, t[1]], [t[0] - 0.5 * mm, t[1]], [a[0] - 0.7 * mm, a[1] + 0.6 * mm], [b[0], b[1] + 0.6 * mm]]) + '"/>';
    }
    return { html: '<g data-prop="pegboard">' + s + "</g>", hooks: hooks };
  }
  // Bare shelves standing against the right wall from depth d0 to the door:
  // their posts and four boards with nothing on them.
  function shelves(g, d0, d1) {
    var X = g.wd, dx = 34, s = "", ys = [-30, -88, -146, -204];
    [d0, d1].forEach(function (d) {
      s += P("sh-post", g.quad([[X - dx, 0, d], [X - dx, -232, d], [X - dx, -232, d + 0.012], [X - dx, 0, d + 0.012]]));
    });
    ys.forEach(function (y) {
      s += P("sh-shelf", g.quad([[X, y, d0], [X, y, d1], [X - dx, y, d1], [X - dx, y, d0]])) +
        P("sh-shelfe", g.quad([[X - dx, y, d0], [X - dx, y, d1], [X - dx, y + 3, d1], [X - dx, y + 3, d0]])) +
        P("sh-touch", g.quad([[X, y + 3, d0], [X, y + 3, d1], [X, y + 9, d1], [X, y + 9, d0]]));
    });
    return '<g class="sh-shelves">' + s + "</g>";
  }
  // A wall lamp: its plate and arm, the shade, the bulb (lit after dark).
  // At (x, y) in the units it is drawn in, k its size, o which way its arm
  // reaches (1 out from the back wall, -1 out from the right wall).
  function sconce(x, y, k, o) {
    return R("sh-iron", x - 2.4 * k, y - 2 * k, 4.8 * k, 9 * k, ' rx="' + n1(k) + '"') +
      P("sh-iron", poly([[x - 0.8 * k, y], [x + 0.8 * k + (o < 0 ? -6 * k : 0), y + 0.6 * k], [x + 0.8 * k + (o < 0 ? -6 * k : 0), y + 7 * k], [x - 0.8 * k + (o < 0 ? -6 * k : 0), y + 7 * k]])) +
      P("sh-shade", poly([[x - 7.8 * k + (o < 0 ? -6 * k : 0), y + 13 * k], [x - 3.8 * k + (o < 0 ? -6 * k : 0), y + 5.4 * k], [x + 3.8 * k + (o < 0 ? -6 * k : 0), y + 5.4 * k], [x + 7.8 * k + (o < 0 ? -6 * k : 0), y + 13 * k]])) +
      P("sh-shadelit", poly([[x - 7.8 * k + (o < 0 ? -6 * k : 0), y + 13 * k], [x - 3.8 * k + (o < 0 ? -6 * k : 0), y + 5.4 * k], [x - 2.4 * k + (o < 0 ? -6 * k : 0), y + 5.4 * k], [x - 5.6 * k + (o < 0 ? -6 * k : 0), y + 13 * k]])) +
      E("sh-bulb", x + (o < 0 ? -6 * k : 0), y + 13.2 * k, 4.8 * k, 1.9 * k);
  }

  // ---- on the floor: the chest, the rack, the mat ----
  // The old chest against the back wall, seen from a little above and to its
  // left: its top (left clear: the newest catch will lie there), its left
  // end with a handle, the front with its lid, straps, iron corners, the
  // brass latch and worn edges. x0, x1 across, h tall, dc deep.
  function chest(g, x0, x1, h, dc) {
    var r = rnd(31), s = "", f = g.plane(dc), w = x1 - x0, i;
    // the soft shadow it throws (scene.css turns it with the light) and the dark line where it meets the floor
    s += P("sh-cast", g.quad([[x0, -h, 0], [x1, -h, 0], [x1, 0, dc], [x0, 0, dc]]), ' filter="url(#sh-b3)"');
    s += P("sh-touch", g.quad([[x0 - 2, 0, dc - 0.01], [x1 + 2, 0, dc - 0.01], [x1 + 4, 0, dc + 0.028], [x0 - 1, 0, dc + 0.028]]));
    s += P("sh-chside", g.quad([[x0, 0, 0], [x0, -h, 0], [x0, -h, dc], [x0, 0, dc]]));
    s += P("sh-iron", g.quad([[x0, -h * 0.62, dc * 0.3], [x0, -h * 0.62, dc * 0.7], [x0, -h * 0.5, dc * 0.7], [x0, -h * 0.5, dc * 0.3]]));
    s += P("sh-chtop", g.quad([[x0, -h, 0], [x1, -h, 0], [x1, -h, dc], [x0, -h, dc]]));
    [[w * 0.19, w * 0.25], [w * 0.75, w * 0.81]].forEach(function (b) {
      s += P("sh-strap", g.quad([[x0 + b[0], -h, 0], [x0 + b[1], -h, 0], [x0 + b[1], -h, dc], [x0 + b[0], -h, dc]]));
    });
    // the front, square on at its own depth
    var fr = R("sh-chest", x0, -h, w, h) + R("sh-chlid", x0, -h, w, 12) + R("sh-chdark", x0, -h + 12, w, 2.4);
    for (i = 0; i < 4; i++) fr += R("sh-grain", x0 + 1, -h + 19 + i * 8 + (r() - 0.5) * 2, w - 2, 0.7);
    [[w * 0.19, w * 0.25], [w * 0.75, w * 0.81]].forEach(function (b) { fr += R("sh-strap", x0 + b[0], -h, b[1] - b[0], h); });
    [[x0, -h, 1, 1], [x1, -h, -1, 1], [x0, 0, 1, -1], [x1, 0, -1, -1]].forEach(function (c) {
      var x = c[0], y = c[1], dx = c[2], dy = c[3];
      fr += P("sh-iron", poly([[x, y], [x + dx * 9, y], [x + dx * 9, y + dy * 3], [x + dx * 3, y + dy * 3], [x + dx * 3, y + dy * 9], [x, y + dy * 9]]));
    });
    fr += R("sh-latch", x0 + w / 2 - 5.5, -h + 7, 11, 13, ' rx="1"') + R("sh-chdark", x0 + w / 2 - 1.8, -h + 14, 3.6, 3.6, ' rx=".8"');
    for (i = 0; i < 7; i++) { var wx = x0 + 6 + r() * (w - 14); fr += R("sh-scuff", wx, -h + 11.4 + r() * 1.2, 3 + r() * 9, 0.9 + r() * 0.6, ' rx=".4"'); }
    // the light on its top front edge, the shade low on the front and down its right end
    fr += R("sh-propl", x0, -h, w, 1.1) + R("sh-propf", x0, -9, w, 9, ' fill="url(#sh-foot)"') + R("sh-propf", x1 - 3, -h, 3, h);
    s += "<g" + f + ">" + fr + "</g>";
    return '<g data-prop="chest">' + s + "</g>";
  }
  // The rods' floor rack: a wooden foot with its holes, a bar on the wall
  // with a clip for each rod, the rods standing between them.
  function rack(g, rods) {
    var x0 = 16, x1 = 80, h = 12, dr = 0.05, s = "", i, rr = rnd(41), gap = (x1 - x0 - 8) / Math.max(1, RACK);
    // (the rods are thin: the soft shadow on the wall is the foot's and the reels', low down)
    s += P("sh-cast", g.quad([[x0, -46, 0], [x1, -46, 0], [x1, 0, dr], [x0, 0, dr]]), ' filter="url(#sh-b3)"');
    s += P("sh-touch", g.quad([[x0 - 2, 0, dr - 0.01], [x1 + 2, 0, dr - 0.01], [x1 + 3, 0, dr + 0.03], [x0 - 1, 0, dr + 0.03]]));
    // the bar on the wall and its clips
    var bar = R("sh-cast", x0 - 2, -122, x1 - x0 + 4, 9, ' filter="url(#sh-b1)"') + R("sh-rack", x0 - 2, -124, x1 - x0 + 4, 8, ' rx="1"') + R("sh-propl", x0 - 2, -124, x1 - x0 + 4, 1.1);
    var rodsSvg = "", clips = "";
    // stood so a bare rod stands between reels, each reel at its own height
    rods = rods.slice().sort(function (a, b) { return RACKED.indexOf(a.id) - RACKED.indexOf(b.id); });
    var nth = 0;
    rods.forEach(function (x, k) {
      var cx = x0 + 4 + gap * (k + 0.5) + (rr() - 0.5) * 1.2, lean = (rr() - 0.5) * 5 + (cx - (x0 + x1) / 2) * 0.1;
      rodsSvg += rod(cx, x, lean, 1, x.reel ? [0, 20, 8, 22][nth++ % 4] : 0);
      clips += R("sh-iron", cx + lean * (120 / (x.ft * 22)) - 2.4, -121.6, 4.8, 2.6, ' rx=".6"');
    });
    s += "<g" + g.plane(0.004) + ">" + bar + "</g>";
    s += P("sh-racktop", g.quad([[x0, -h, 0.004], [x1, -h, 0.004], [x1, -h, dr], [x0, -h, dr]]));
    for (i = 0; i < RACK; i++) { var hp = g.pt(x0 + 4 + gap * (i + 0.5), -h, dr * 0.55), hk = g.s(dr * 0.55) * g.sc; s += E("sh-rackhole", hp[0], hp[1], 2.4 * hk, 0.9 * hk); }
    s += "<g" + g.plane(0.03) + ">" + rodsSvg + clips + "</g>";
    s += "<g" + g.plane(dr) + ">" + R("sh-rack", x0, -h, x1 - x0, h, ' rx="1"') + R("sh-propl", x0, -h, x1 - x0, 1) + R("sh-propf", x0, -3.4, x1 - x0, 3.4) + "</g>";
    s += P("sh-chside", g.quad([[x0, 0, 0.004], [x0, -h, 0.004], [x0, -h, dr], [x0, 0, dr]]));
    return s;
  }

  // A spot: its painted things in a link to its place, on grounds a thumb
  // can find: one round the thing itself and one under its plate, each its
  // own (never the box round both, which would lie over a neighbour).
  // hits: [x0, y0, x1, y1] boxes in picture units.
  function spotHtml(spot, inner, hits, glow, attr) {
    var ground = hits.map(function (h) { return R("sh-hit", h[0], h[1], h[2] - h[0], h[3] - h[1]); }).join("");
    return '<a href="' + spot.href + '" xlink:href="' + spot.href + '" tabindex="-1"' + (glow === spot.id ? " data-glow" : "") + ">" +
      '<g data-spot="' + spot.id + '"' + (attr || "") + ">" + ground + inner + "</g></a>";
  }
  // A ragged treeline: a canopy of teeth, each its own height, now and then
  // a taller top. Far off, so no single tree is drawn out.
  function treeline(r, x0, x1, base, h) {
    var pts = [[x0, base + 2]], x = x0;
    while (x < x1) {
      var c = h * (0.45 + 0.55 * r()) * (r() < 0.1 ? 1.45 : 1), dx = 2.2 + r() * 3.4;
      pts.push([x, base - c], [x + dx * (0.35 + r() * 0.3), base - c * (0.45 + r() * 0.3)]);
      x += dx;
    }
    pts.push([x1, base + 2]);
    return poly(pts);
  }
  function box(pts) {
    var b = [1e9, 1e9, -1e9, -1e9];
    pts.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); });
    return b;
  }
  function join(a, b, pad) { return [Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[2], b[2]) + pad, Math.max(a[3], b[3]) + pad]; }

  // paint(el, { owned: { kayaks, rods }, glow, today: "YYYY-MM-DD", pin: { id, dow, day } | null, top, going })
  // Draws one SVG with the six spots, and a label by each, into el, fitted
  // to el's own shape. top: where the dock's foot is, in CSS pixels from the
  // top of el (the dock floats on the sky); a band of sky always shows
  // under it. Day or night is not asked: scene.css lights the room by the sky.
  // going: the cards in the trip in progress (0 or none: no trip). The trip
  // says so in a few words on that band of sky, a way to Hot Trips, where
  // its bar and Field mode are; nothing covers the lines under the picture.
  function paint(el, o) {
    if (!el) return;
    borrow();
    o = o || {};
    var owned = o.owned || {}, nK = owned.kayaks == null ? KIT.kayaks : owned.kayaks, nR = owned.rods == null ? KIT.rods.length : owned.rods;
    var pw = el.clientWidth || 0, ph = el.clientHeight || 0;
    var H = pw > 0 && ph > 0 ? Math.max(380, Math.round((390 * ph) / pw)) : 652, u = pw > 0 ? 390 / pw : 1;
    var today = dayOf(o.today) || (function () { var t = new Date(); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() }; })();
    var r = rnd(7), s = "", i;

    // ---- where things stand. The sky: from the top to the eave, at least
    // 50 CSS px of it under the dock, more on a taller screen. Then the
    // header over the door, one dark band. Then the door's opening, and the
    // room inside it as deep as the screen leaves room for: the labels keep
    // their size, so a short screen gets a shallower room (K, how much
    // nearer the door is than the back wall: 1.3 to 2.12). The eye is low,
    // so the door overhead runs back over most of the room ----
    var top = (o.top > 0 ? o.top : 70) * u;
    var skyB = top + (50 + clamp((H / u - 490) * 0.2, 0, 32)) * u;
    var OT = skyB + 26 * u, OB = H - 50 * u, OL = 14, span = OB - OT;
    var g = { K: clamp(span / (168 * u), 1.3, 2.12), vx: 62 };
    g.sc = span / g.K / 280;
    // (a shallow room on a short screen keeps its eye a little higher, so
    // the floor still has room for the two tags hung over it)
    g.vy = OT + (0.6 - 0.14 * clamp((2.12 - g.K) / 0.82, 0, 1)) * span;
    g.bb = g.vy + (OT - g.vy) / g.K + 280 * g.sc;
    g.bl = g.vx + (OL - g.vx) / g.K;
    // a label's size in wall units: 22 CSS px tall, its width by its letters
    var lh = (22 * u) / g.sc, lwOf = function (t) { return ((16 + 7.6 * t.length) * u) / g.sc; }, cssW = function (v) { return (v * u) / g.sc; };
    // across the back wall: the rack, the calendar with its plate centred
    // under it, the kayaks' plate, the corkboard with its plate under it. A
    // plate keeps its size on every screen and the wall's things do not, so
    // each stands clear of the one before it in real pixels: the Seasons
    // plate clear of the rack, the kayaks' plate clear of the calendar's
    // thumb-sized tap ground (23 px each side of it), the corkboard clear of
    // the kayaks' plate. The wall is wide enough for them, its right corner
    // leaving the right wall in view.
    var seasW = lwOf("Seasons"), tripsW = lwOf("Trips"), crewW = lwOf("Crew");
    var calX = Math.max(134, 92 + cssW(6) + Math.max(29, seasW / 2));
    var tripsL = calX + Math.max(29 + cssW(2), cssW(23)) + cssW(5);
    var boardX = tripsL + tripsW + cssW(5) + 44;
    g.wd = Math.max((390 - 95 * u - g.bl) / g.sc, boardX + Math.max(56, crewW / 2 + cssW(4)), 330);
    roomOf(g);
    var WD = g.wd, BR = g.bl + WD * g.sc, OR = g.pt(WD, 0, 1)[0], pt = g.pt;
    // up the back wall: the chest on the floor, the labels over it, the
    // calendar and the corkboard, the kayaks' label under the white kayak
    // (between those two), the white kayak and the grey one over it. A short
    // screen brings the two kayaks closer rather than lift one into the ceiling.
    var chH = 46, yb2 = -chH - lh - 14, yW = Math.min(yb2 - 72 - 34, yb2 - 37 - lh);
    var yG = Math.max(yW - clamp(yW + 253, 44, 58), -253);
    var kc = (104 + WD - 14) / 2, kh = Math.min(132, (WD - 118) / 2), chX = (96 + WD) / 2, chW = 124;
    // the pegboard on the right wall, from its corner toward you
    var px0 = BR + 6 * u, px1 = Math.min(BR + 76 * u, 388), d0 = g.dAt(px0), d1 = g.dAt(px1), dm = (d0 + d1) / 2;
    // the door rolled up runs back over the ceiling to depth dEnd
    var sp = {}, lab = {}, hit = {}, dEnd = 0.3;
    SPOTS.forEach(function (x) { sp[x.id] = x; });

    // ---- defs: the sky, the lights, the light by day, the board's specks ----
    var lampStops = function (a, b) { return '<stop offset="0" style="stop-color:var(--lampc);stop-opacity:' + a + '"/><stop offset=".45" style="stop-color:var(--lampc);stop-opacity:' + b + '"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/>'; };
    var defs = "<defs>" +
      '<linearGradient id="sh-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + n1(skyB) + '"><stop offset="0" style="stop-color:var(--sky1)"/><stop offset=".7" style="stop-color:color-mix(in oklab,var(--sky1) 62%,var(--hz))"/><stop offset="1" style="stop-color:var(--hz)"/></linearGradient>' +
      '<radialGradient id="sh-glow"><stop offset="0" style="stop-color:var(--glowc);stop-opacity:1"/><stop offset=".28" style="stop-color:var(--glowc);stop-opacity:.5"/><stop offset="1" style="stop-color:var(--glowc);stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="sh-lamp">' + lampStops("1", ".42") + "</radialGradient>" +
      // a lamp's light falling down the wall: brightest just under it
      '<radialGradient id="sh-cone" cx=".5" cy=".5" r=".5" fx=".5" fy=".12">' + lampStops(".95", ".4") + "</radialGradient>" +
      // a strip's light down the wall under its kayak
      '<radialGradient id="sh-under" cx=".5" cy=".5" r=".5" fx=".5" fy=".04">' + lampStops("1", ".55") + "</radialGradient>" +
      // a hull's volume: its shoulder in the light, its belly turning away into shade
      '<linearGradient id="sh-hullfall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--lum);stop-opacity:.34"/><stop offset=".38" style="stop-color:var(--lum);stop-opacity:0"/><stop offset=".62" style="stop-color:var(--shade);stop-opacity:.08"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.5"/></linearGradient>' +
      // and up onto the belly of the hull over it: brightest at its foot
      '<radialGradient id="sh-up" cx=".5" cy=".5" r=".5" fx=".5" fy=".96">' + lampStops(".85", ".3") + "</radialGradient>" +
      // right under a strip the wall is nearly white with its light
      '<radialGradient id="sh-hot" cx=".5" cy=".5" r=".5" fx=".5" fy=".1"><stop offset="0" style="stop-color:color-mix(in oklab,var(--lampc) 55%,var(--lum));stop-opacity:1"/><stop offset=".5" style="stop-color:var(--lampc);stop-opacity:.6"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="sh-pool">' + lampStops(".62", ".24") + "</radialGradient>" +
      '<linearGradient id="sh-spill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--lampc);stop-opacity:.42"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/></linearGradient>' +
      // by day: the door's light, strongest on the near floor, gone by the back wall
      '<linearGradient id="sh-floorday" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(g.bb) + '" x2="0" y2="' + n1(OB) + '"><stop offset="0" style="stop-color:var(--hz);stop-opacity:0"/><stop offset=".45" style="stop-color:color-mix(in oklab,var(--sky1) 40%,var(--hz));stop-opacity:.34"/><stop offset=".8" style="stop-color:color-mix(in oklab,var(--hz) 40%,var(--lum));stop-opacity:.82"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--hz) 30%,var(--lum));stop-opacity:.94"/></linearGradient>' +
      // the back wall: lighter low and in the middle where the door's light lands, the top corners in shade
      '<radialGradient id="sh-wallfall" gradientUnits="userSpaceOnUse" cx="' + n1(g.bl + WD * g.sc * 0.42) + '" cy="' + n1(g.bb) + '" r="' + n1(Math.max(WD * g.sc * 0.75, 300 * g.sc)) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset=".5" style="stop-color:var(--shade);stop-opacity:.12"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.55"/></radialGradient>' +
      '<linearGradient id="sh-walllow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--hz);stop-opacity:0"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--hz) 50%,var(--lum));stop-opacity:.5"/></linearGradient>' +
      // the right wall: the door's light on its near end, shade toward the corner
      '<linearGradient id="sh-sidelit" gradientUnits="userSpaceOnUse" x1="' + n1(BR) + '" y1="0" x2="' + n1(Math.max(BR + 20, OR)) + '" y2="0"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.62"/><stop offset=".7" style="stop-color:var(--shade);stop-opacity:.12"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="sh-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.5"/></linearGradient>' +
      '<linearGradient id="sh-ceil" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(OT) + '" x2="0" y2="' + n1(pt(0, -280, 0)[1]) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset=".35" style="stop-color:var(--shade);stop-opacity:.1"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.42"/></linearGradient>' +
      '<linearGradient id="sh-doorlight" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(OT) + '" x2="0" y2="' + n1(pt(0, -278, 0.3)[1]) + '"><stop offset="0" style="stop-color:color-mix(in oklab,var(--hz) 30%,var(--lum));stop-opacity:.45"/><stop offset=".5" style="stop-color:var(--hz);stop-opacity:.12"/><stop offset="1" style="stop-color:var(--hz);stop-opacity:0"/></linearGradient>' +
      // the eave's soft shadow down the header; the jambs' inner faces lit by the sky, most near the ground
      '<linearGradient id="sh-eavefall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.62"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="sh-jambfall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in oklab,var(--hz) 60%,var(--r3));stop-opacity:.3"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--hz) 55%,var(--lum));stop-opacity:.8"/></linearGradient>' +
      // the back of the floor in the room's shade, the door's light gone before it gets there
      '<linearGradient id="sh-backfall" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(g.bb) + '" x2="0" y2="' + n1(pt(0, 0, 0.45)[1]) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.62"/><stop offset=".45" style="stop-color:var(--shade);stop-opacity:.26"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      // the ceiling behind the door's far end, in the door's own shadow
      '<linearGradient id="sh-endfall" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(pt(0, -280, dEnd)[1]) + '" x2="0" y2="' + n1(pt(0, -280, 0)[1]) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.82"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.36"/></linearGradient>' +
      '<pattern id="sh-specks" width="9" height="7" patternUnits="userSpaceOnUse"><circle class="sh-specka" cx="1.5" cy="2" r=".55"/><circle class="sh-specka" cx="6.2" cy="1.1" r=".4"/><circle class="sh-specka" cx="4.1" cy="5.3" r=".6"/><circle class="sh-specka" cx="8" cy="4.6" r=".35"/></pattern>' +
      '<filter id="sh-b1" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".9"/></filter>' +
      '<filter id="sh-b3" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.6"/></filter>' +
      '<filter id="sh-b6" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="7 2.6"/></filter>' +
      "</defs>";

    // ---- outside: the real sky over the roof, the firs behind the house ----
    s += R("sh-skyf", 0, 0, 390, skyB + 2, ' fill="url(#sh-sky)"');
    s += '<g class="w-lightpos"><circle r="150" fill="url(#sh-glow)" class="w-glow"/></g>';
    var st = "";
    for (i = 0; i < 28; i++) st += '<circle cx="' + n1(r() * 390) + '" cy="' + n1(3 + r() * r() * (skyB - 24)) + '" r="' + n1(0.35 + r() * r() * 0.75) + '" opacity="' + n1(0.35 + r() * 0.65) + '"/>';
    s += '<g class="w-stars">' + st + "</g>";
    var cl = "";
    for (i = 0; i < 5; i++) cl += E(i % 2 ? "w-cl-d" : "w-cl-l", r() * 390, 8 + r() * (skyB - 30), 60 + r() * 110, 2.5 + r() * 5);
    s += '<g class="w-clouds" filter="url(#sh-b6)">' + cl + "</g>";
    var fr = rnd(23), near = "";
    s += E("w-skyglow", 195, skyB + 2, 300, 34, ' fill="url(#sh-lamp)"') + P("w-l1", treeline(fr, -4, 394, skyB + 2, 16));
    // the near firs, more of them to the right, none a pair
    [[10, 26], [27, 20], [228, 24], [252, 36], [276, 50], [301, 40], [327, 58], [352, 44], [377, 54]].forEach(function (c) { near += conifer(fr, c[0] + (fr() - 0.5) * 6, skyB + 3, c[1] + fr() * 8); });
    s += E("w-mist", 195, skyB - 2, 240, 6, ' filter="url(#sh-b6)"') + P("w-l2", near);

    // ---- the room: ceiling, back wall, right wall, floor ----
    s += P("sh-ceil", g.quad([[0, -280, 0], [WD, -280, 0], [WD, -280, 1], [0, -280, 1]]));
    s += P("sh-ceilsh", g.quad([[0, -280, 0], [WD, -280, 0], [WD, -280, 1], [0, -280, 1]]), ' fill="url(#sh-ceil)"');
    s += P("sh-doorend", g.quad([[0, -280, 0], [WD, -280, 0], [WD, -280, dEnd], [0, -280, dEnd]]), ' fill="url(#sh-endfall)"');
    s += P("sh-sidel", g.quad([[0, 0, 0], [0, -280, 0], [0, -280, 1], [0, 0, 1]]));
    s += P("sh-sidew", g.quad([[WD, 0, 0], [WD, -280, 0], [WD, -280, 1], [WD, 0, 1]]), ' data-wall="right"');
    s += P("sh-floor", g.quad([[0, 0, 0], [WD, 0, 0], [WD, 0, 1], [0, 0, 1]]));
    var bw = "<g" + g.plane(0) + ">" + R("sh-wall", 0, -280, WD, 280, " data-shop-wall");
    for (i = 1; i < 5; i++) bw += R("sh-seam", (WD * i) / 5 + (r() - 0.5) * 10, -280, 1.2, 270);
    bw += R("sh-wallsh", 0, -280, WD, 280, ' fill="url(#sh-wallfall)"') + R("sh-ao", 0, -280, WD, 8, ' filter="url(#sh-b1)"');
    bw += R("sh-curb", 0, -10, WD, 10) + R("sh-curblit", 0, -10, WD, 1) + "</g>";
    s += bw;
    // where the walls meet: a soft dark seam in the corner, the right wall's curb
    s += P("sh-ao", g.quad([[WD - 3, 0, 0], [WD - 3, -280, 0], [WD, -280, 0.02], [WD, 0, 0.02]]), ' filter="url(#sh-b1)"');
    s += P("sh-curb", g.quad([[WD, 0, 0], [WD, -10, 0], [WD, -10, 1], [WD, 0, 1]])) + P("sh-sidesh", g.quad([[WD, 0, 0], [WD, -280, 0], [WD, -280, 1], [WD, 0, 1]]), ' fill="url(#sh-sidelit)"');
    // the floor in shade along the foot of the walls, where little light reaches
    s += P("sh-ao", g.quad([[0, 0, 0], [WD, 0, 0], [WD, 0, 0.06], [0, 0, 0.06]]), ' filter="url(#sh-b1)"');
    s += P("sh-floorback", g.quad([[0, 0, 0], [WD, 0, 0], [WD, 0, 0.45], [0, 0, 0.45]]), ' fill="url(#sh-backfall)"');
    // the concrete: its joints, a few old stains
    s += P("sh-joint", g.quad([[WD * 0.6, 0, 0], [WD * 0.6 + 1.6, 0, 0], [WD * 0.6 + 1.6, 0, 1], [WD * 0.6, 0, 1]])) + P("sh-joint", g.quad([[WD * 0.22, 0, 0], [WD * 0.22 + 1.6, 0, 0], [WD * 0.22 + 1.6, 0, 1], [WD * 0.22, 0, 1]])) + P("sh-joint", g.quad([[0, 0, 0.5], [WD, 0, 0.5], [WD, 0, 0.508], [0, 0, 0.508]]));
    var fs = rnd(13);
    for (i = 0; i < 5; i++) { var sp0 = pt(30 + fs() * (WD - 60), 0, 0.15 + fs() * 0.7), sk = g.s(0.5) * g.sc; s += E("sh-stain", sp0[0], sp0[1], (8 + fs() * 16) * sk, (1.6 + fs() * 2.4) * sk, ' filter="url(#sh-b1)"'); }
    s += '<rect class="sh-floorref" fill="none" x="' + n1(pt(28, 0, 0.18)[0]) + '" y="' + n1(pt(28, 0, 0.18)[1]) + '" width="' + n1(pt(92, 0, 0.42)[0] - pt(28, 0, 0.18)[0]) + '" height="' + n1(pt(92, 0, 0.42)[1] - pt(28, 0, 0.18)[1]) + '"/>';
    s += '<path class="sh-sidewref" fill="none" d="' + g.quad([[WD, -74, d0 + 0.05], [WD, -74, d1 - 0.05], [WD, -24, d1 - 0.05], [WD, -24, d0 + 0.05]]) + '"/>';

    // ---- overhead: the door rolled up on its tracks, seen from under it ----
    // Five sections from the header back, each with four raised panels whose
    // sides run back to the eye's point, so the door narrows into the room;
    // a dark seam and its hinges between sections. No line runs across a
    // section: the door's light is in its fill (lit near the opening by the
    // day, by the lamps further in after dark: scene.css).
    var yD = -278, dF = 0.99, dE = dEnd, nP = 5, dw = "", dj = "", sec = (dF - dE) / nP;
    for (i = 0; i < nP; i++) {
      var da = dF - sec * i, db = da - sec, cw2 = (WD - 24) / 4, pn = da - sec * 0.16, pf = db + sec * 0.2;
      dw += P("sh-door", g.quad([[2, yD, da], [WD - 2, yD, da], [WD - 2, yD, db], [2, yD, db]]));
      for (var c = 0; c < 4; c++) {
        var px = 12 + cw2 * c + 5, qx = 12 + cw2 * (c + 1) - 5;
        // each raised panel: its face catching the light, its near edge lit,
        // its far side and the recess behind it in shade (the far side runs
        // back to the eye's point, so the door narrows into the room)
        dw += P("sh-doorrec", g.quad([[px - 2, yD, pn + 0.012], [qx + 2, yD, pn + 0.012], [qx + 2, yD, pf - 0.012], [px - 2, yD, pf - 0.012]]));
        dw += P("sh-doorpan", g.quad([[px, yD, pn], [qx, yD, pn], [qx, yD, pf], [px, yD, pf]]));
        dw += P("sh-doorpl", g.quad([[px, yD, pn], [qx, yD, pn], [qx, yD, pn - sec * 0.07], [px, yD, pn - sec * 0.07]]));
        dw += P("sh-doorpf", g.quad([[qx - 3.4, yD, pn], [qx, yD, pn], [qx, yD, pf], [qx - 3.4, yD, pf]]));
        dw += P("sh-doorpf", g.quad([[px, yD, pf + sec * 0.06], [qx, yD, pf + sec * 0.06], [qx, yD, pf], [px, yD, pf]]));
      }
      if (i < nP - 1) {
        // the joint to the next section: a dark groove, the next one's lip lit behind it
        dj += P("sh-doorseam", g.quad([[2, yD, db + 0.008], [WD - 2, yD, db + 0.008], [WD - 2, yD, db - 0.005], [2, yD, db - 0.005]]));
        dj += P("sh-doorlip", g.quad([[2, yD, db - 0.005], [WD - 2, yD, db - 0.005], [WD - 2, yD, db - 0.012], [2, yD, db - 0.012]]));
        [0.25, 0.5, 0.75].forEach(function (t) { dj += P("sh-hinge", g.quad([[WD * t - 3.5, yD + 1, db + 0.014], [WD * t + 3.5, yD + 1, db + 0.014], [WD * t + 3.5, yD + 1, db - 0.014], [WD * t - 3.5, yD + 1, db - 0.014]])); });
      }
      // at each end of the section's joint, a roller in its track and the bracket that holds it
      [[2, 1], [WD - 2, -1]].forEach(function (e) {
        var rp = g.pt(e[0] + e[1] * 3, yD + 4, db), rk = g.s(db) * g.sc;
        dj += P("sh-iron", g.quad([[e[0], yD, db + 0.02], [e[0] + e[1] * 10, yD, db + 0.02], [e[0] + e[1] * 10, yD, db - 0.016], [e[0], yD, db - 0.016]])) +
          E("sh-roller", rp[0], rp[1], 3.2 * rk, 2.4 * rk) + E("sh-ironlit", rp[0] - 0.8 * rk, rp[1] - 0.8 * rk, 1.2 * rk, 0.8 * rk);
      });
    }
    // the door's bottom edge, its rubber seal, near the header
    dw += P("sh-doorseal", g.quad([[2, yD + 3.4, dF], [WD - 2, yD + 3.4, dF], [WD - 2, yD, dF], [2, yD, dF]]));
    // deeper in, the door's underside falls into the room's shade
    dw += P("sh-doorsh", g.quad([[2, yD, dF], [WD - 2, yD, dF], [WD - 2, yD, dE], [2, yD, dE]]), ' fill="url(#sh-ceil)"');
    // by day its underside catches the driveway's light, brightest at the
    // opening; its joints, hinges and rollers stay dark in it
    dw += '<g class="sh-day">' + P("sh-doorday", g.quad([[2, yD, dF], [WD - 2, yD, dF], [WD - 2, yD, dE], [2, yD, dE]]), ' fill="url(#sh-doorlight)"') + "</g>" + dj;
    // its two tracks along the walls under the ceiling, running back past the
    // door's end to their hangers, each one lit along its lower edge
    [[0, 1], [WD, -1]].forEach(function (t) {
      var x = t[0], o2 = t[1];
      dw += P("sh-track", g.quad([[x, -280, 1.02], [x, -280, dE - 0.08], [x + o2 * 1.5, -268, dE - 0.08], [x + o2 * 1.5, -268, 1.02]])) +
        P("sh-tracklit", g.quad([[x + o2 * 1.5, -269.6, 1.02], [x + o2 * 1.5, -269.6, dE - 0.08], [x + o2 * 1.5, -268, dE - 0.08], [x + o2 * 1.5, -268, 1.02]]));
      [dE + 0.02, (dE + 1) / 2].forEach(function (d) { dw += P("sh-iron", g.quad([[x, -280, d], [x, -280, d + 0.014], [x + o2 * 8, -268, d + 0.014], [x + o2 * 8, -268, d]])); });
    });
    s += '<g class="sh-overhead">' + dw + "</g>";

    // ---- the day's light, in through the door (none after dark: .sh-day) ----
    // The near floor brightest, falling off to the back wall; and the sun
    // over your right shoulder lying through the door in a long patch (its
    // right edge the right jamb's shadow), up the back wall as far as the
    // sky's sun is low. How strong, how high: the sky's (scene.css).
    var sB = WD * 0.76, sOff = -WD * 0.17, sunF = g.quad([[0, 0, 1], [sB, 0, 1], [sB + sOff, 0, 0], [0, 0, 0]]);
    // (on the wall its edge leans, the jamb's shadow rising away from the sun)
    var sunW = "<g" + g.plane(0) + ">" + P("sh-shaftw", poly([[0, 0], [sB + sOff, 0], [sB + sOff - 34, -150], [0, -150]])) + "</g>";
    // the low wall and the near floor take the door's light
    var day = R("sh-walllow", g.bl, g.bb - 150 * g.sc, WD * g.sc, 150 * g.sc, ' fill="url(#sh-walllow)"') +
      P("sh-floorlit", g.quad([[0, 0, 0], [WD, 0, 0], [WD, 0, 1], [0, 0, 1]]), ' fill="url(#sh-floorday)"') +
      '<g class="sh-shaft" filter="url(#sh-b3)">' + P("sh-shaftf", sunF) + sunW + "</g>";
    s += '<g class="sh-day">' + day + "</g>";
    // the strips under the kayaks: soft by day, strong after dark
    var hullsAll = [[kc - kh, kc + kh - 4, yG, 31, true, 0.4], [kc - kh + 10, kc + kh - 14, yW, 28, false, 0.46]], hulls = hullsAll.slice(0, clamp(nK, 0, 2)), kds = [];
    var sg = "";
    hulls.forEach(function (k) {
      var kd = kayak(k[0], k[1], k[2], k[3], k[4], k[5]), sy2 = kd.keel(0.5) + 5, a = pt(k[0] + 8, sy2, 0), b = pt(k[1] - 8, sy2, 0);
      kds.push({ k: k, kd: kd, sy: sy2 });
      // the wash starts at the strip and falls down the wall, brightest just under it
      sg += E("sh-underlit", (a[0] + b[0]) / 2, a[1] + 40 * g.sc, (b[0] - a[0]) / 2 + 22 * g.sc, 44 * g.sc, ' fill="url(#sh-under)"') +
        E("sh-underhot", (a[0] + b[0]) / 2, a[1] + 14 * g.sc, (b[0] - a[0]) / 2 + 6 * g.sc, 18 * g.sc, ' fill="url(#sh-under)"') +
        E("sh-stripband", (a[0] + b[0]) / 2, a[1] + 7 * g.sc, (b[0] - a[0]) / 2 - 4 * g.sc, 10 * g.sc, ' fill="url(#sh-hot)"');
    });
    // their gold on the sealed floor at the foot of the wall
    if (hulls.length) { var shn = pt(kc, 0, 0.07); sg += E("sh-sheen", shn[0], shn[1], kh * 0.9 * g.s(0.07) * g.sc, 7 * g.s(0.07) * g.sc, ' fill="url(#sh-pool)" filter="url(#sh-b3)"'); }
    s += '<g class="sh-stripglow">' + sg + "</g>";

    // ---- after dark: the lamps' light on the walls and the floor (.sh-lights follows --lamps) ----
    var lampL = pt(44, -262, 0), lampR = pt(WD, -226, dm), kR = g.s(dm) * g.sc;
    var L1 = E("sh-wash", lampL[0] + 6 * g.sc, lampL[1] + 120 * g.sc, 74 * g.sc, 130 * g.sc, ' fill="url(#sh-cone)"') +
      E("sh-wash", lampR[0], lampR[1] + 110 * kR, 40 * kR, 120 * kR, ' fill="url(#sh-cone)"');
    var fp1 = pt(46, 0, 0.12), fp2 = pt(kc, 0, 0.1), fp3 = pt(WD - 20, 0, dm);
    // and on the sealed concrete, each lamp's own soft reflection under it
    [[44, 0.16], [WD - 8, dm + 0.12]].forEach(function (q) { var rp = pt(q[0], 0, q[1]), rk2 = g.s(q[1]) * g.sc; L1 += E("sh-refl", rp[0], rp[1] + 4 * rk2, 7 * rk2, 30 * rk2, ' fill="url(#sh-pool)" filter="url(#sh-b3)"'); });
    L1 += E("sh-pool", fp1[0], fp1[1], 60 * g.sc, 12 * g.sc, ' fill="url(#sh-pool)"') + E("sh-pool", fp2[0], fp2[1], 150 * g.sc, 20 * g.sc, ' fill="url(#sh-pool)"') + E("sh-pool", fp3[0], fp3[1], 34 * kR, 22 * kR, ' fill="url(#sh-pool)"');
    // and, as on the water under the pier's lamps, each light's reflection
    // runs toward you down the sealed floor in broken streaks
    var ladder = function (x, w) {
      var o = "", k;
      for (k = 0; k < 5; k++) { var d = 0.09 + k * 0.08, q = pt(x + (k % 2 ? 1.5 : -1), 0, d), kk = g.s(d) * g.sc; o += E("sh-streak", q[0], q[1], w * (0.6 + k * 0.22) * kk, (1.8 + k * 0.6) * kk, ' fill="url(#sh-lamp)" opacity="' + n1(0.9 - k * 0.15) + '"'); }
      return o;
    };
    L1 += ladder(56, 10);
    kds.forEach(function (e) { L1 += ladder((e.k[0] + e.k[1]) / 2 - 6, (e.k[1] - e.k[0]) * 0.16); });
    L1 += P("sh-ceilwash", g.quad([[0, -280, 0], [WD, -280, 0], [WD, -280, dE], [0, -280, dE]])) + P("sh-doorwash", g.quad([[2, yD, dE], [WD - 2, yD, dE], [WD - 2, yD, dF], [2, yD, dF]]));
    // ---- the mat on the floor before the chest: a border, a few contour
    // lines like a lake chart's (no mark, no logo) ----
    var mx = chX + 4, m0 = 0.12, m1 = 0.72, mat = [[mx - 84, 0, m0], [mx + 82, 0, m0], [mx + 92, 0, m1], [mx - 96, 0, m1]];
    s += P("sh-touch", g.quad([[mx - 85, 0, m0 - 0.005], [mx + 83, 0, m0 - 0.005], [mx + 94, 0, m1 + 0.01], [mx - 98, 0, m1 + 0.01]]), ' filter="url(#sh-b1)"');
    s += P("sh-mat", g.quad(mat)) + P("sh-matb", g.quad([[mx - 75, 0, m0 + 0.04], [mx + 73, 0, m0 + 0.04], [mx + 82, 0, m1 - 0.05], [mx - 86, 0, m1 - 0.05]]));
    var weave = "", mr = rnd(57);
    for (i = 1; i < 7; i++) {
      var wd2 = m0 + 0.05 + ((m1 - m0 - 0.11) * i) / 7, wph = mr() * 6, am = 0.012 + mr() * 0.014, fw = [], bk = [];
      for (var t2 = 0; t2 <= 16; t2++) {
        var sp2 = (wd2 - m0) / (m1 - m0), xl = mx - 75 - 11 * sp2, xr = mx + 73 + 9 * sp2, x2 = xl + ((xr - xl) * t2) / 16, dd = wd2 + am * Math.sin(t2 * 0.55 + wph) + am * 0.5 * Math.sin(t2 * 1.3 + wph * 2);
        fw.push(pt(x2, 0, dd)); bk.unshift(pt(x2, 0, dd + 0.0045));
      }
      weave += P("sh-matw", smooth(fw.concat(bk)));
    }
    s += weave + P("sh-propl", g.quad([[mx - 96, 0, m1 - 0.006], [mx + 92, 0, m1 - 0.006], [mx + 92, 0, m1], [mx - 96, 0, m1]]));
    // (the lamps' light and reflections fall on the mat too)
    s += '<g class="sh-lights" data-shop-light>' + L1 + "</g>";

    // ---- his things, each a way in, each with its label beside it ----
    // a label under its thing: p the middle of its top; it keeps right of
    // minX (a neighbour it must not lie over) and inside the picture
    function lb(id, p, side, w, minX) {
      var h = 22 * u, ww = w * g.sc, x0 = side === "b" ? p[0] - ww / 2 : p[0], y0 = p[1];
      x0 = clamp(Math.max(x0, minX || 0), 4 * u, 390 - 4 * u - ww);
      lab[id] = { x: x0 + ww / 2, y: y0, box: [x0, y0, x0 + ww, y0 + h] };
    }
    // a tag on the floor hangs a little under its thing, by a cord tied at
    // at (the rack's foot, the chest's hasp): the cord's length in CSS px
    function hang(id, at) { lab[id].hang = Math.max(4, Math.round(((lab[id].y - at[1]) / u) * 10) / 10); }
    // Each thing's tap ground is its own (a thumb's size, below) and its
    // plate's, drawn in this order: the tall things first (the rods, the
    // kayaks), then what hangs under and beside them, so where a box
    // reaches a neighbour the neighbour's own painting and ground lie over it.
    var room = "", own = {}, parts = [];
    function put(spot, inner, attr) { parts.push({ spot: spot, inner: inner, attr: attr }); }
    // the rods in their floor rack against the wall
    var rods = KIT.rods.slice(0, clamp(nR, 0, RACK)), tallest = 0;
    rods.forEach(function (x) { tallest = Math.max(tallest, x.ft * 22); });
    own.rods = box([pt(12, -tallest - 2, 0.03), pt(90, 0, 0.06)]);
    var rf = pt(51, 0, 0.05);
    lb("rods", [rf[0], rf[1] + 3 * u], "b", lwOf("Learn"));
    hang("rods", pt(51, -9, 0.05));
    put(sp.rods, rack(g, rods), ' data-rack data-holds="' + RACK + '"');
    // his two kayaks on their wall racks, the grey one over the white one,
    // each with its warm strip on the wall under it
    var racks = "", ky = "", strips = "";
    kds.forEach(function (e) {
      var k = e.k;
      [0.25, 0.72].forEach(function (t) { var bx = k[0] + (k[1] - k[0]) * t, by = e.kd.keel(t); racks += bracket(bx, by, by + 13); });
      strips += R("sh-stripbloom", k[0] + 18, e.sy - 2, k[1] - k[0] - 36, 6, ' rx="3" filter="url(#sh-b1)"') + R("sh-strip", k[0] + 22, e.sy - 0.2, k[1] - k[0] - 44, 2.2, ' rx="1"');
      // the strip's light up onto the belly of the hull over it
      ky += e.kd.html + E("sh-bellyglow", (k[0] + k[1]) / 2, e.sy - k[3] * 0.34, (k[1] - k[0]) * 0.4, k[3] * 0.4, ' fill="url(#sh-up)"');
      var b = box([pt(k[0] - 3, k[2] - k[3] * 0.66, 0.03), pt(k[1] + k[3] * 0.3, e.sy + 3, 0.03)]);
      own.kayaks = own.kayaks ? join(own.kayaks, b, 0) : b;
    });
    if (kds.length) {
      var wl = kds[kds.length - 1];
      lb("kayaks", pt(tripsL + tripsW / 2, wl.sy + 4, 0), "b", tripsW);
      put(sp.kayaks, "<g" + g.plane(0.03) + ">" + racks + strips + ky + "</g>");
    }
    // the calendar and the corkboard on the back wall
    own.calendar = box([pt(calX - 30, yb2 - 76, 0), pt(calX + 30, yb2 + 1, 0)]);
    lb("calendar", pt(calX, yb2 + 4, 0), "b", lwOf("Seasons"), own.rods[2] + 3 * u);
    put(sp.calendar, "<g" + g.plane(0) + ">" + calendar(today, calX, yb2) + "</g>", ' data-month="' + today.y + "-" + pad(today.m) + '"');
    own.board = box([pt(boardX - 45, yb2 - 63, 0), pt(boardX + 45, yb2 + 1, 0)]);
    lb("board", pt(boardX, yb2 + 4, 0), "b", lwOf("Crew"));
    put(sp.board, "<g" + g.plane(0) + ">" + board(o.pin || null, boardX, yb2) + "</g>");
    // the right wall: the pegboard, and bare shelves toward the door
    var dS = Math.min(1.02, d1 + 0.1);
    if (g.dAt(394) > dS + 0.04) parts.push({ raw: shelves(g, dS, Math.min(1.06, g.dAt(394) + 0.1)) });
    var peg = pegboard(g, d0, d1);
    own.pegboard = box([pt(WD, -201, d0 - 0.02), pt(WD, -87, d1 + 0.02), pt(WD, -201, d1 + 0.02), pt(WD - 10, -190, d1)]);
    var gp = pt(WD, -84, dm), gf = pt(WD, -86, d1 + 0.02);
    lb("pegboard", [gp[0], gf[1] + 4], "b", lwOf("Gear"));
    put(sp.pegboard, peg.html, ' data-on-wall="right"');
    // the old chest
    var dc = 0.072;
    own.chest = box([pt(chX - chW / 2, -chH, 0), pt(chX + chW / 2, 0, dc), pt(chX - chW / 2, 0, dc)]);
    var cf = pt(chX, 0, dc);
    lb("chest", [cf[0], cf[1] + 3 * u], "b", lwOf("Catches"));
    hang("chest", pt(chX, -chH + 19, dc));
    put(sp.chest, chest(g, chX - chW / 2, chX + chW / 2, chH, dc));
    // A thing a thumb can find: its tap ground is at least 46 CSS px each
    // way about its middle, where the wall is free. It never lies over a
    // neighbour's thing or plate (it stops at their edge), and what it gives
    // up on one side it takes on the other.
    var tb = {};
    function thumb(id) {
      var b = own[id], need = 46 * u, others = [];
      SPOTS.forEach(function (x) { if (x.id === id) return; if (own[x.id]) others.push(own[x.id]); if (lab[x.id]) others.push(lab[x.id].box); });
      function fit(t) {
        others.forEach(function (n) {
          if (!(n[0] < t[2] && n[2] > t[0] && n[1] < t[3] && n[3] > t[1])) return;
          // the side the neighbour is on (the one it stands furthest out
          // on): never grow past it, nor past the thing's own edge when the
          // two already touch
          var gap = [b[1] - n[3], n[1] - b[3], b[0] - n[2], n[0] - b[2]], k = gap.indexOf(Math.max.apply(null, gap));
          if (k === 0) t[1] = Math.max(t[1], Math.min(n[3], b[1]));
          else if (k === 1) t[3] = Math.min(t[3], Math.max(n[1], b[3]));
          else if (k === 2) t[0] = Math.max(t[0], Math.min(n[2], b[0]));
          else t[2] = Math.min(t[2], Math.max(n[0], b[2]));
        });
        return t;
      }
      var gx = Math.max(0, need - (b[2] - b[0])) / 2, gy = Math.max(0, need - (b[3] - b[1])) / 2;
      var t = fit([b[0] - gx, b[1] - gy, b[2] + gx, b[3] + gy]);
      if (t[3] - t[1] < need) t = fit([t[0], Math.min(t[1], t[3] - need), t[2], Math.max(t[3], t[1] + need)]);
      if (t[2] - t[0] < need) t = fit([Math.min(t[0], t[2] - need), t[1], Math.max(t[2], t[0] + need), t[3]]);
      return t;
    }
    SPOTS.forEach(function (x) { if (own[x.id] && lab[x.id]) tb[x.id] = thumb(x.id); });
    parts.forEach(function (q) { room += q.raw || spotHtml(q.spot, q.inner, [tb[q.spot.id], lab[q.spot.id].box], o.glow, q.attr); });
    s += room;

    // ---- the sun on the things standing in its patch ----
    s += '<g class="sh-day"><g class="sh-shaft sh-onprops" filter="url(#sh-b3)">' + P("sh-shaftf", sunF) + sunW + "</g></g>";
    // ---- a grey day is a dimmer room (--dim, the sky's own say); and the
    // day's air between you and the back wall, so the far is paler than
    // the near things in front of it ----
    s += R("sh-dim", OL, OT, Math.max(0, Math.min(OR, 392) - OL), OB - OT) + R("sh-haze", g.bl, g.bb - 280 * g.sc, WD * g.sc, 280 * g.sc);
    // ---- after dark, in the air: the lamps' light falling on what is under them, their halos ----
    var L2 = E("sh-cone", lampL[0] + 6 * g.sc, lampL[1] + 104 * g.sc, 64 * g.sc, 112 * g.sc, ' fill="url(#sh-cone)"') +
      E("sh-cone sh-coner", lampR[0] - 4 * kR, lampR[1] + 84 * kR, 32 * kR, 90 * kR, ' fill="url(#sh-cone)"') +
      E("sh-halo", lampL[0], lampL[1] + 13 * g.sc, 24 * g.sc, 15 * g.sc, ' fill="url(#sh-lamp)"') + E("sh-halo", lampR[0] - 6 * kR, lampR[1] + 13 * kR, 21 * kR, 14 * kR, ' fill="url(#sh-lamp)"') +
      // the right lamp's light on the face of the pegboard under it
      P("sh-pegwash", g.quad([[WD, -200, d0 - 0.02], [WD, -200, d1 + 0.02], [WD, -88, d1 + 0.02], [WD, -88, d0 - 0.02]]), ' fill="url(#sh-cone)"');
    s += '<g class="sh-lights sh-air" data-shop-light>' + L2 + "</g>";
    // the lamps themselves, in front of their own glow: one on the back wall
    // over the rods, one on the right wall over the pegboard
    s += "<g" + g.plane(0) + ' data-lamp="' + n1(lampL[0]) + "," + n1(lampL[1] + 13 * g.sc) + '">' + sconce(44, -262, 1, 1) + "</g>" +
      '<g data-lamp="' + n1(lampR[0] - 6 * kR) + "," + n1(lampR[1] + 13 * kR) + '">' + sconce(lampR[0], lampR[1], kR, -1) + "</g>";

    // ---- nearest of all: the door's frame and the driveway ----
    // The header over the door: the house's front in the eave's shade, one
    // dark band (the darkest thing in the day picture, as the near pilings
    // are on the water); the frame down the left side the same; the door's
    // own track down the jamb; then the threshold and the driveway, lit by the sky.
    // (its underside, in its own shade, reaches back to the door's leading edge)
    // Near things are still painted things: the eave's soft shadow at the
    // header's top, its siding courses, the seal line at its foot lit by the
    // driveway, and the jambs' inner faces catching the sky's light.
    var hB = Math.max(OT, pt(0, yD, dF)[1]), hH = hB - skyB, sid = "";
    for (var cy = skyB + 6; cy < hB - 4; cy += 6.5) sid += R("sh-siding", -2, cy, 394, 0.8) + R("sh-sidingsh", -2, cy + 0.8, 394, 0.9);
    var nearH = '<g class="sh-near">' + R("sh-header", -2, skyB, 394, hH + 0.5) + sid +
      R("sh-eave", -2, skyB, 394, hH * 0.7, ' fill="url(#sh-eavefall)"') + R("sh-seallit", -2, hB - 2, 394, 2) +
      R("sh-frame2", -2, OT, OL + 2, OB - OT) + R("sh-jamblit", OL - 3.2, OT, 3.2, OB - OT, ' fill="url(#sh-jambfall)"') + R("sh-jambedge", OL - 0.8, OT, 0.8, OB - OT) +
      R("sh-jtrack", OL + 0.6, OT + 2, 3, OB - OT - 2) + R("sh-tracklit", OL + 0.6, OT + 2, 0.9, OB - OT - 2);
    if (OR < 392) nearH += R("sh-frame2", OR, OT, 394 - OR, OB - OT) + R("sh-jamblit", OR, OT, 3.2, OB - OT, ' fill="url(#sh-jambfall)"') + R("sh-jambedge", OR, OT, 0.8, OB - OT);
    nearH += R("sh-apron", -2, OB, 394, H - OB + 2) + R("sh-apronlit", -2, OB + 2.5, 394, H - OB) + R("sh-lip", -2, OB - 0.6, 394, 3.2) + "</g>";
    s += nearH;
    s += '<g class="sh-lights" data-shop-light>' + R("sh-spill", -2, OB, 394, H - OB + 2, ' fill="url(#sh-spill)"') + "</g>";

    var svg = '<svg class="shop-art" viewBox="0 0 390 ' + H + '" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
      ' aria-hidden="true" focusable="false" data-h="' + H + '" data-eye="' + n1(g.vx) + "," + n1(g.vy) + '">' + defs + s + "</svg>";
    // the labels in the order the eye reads the picture: top to bottom, left to right
    var order = SPOTS.filter(function (x) { return lab[x.id]; }).sort(function (a, b) {
      var A = lab[a.id], B = lab[b.id];
      return Math.abs(A.y - B.y) < 22 * u ? A.x - B.x : A.y - B.y;
    });
    // each plate's ring widens its tap (11 px over and under, 6 at the
    // sides), cut back where it would reach a neighbour's thing or its tap
    // ground (to its edge) or a neighbour's plate (halfway), so it never
    // takes their taps
    function ring(id) {
      var a = lab[id].box, rt = 11, rb = 11, rl = 6, rr = 6;
      SPOTS.forEach(function (x) {
        [[tb[x.id] || own[x.id], 1], [lab[x.id] && lab[x.id].box, 0.5]].forEach(function (q) {
          var b = q[0], f = q[1];
          if (!b || x.id === id) return;
          if (b[0] < a[2] + rr * u && b[2] > a[0] - rl * u) {
            if (b[3] <= a[1]) rt = Math.min(rt, ((a[1] - b[3]) * f) / u - 1);
            else if (b[1] >= a[3]) rb = Math.min(rb, ((b[1] - a[3]) * f) / u - 1);
          }
          if (b[1] < a[3] + rb * u && b[3] > a[1] - rt * u) {
            if (b[2] <= a[0]) rl = Math.min(rl, ((a[0] - b[2]) * f) / u - 1);
            else if (b[0] >= a[2]) rr = Math.min(rr, ((b[0] - a[2]) * f) / u - 1);
          }
        });
      });
      return [rt, rr, rb, rl].map(function (v, k) { return ["--rt:", "--rr:", "--rb:", "--rl:"][k] + Math.max(0, Math.floor(v)) + "px"; }).join(";");
    }
    var tags = order.map(function (x) {
      var p = lab[x.id];
      return '<a class="shop-tag" href="' + x.href + '" data-spot-label="' + x.id + '"' + (p.hang ? " data-hang" : "") + ' style="left:' + Math.round((p.x / 390) * 10000) / 100 + "%;top:" + Math.round((p.y / H) * 10000) / 100 + "%;" + ring(x.id) + (p.hang ? ";--cord:" + p.hang + "px" : "") + '">' + esc(x.label) + "</a>";
    }).join("");
    var going = o.going > 0 ? '<a class="chip shop-going" href="#/trips" data-shop-going style="top:' + Math.round(((top + skyB) / 2 / H) * 10000) / 100 + '%"><i></i><span>' +
      o.going + (o.going === 1 ? " card" : " cards") + " in this trip</span></a>" : "";
    el.innerHTML = svg + tags + going;
    el.setAttribute("data-painted", pw + "x" + ph);
    return { hooks: peg.hooks };
  }

  RIG.shop = { lines: lines, line: line, learnFirst: learnFirst, paint: paint, spots: SPOTS, kit: KIT, rack: RACK };
})(typeof window !== "undefined" ? window : globalThis);
