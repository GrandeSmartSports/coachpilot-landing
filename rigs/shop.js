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
  // The shop, painted in the hand of the spot pictures (rigs/scene.js):
  // filled shapes with value, far pale and near dark, nothing outlined, and
  // every fill a class that rigs/scene.css mixes out of the sky engine's
  // variables, so one drawing becomes eight. Seen from the driveway with the
  // door rolled up: the real sky over the roof, the door's underside
  // overhead, the back wall with his kayaks, his rods in their rack, the
  // corkboard, this month's calendar, the pegboard and the old chest. By day
  // the light comes in the door and lies on the floor; after dark (--lamps)
  // the shop lights are on and their light falls down the wall.

  // What he owns. Only what a source says he has is drawn, and nothing drawn
  // carries a brand or a model name. Each entry names its source.
  var KIT = {
    // Coach's own picture of his garage (11/27): two kayaks on the wall, a
    // darker grey one above a white one; rigs/runs.js "Kayak, PFD, anchor
    // with 150 ft rode" (s: "have").
    kayaks: 2,
    // The rods, one per rod (the same rod named two ways is one). ft is the
    // length on record; where none is, the usual for its kind (marked).
    rods: [
      { id: "surf-1", kind: "surf", ft: 10.5, reel: false },     // FISHING-INVENTORY.md Rods: "Surf rod x2, heavy duty" (stated); runs.js "Your two heavy surf rods" (have). Length and reel not on record: a surf rod's usual length, no reel drawn
      { id: "river-1", kind: "spin", ft: 7.5, reel: true },      // FISHING-INVENTORY.md Rods: "Spinning rod x2, 7.5 ft river rods, 30 lb braid" (stated); runs.js "River rod, 7.5 ft, 30 lb braid" and "Your 7.5 ft river rod" (have)
      { id: "salmon-86", kind: "spin", ft: 8.5, reel: true },    // FISHING-INVENTORY.md Rods: the 8 ft 6 in medium fast spinning rod bought 2026-11-27, "on one of the old spinning reels"
      { id: "micro", kind: "spin", ft: 5, reel: true },          // FISHING-INVENTORY.md Rods: "Micro rod, short, light test" (stated); runs.js "your micro rod" and "Micro rod or a light spinning rod" (have). Length not on record: drawn short
      { id: "fly-4", kind: "fly", ft: 9, reel: false },          // runs.js cutthroat at Dash Point: "Fly rod, your 4 weight" (have). Length not on record: a 4 weight's usual 9 ft; no reel on record
      { id: "baitcaster", kind: "cast", ft: 6.5, reel: true },   // FISHING-INVENTORY.md Rods: "Baitcaster ~7.5 ft" (stated, "I think"); runs.js and content.js: the same baitcaster, 6 ft 6 in medium, spooled with 20 lb mono
      { id: "spin-7", kind: "spin", ft: 7, reel: true },         // runs.js "7 ft medium heavy spinning, 15 lb mono" (have); content.js "What is in the garage today". Not one of the 7.5 ft river rods: another length, another line
      { id: "river-2", kind: "spin", ft: 7.5, reel: true },      // FISHING-INVENTORY.md Rods: the second of the two 7.5 ft river rods (stated)
      { id: "surf-2", kind: "surf", ft: 10.5, reel: false }      // FISHING-INVENTORY.md Rods: the second of the two surf rods (stated)
    ]
  };
  var RACK = 10;   // rod holes in the floor rack

  // The six things that open the app's places.
  var SPOTS = [
    { id: "kayaks", label: "Trips", href: "#/trips" },
    { id: "rods", label: "Learn", href: "#/learn" },
    { id: "board", label: "Crew", href: "#/crew" },
    { id: "pegboard", label: "Gear", href: "#/gear" },
    { id: "chest", label: "Catches", href: "#/catches" },
    { id: "calendar", label: "Seasons", href: "#/learn/guides/year" }
  ];
  // Where each label sits, in the room's own units (x across, y up from the
  // floor line at the back wall): on its own thing, clear of every other.
  var TAG = { kayaks: [226, -199], rods: [57, -168], calendar: [134, -85], board: [217, -103], pegboard: [318, -96], chest: [213, -12] };

  // ---- small tools (the scene painter's own, kept small) ----
  function rnd(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function n1(v) { return Math.round(v * 10) / 10; }
  function poly(pts) {
    var s = "M";
    for (var i = 0; i < pts.length; i++) s += (i ? "L" : "") + n1(pts[i][0]) + " " + n1(pts[i][1]);
    return s + "Z";
  }
  // a closed outline through the midpoints with curves: no straight edge
  function smooth(pts) {
    var m = pts.length, mid = function (i) { var a = pts[i % m], b = pts[(i + 1) % m]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }, s0 = mid(m - 1), d = "M" + n1(s0[0]) + " " + n1(s0[1]);
    for (var i = 0; i < m; i++) { var q = mid(i); d += "Q" + n1(pts[i][0]) + " " + n1(pts[i][1]) + " " + n1(q[0]) + " " + n1(q[1]); }
    return d + "Z";
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function P(cls, d, extra) { return '<path class="' + cls + '" d="' + d + '"' + (extra || "") + "/>"; }
  function R(cls, x, y, w, h, extra) { return '<rect class="' + cls + '" x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(w) + '" height="' + n1(h) + '"' + (extra || "") + "/>"; }
  function E(cls, cx, cy, rx, ry, extra) { return '<ellipse class="' + cls + '" cx="' + n1(cx) + '" cy="' + n1(cy) + '" rx="' + n1(rx) + '" ry="' + n1(ry) + '"' + (extra || "") + "/>"; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // A fir as a filled silhouette, tier by tier, each side its own reach: no
  // two alike and none a triangle (the scene painter's conifer, made small).
  function fir(r, x, base, h) {
    var hw = h * (0.19 + r() * 0.08), tiers = Math.max(4, Math.round(h / (2.4 + r() * 1.6))), top = base - h, sh = h / tiers, R2 = [], L = [];
    for (var i = 1; i <= tiers; i++) {
      var t = i / tiers, y = top + h * (0.08 + 0.9 * t), g = Math.pow(t, 0.8);
      var wr = hw * g * (0.7 + r() * 0.6), wl = hw * g * (0.7 + r() * 0.6);
      R2.push([x + wr, y + sh * (r() - 0.5) * 0.4], [x + wr * (0.3 + r() * 0.3), y - sh * r() * 0.3]);
      L.push([x - wl, y + sh * (r() - 0.5) * 0.4], [x - wl * (0.3 + r() * 0.3), y - sh * r() * 0.3]);
    }
    var pts = [[x + (r() - 0.5), top]].concat(R2);
    pts.push([x + hw * 0.4, base], [x - hw * 0.4, base]);
    for (var j = L.length - 1; j >= 0; j--) pts.push(L[j]);
    return poly(pts);
  }

  // ---- the parts, in the room's units (x across, y up from the floor line) ----
  // A kayak on its wall rack, side on and a little above you: the hull's
  // side, its belly darker below the chine, the gunwale catching the light,
  // the seat back over it, the bow sweeping up at the right. y is the
  // gunwale amidships, d the hull's depth there. Returns the drawing and
  // where its keel runs (for the rack's arms under it).
  function kayak(x0, x1, y, d, dark, seat) {
    var L = x1 - x0, top = [], keel = [], chine = [], i, N = 24;
    for (i = 0; i <= N; i++) {
      var u = i / N, x = x0 + L * u;
      var up = Math.pow(Math.max(0, (u - 0.7) / 0.3), 2.2) * d * 0.46 + Math.pow(Math.max(0, (0.15 - u) / 0.15), 2) * d * 0.2;
      var dep = d * (1 - Math.pow(Math.abs(2 * u - 1), 2.6) * 0.8);
      top.push([x, y - up]);
      keel.push([x, y + dep - up * 0.55]);
      chine.push([x, y + dep * 0.5 - up * 0.5]);
    }
    var bow = [x1 + d * 0.24, y - d * 0.56], stern = [x0 - d * 0.06, y + d * 0.1];
    var hull = top.concat([bow], keel.slice().reverse(), [stern]);
    var belly = chine.concat([bow], keel.slice().reverse());
    var c = dark ? "sh-k1" : "sh-k2";
    var lip = top.concat([bow]).concat(top.slice().reverse().map(function (p) { return [p[0], p[1] + d * 0.1]; }));
    var sx = x0 + L * seat, sb = [[sx - 9, y + 0.5], [sx - 10.5, y - d * 0.3], [sx - 9, y - d * 0.36], [sx + 2, y - d * 0.33], [sx + 4.5, y + 0.5]];
    var cast = hull.map(function (p) { return [p[0] + 4, p[1] + d * 0.34]; });
    var html = '<g data-kayak="' + (dark ? "grey" : "white") + '">' + P("sh-cast", smooth(cast), ' filter="url(#sh-b3)"') +
      P("sh-seatb", poly(sb)) + P(c, smooth(hull)) + P(c + "b", smooth(belly)) + P("sh-klit", smooth(lip)) +
      // the carry handles at bow and stern, a flush rod holder behind the seat
      P("sh-seat", poly([[x1 - d * 0.5, y - d * 0.42], [x1 - d * 0.1, y - d * 0.5], [x1 - d * 0.08, y - d * 0.4], [x1 - d * 0.48, y - d * 0.32]])) +
      R("sh-seat", x0 + 3, y + d * 0.06, d * 0.3, d * 0.09, ' rx=".6"') + E("sh-seat", sx - L * 0.12, y + d * 0.08, 1.6, 0.9) + "</g>";
    return { html: html, keel: function (u) { var k = keel[Math.round(clamp(u, 0, 1) * N)]; return k[1]; } };
  }
  // a wall rack's arm under a hull: the plate on the wall, the arm, its pad
  function bracket(x, y0, y1) {
    return R("sh-iron", x - 1.6, y0 - 2, 3.2, y1 - y0 + 4) + P("sh-iron", poly([[x - 1.4, y0 + 1], [x + 6.5, y0 - 3.2], [x + 7.4, y0 - 1.4], [x + 1.4, y0 + 4.5]])) +
      R("sh-pad", x - 4.5, y0 - 3.4, 12, 2.4, ' rx="1"');
  }
  // One rod standing in the rack: the blank tapering to the tip, the cork,
  // the reel by its kind (a spinning reel hangs to the side, a baitcaster
  // sits on top, a fly reel at the butt).
  function rod(r, x, rodIn, lean) {
    var len = rodIn.ft * 25, tip = [x + lean, -len], k = rodIn.kind;
    var w0 = k === "surf" ? 3.4 : k === "fly" ? 2 : 2.6, w1 = k === "fly" ? 0.5 : 0.8;
    function at(u) { return [x + lean * u, -len * u]; }
    function blank(u0, u1, a, b) { var p0 = at(u0), p1 = at(u1); return poly([[p0[0] - a / 2, p0[1]], [p1[0] - b / 2, p1[1]], [p1[0] + b / 2, p1[1]], [p0[0] + a / 2, p0[1]]]); }
    var g = blank(0, 1, w0, w1), cork = "", seat = "", reel = "", gw = w0 + 1.8;
    var ug = function (dy) { return dy / len; };
    if (k === "fly") { cork = blank(ug(7), ug(30), gw, gw - 0.4); }
    else if (k === "surf") { cork = blank(ug(4), ug(46), gw, gw) + blank(ug(60), ug(74), gw, gw - 0.3); seat = blank(ug(46), ug(60), w0 + 1, w0 + 1); }
    else { cork = blank(ug(3), ug(17), gw, gw) + blank(ug(27), ug(38), gw, gw - 0.3); seat = blank(ug(17), ug(27), w0 + 1, w0 + 1); }
    if (rodIn.reel) {
      var m = at(ug(k === "cast" ? 25 : 22)), side = r() < 0.5 ? -1 : 1;
      if (k === "cast") reel = E("sh-reel", m[0], m[1], 3.6, 2.6) + E("sh-reellit", m[0] - 0.6, m[1] - 1, 1.8, 0.8);
      else reel = P("sh-reel", poly([[m[0], m[1] - 1], [m[0] + side * 3, m[1] - 0.6], [m[0] + side * 3, m[1] + 1.2], [m[0], m[1] + 1]])) +
        E("sh-reel", m[0] + side * 5, m[1] + 1.4, 2.5, 3.8) + E("sh-reellit", m[0] + side * 5 - side * 0.8, m[1] + 0.4, 0.9, 2.4);
    } else if (k === "fly") {
      var b = at(ug(3.5));
      reel = E("sh-reel", b[0], b[1], 3.2, 3.6) + E("sh-reellit", b[0] - 0.9, b[1] - 0.9, 1.2, 1.4);
    }
    return '<g data-rod="' + esc(rodIn.id) + '">' + P("sh-blank", g) + P("sh-cork", cork) + (seat ? P("sh-iron", seat) : "") + reel + "</g>";
  }
  // This month on the wall: the month on its band, the days as squares,
  // today in gold, the days gone darker.
  function calendar(day) {
    var y = day.y, m = day.m, d = day.d, first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), len = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var weeks = Math.ceil((first + len) / 7), cw = 5.4, ch = 4.3, gx = 1.2, gy = 1.1, x0 = 108 + (52 - (7 * cw + 6 * gx)) / 2, y0 = -130, cells = "";
    for (var i = 1; i <= len; i++) {
      var p = first + i - 1, cx = x0 + (p % 7) * (cw + gx), cy = y0 + Math.floor(p / 7) * (ch + gy);
      cells += R(i === d ? "sh-caltoday" : i < d ? "sh-calpast" : "sh-calday", cx, cy, cw, ch, ' rx=".6"' + (i === d ? " data-today" : ""));
    }
    var hgt = 16 + weeks * (ch + gy) + 6;
    return R("sh-cast2", 109.5, -144, 52, hgt) + R("sh-paper", 108, -146, 52, hgt, ' rx="1.2"') + R("sh-calband", 108, -146, 52, 13, ' rx="1.2"') +
      R("sh-calband", 108, -139, 52, 6) + '<text class="sh-caltext" x="134" y="-136.4" text-anchor="middle">' + MON[m - 1].toUpperCase() + "</text>" +
      E("sh-nail", 134, -149.5, 1.3, 1.3) + cells;
  }
  // The corkboard, and on it the crew's next trip as a pinned card (its day),
  // or a pin with nothing on it.
  function board(pin) {
    var s = R("sh-cast2", 174, -156, 90, 60) + R("sh-frame", 172, -158, 90, 60, ' rx="1.5"') + R("sh-corkb", 175.5, -154.5, 83, 53) +
      R("sh-speck", 175.5, -154.5, 83, 53, ' fill="url(#sh-specks)"');
    if (pin) {
      s += '<g data-pin-card="' + esc(pin.id || "") + '" transform="rotate(-4 214 -128)">' + R("sh-cast2", 199.5, -147, 31, 37) +
        R("sh-paper", 198, -149, 31, 37, ' rx="1.2"') + R("sh-pinband", 198, -149, 31, 10, ' rx="1.2"') + R("sh-pinband", 198, -144, 31, 5) +
        '<text class="sh-pindow" x="213.5" y="-141.6" text-anchor="middle">' + esc(String(pin.dow || "").toUpperCase()) + "</text>" +
        '<text class="sh-pinday" x="213.5" y="-117.5" text-anchor="middle">' + esc(String(pin.day || "")) + "</text>" + "</g>" +
        '<g data-pin="card">' + E("sh-pin", 213.6, -147.4, 2.3, 2.3) + E("sh-pinlit", 212.9, -148.2, 0.8, 0.7) + "</g>";
    } else {
      s += '<g data-pin="empty">' + E("sh-cast2", 219, -125, 2.6, 1.6) + E("sh-pin", 217.4, -127.4, 2.3, 2.3) + E("sh-pinlit", 216.7, -128.2, 0.8, 0.7) + "</g>";
    }
    // old pin holes: the board has been used
    var r = rnd(19), holes = "";
    for (var i = 0; i < 9; i++) holes += E("sh-hole", 180 + r() * 74, -150 + r() * 46, 0.45, 0.45);
    return s + holes;
  }
  // The pegboard, its frame and its empty hooks (four by three: the lures he
  // owns hang here once the app knows them).
  function pegboard() {
    var s = R("sh-cast2", 280.5, -160, 80, 96) + R("sh-pegf", 278, -162, 80, 96, ' rx="1.2"') + R("sh-peg", 280.5, -159.5, 75, 91) +
      R("sh-pegh", 280.5, -159.5, 75, 91, ' fill="url(#sh-holes)"');
    for (var row = 0; row < 3; row++) for (var col = 0; col < 4; col++) {
      var hx = 291 + col * 18.2, hy = -150 + row * 29;
      s += '<path class="sh-hook" data-hook d="' + poly([[hx - 0.6, hy], [hx + 0.6, hy], [hx + 0.6, hy + 3.4], [hx + 3.4, hy + 5.2], [hx + 3.8, hy + 4.2], [hx + 4.6, hy + 4.6], [hx + 3.6, hy + 6.6], [hx - 0.6, hy + 4]]) + '"/>';
    }
    return s;
  }
  // The old chest on the floor: its lid, the straps, iron at the corners,
  // the latch, worn edges. Its top is left clear.
  function chest() {
    var r = rnd(31), s = E("sh-cast", 214, 12, 74, 6, ' filter="url(#sh-b3)"') + R("sh-cast2", 155, -36, 124, 48);
    s += P("sh-chtop", poly([[153, -58], [273, -58], [277.5, -49], [148.5, -49]]));
    s += P("sh-chlid", poly([[148.5, -49], [277.5, -49], [277, -36.5], [149, -36.5]]));
    s += P("sh-chest", poly([[150.5, -36.5], [275.5, -36.5], [275, 12], [151, 12]]));
    s += P("sh-chdark", poly([[150.5, -36.5], [275.5, -36.5], [275.5, -33.8], [150.5, -33.8]]));
    for (var i = 0; i < 4; i++) s += R("sh-grain", 152, -27 + i * 10 + (r() - 0.5) * 2, 122, 0.7);
    [[175, 182], [244, 251]].forEach(function (b) {
      s += P("sh-strap", poly([[b[0] - 0.5, -57.6], [b[1] - 0.5, -57.6], [b[1] + 0.2, -49], [b[0] - 0.4, -49]])) + R("sh-strap", b[0] - 0.2, -49, b[1] - b[0], 61);
    });
    [[149, -49, 1], [277.5, -49, -1], [151, 12, 1], [275, 12, -1]].forEach(function (c) {
      var x = c[0], y = c[1], dx = c[2], dy = y < 0 ? 1 : -1;
      s += P("sh-iron", poly([[x, y], [x + dx * 9, y], [x + dx * 9, y + dy * 3], [x + dx * 3, y + dy * 3], [x + dx * 3, y + dy * 9], [x, y + dy * 9]])) +
        P("sh-ironlit", poly([[x, y], [x + dx * 9, y], [x + dx * 9, y + dy * 0.9], [x, y + dy * 0.9]]));
    });
    s += R("sh-latch", 207.5, -41, 11, 13, ' rx="1"') + R("sh-chdark", 211.2, -33, 3.6, 3.6, ' rx=".8"');
    s += R("sh-iron", 146, -15, 3.4, 7, ' rx="1"') + R("sh-iron", 276.6, -15, 3.4, 7, ' rx="1"');
    // worn edges: the lid's lip and the corners, rubbed pale
    for (var j = 0; j < 7; j++) { var wx = 156 + r() * 112, ww = 3 + r() * 9; s += R("sh-scuff", wx, -49.2 + r() * 1.2, ww, 0.9 + r() * 0.6, ' rx=".4"'); }
    return s;
  }
  // A wall lamp: its plate and arm, the shade, the bulb (lit after dark).
  function sconce(x, y) {
    return R("sh-iron", x - 2.4, y - 2, 4.8, 9, ' rx="1"') + P("sh-iron", poly([[x - 0.8, y], [x + 0.8, y], [x + 0.8, y + 7], [x - 0.8, y + 7]])) +
      P("sh-shade", poly([[x - 7.5, y + 12.5], [x - 3.6, y + 5.5], [x + 3.6, y + 5.5], [x + 7.5, y + 12.5]])) + E("sh-bulb", x, y + 12.8, 4.6, 1.8);
  }

  // A spot: its painted things in a link to its place, with a ground a thumb
  // can find (hit: the box, in room units, a little bigger than the thing).
  function spotHtml(spot, inner, hit, glow) {
    return '<a href="' + spot.href + '" xlink:href="' + spot.href + '" tabindex="-1"' + (glow === spot.id ? " data-glow" : "") + ">" +
      '<g data-spot="' + spot.id + '"' + (spot.attr || "") + ">" + R("sh-hit", hit[0], hit[1], hit[2], hit[3]) + inner + "</g></a>";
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

  // paint(el, { owned: { kayaks, rods }, night, glow, today: "YYYY-MM-DD", pin: { id, dow, day } | null })
  // Draws one SVG with the six spots, and their labels over it, into el.
  // The picture is fitted to el's own shape: the sky over the roof keeps
  // its place under the dock, the room stands on the floor, and the door's
  // underside overhead takes up whatever height is left.
  function paint(el, o) {
    if (!el) return;
    o = o || {};
    var owned = o.owned || {}, nK = owned.kayaks == null ? KIT.kayaks : owned.kayaks, nR = owned.rods == null ? KIT.rods.length : owned.rods;
    var pw = el.clientWidth || 0, ph = el.clientHeight || 0;
    var H = pw > 0 && ph > 0 ? Math.max(380, Math.round((390 * ph) / pw)) : 652;
    var WH = 318, FL = 62 + clamp((H - 560) * 0.5, 0, 44), rest = H - WH - FL;
    var out = clamp(rest - 30, 90, 128), sc = rest - out < 8 ? Math.max(0.6, (H - out - 8 - FL) / WH) : 1;
    var F = H - FL, tx = 195 * (1 - sc), WL = tx + 16 * sc, WR = tx + 374 * sc, WT = F - WH * sc, skyB = out - 20;
    var today = dayOf(o.today) || (function () { var t = new Date(); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() }; })();
    var r = rnd(7), s = "", i;
    function at(x, y) { return [tx + x * sc, F + y * sc]; }

    // ---- defs: the sky, the lamps' light, the board's holes and specks ----
    var lampStops = function (a, b) { return '<stop offset="0" style="stop-color:var(--lampc);stop-opacity:' + a + '"/><stop offset=".5" style="stop-color:var(--lampc);stop-opacity:' + b + '"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/>'; };
    var defs = "<defs>" +
      '<linearGradient id="sh-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + n1(skyB) + '"><stop offset="0" style="stop-color:var(--sky1)"/><stop offset=".7" style="stop-color:color-mix(in oklab,var(--sky1) 62%,var(--hz))"/><stop offset="1" style="stop-color:var(--hz)"/></linearGradient>' +
      '<radialGradient id="sh-glow"><stop offset="0" style="stop-color:var(--glowc);stop-opacity:1"/><stop offset=".28" style="stop-color:var(--glowc);stop-opacity:.5"/><stop offset="1" style="stop-color:var(--glowc);stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="sh-lamp"><stop offset="0" style="stop-color:var(--lampc);stop-opacity:1"/><stop offset=".25" style="stop-color:var(--lampc);stop-opacity:.5"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/></radialGradient>' +
      // a lamp's light falling down the wall: brightest just under it
      // (the gradient's circle is the ellipse itself, so it fades to nothing at its edge; the bright point sits high)
      '<radialGradient id="sh-cone" cx=".5" cy=".5" r=".5" fx=".5" fy=".16">' + lampStops(".9", ".34") + "</radialGradient>" +
      // the strip under a kayak: bright along the strip, fading down the wall
      '<radialGradient id="sh-under" cx=".5" cy=".5" r=".5" fx=".5" fy=".06">' + lampStops(".72", ".26") + "</radialGradient>" +
      '<radialGradient id="sh-pool">' + lampStops(".5", ".18") + "</radialGradient>" +
      '<linearGradient id="sh-spill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--lampc);stop-opacity:0"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:.34"/></linearGradient>' +
      '<linearGradient id="sh-floorday" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--hz);stop-opacity:0"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--hz) 45%,var(--lum));stop-opacity:.7"/></linearGradient>' +
      // the wall darker up under the ceiling, lighter where the floor throws light back
      '<linearGradient id="sh-wallsh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.3"/><stop offset=".42" style="stop-color:var(--shade);stop-opacity:.06"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="sh-doorsh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.42"/></linearGradient>' +
      '<pattern id="sh-holes" width="6.25" height="6.25" patternUnits="userSpaceOnUse" x="280.5" y="-155.5"><circle class="sh-pegdot" cx="3.1" cy="3.1" r=".85"/></pattern>' +
      '<pattern id="sh-specks" width="9" height="7" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="2" r=".55"/><circle cx="6.2" cy="1.1" r=".4"/><circle cx="4.1" cy="5.3" r=".6"/><circle cx="8" cy="4.6" r=".35"/></pattern>' +
      '<filter id="sh-b3" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.6"/></filter>' +
      '<filter id="sh-b6" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="7 2.6"/></filter>' +
      "</defs>";

    // ---- outside: the real sky over the roof, the firs behind the house ----
    s += R("sh-skyf", 0, 0, 390, skyB + 2, ' fill="url(#sh-sky)"');
    s += '<g class="w-lightpos"><circle r="150" fill="url(#sh-glow)" class="w-glow"/></g>';
    var st = "";
    for (i = 0; i < 26; i++) st += '<circle cx="' + n1(r() * 390) + '" cy="' + n1(3 + r() * r() * (skyB - 24)) + '" r="' + n1(0.35 + r() * r() * 0.75) + '" opacity="' + n1(0.35 + r() * 0.65) + '"/>';
    s += '<g class="w-stars">' + st + "</g>";
    var cl = "";
    for (i = 0; i < 5; i++) cl += E(i % 2 ? "w-cl-d" : "w-cl-l", r() * 390, 8 + r() * (skyB - 30), 60 + r() * 110, 2.5 + r() * 5);
    s += '<g class="w-clouds" filter="url(#sh-b6)">' + cl + "</g>";
    var fr = rnd(23), near = "";
    s += E("w-skyglow", 195, skyB + 2, 300, 34, ' fill="url(#sh-lamp)"') + P("w-l1", treeline(fr, -4, 394, skyB + 2, 17));
    [[6, 46], [30, 34], [62, 26], [318, 30], [346, 42], [378, 50]].forEach(function (c) { near += fir(fr, c[0] + (fr() - 0.5) * 6, skyB + 3, c[1] + fr() * 8); });
    s += E("w-mist", 195, skyB - 2, 240, 6, ' filter="url(#sh-b6)"') + P("w-l2", near);
    s += R("sh-soffit", -2, skyB - 1, 394, 5) + R("sh-gutter", -2, skyB - 3.4, 394, 2.8) + R("sh-fascia", -2, skyB + 4, 394, 4.6);
    s += R("sh-siding", -2, skyB + 8.6, 394, out - skyB - 14.6);
    for (var sy = skyB + 11.6; sy < out - 7; sy += 3.4) s += R("sh-sidingseam", -2, sy, 394, 0.7);
    s += R("sh-trim", -2, out - 6, 394, 6);

    // ---- the room: the door's underside overhead, the walls, the floor ----
    var dk = 0.82, dEnd = out + (WT - out) * dk, dl0 = 8, dr0 = 382, dl1 = dl0 + (WL + 30 * sc - dl0) * dk, dr1 = dr0 + (WR - 30 * sc - dr0) * dk;
    s += P("sh-ceil", poly([[-40, out], [430, out], [WR, WT], [WL, WT]]));
    var cuts = [0, 0.36, 0.62, 0.83, 1];
    for (i = 0; i < 4; i++) {
      var a = cuts[i], b = cuts[i + 1], ya = out + (dEnd - out) * a, yb = out + (dEnd - out) * b;
      var la = dl0 + (dl1 - dl0) * a, lb = dl0 + (dl1 - dl0) * b, ra = dr0 + (dr1 - dr0) * a, rb = dr0 + (dr1 - dr0) * b, hh = yb - ya;
      s += P("sh-door", poly([[la, ya], [ra, ya], [rb, yb], [lb, yb]]));
      for (var q = 1; q <= 3; q++) { var t = q / 4, yq = ya + hh * t, lq = la + (lb - la) * t, rq = ra + (rb - ra) * t; s += P("sh-doorrib", poly([[lq, yq], [rq, yq], [rq, yq + hh * 0.05], [lq, yq + hh * 0.05]])); }
      s += P("sh-doorseam", poly([[lb, yb - hh * 0.09], [rb, yb - hh * 0.09], [rb, yb], [lb, yb]]));
    }
    // farther back, deeper in the shade
    s += P("sh-doorsh", poly([[dl0, out], [dr0, out], [dr1, dEnd], [dl1, dEnd]]), ' fill="url(#sh-doorsh)"');
    s += P("sh-track", poly([[-2, out + 1], [dl0 + 3, out + 1], [dl1 + 3, dEnd + 1], [dl1 - 1, dEnd + 1]])) + P("sh-track", poly([[392, out + 1], [dr0 - 3, out + 1], [dr1 - 3, dEnd + 1], [dr1 + 1, dEnd + 1]]));
    s += R("sh-doorseal", dl0, out, dr0 - dl0, 2.8) + R("sh-doorlit", dl0, out + 2.8, dr0 - dl0, 1.2);
    s += '<g class="sh-day">' + P("sh-sheen", poly([[dl0, out + 4], [dr0, out + 4], [dr0 - 6, out + 18], [dl0 + 6, out + 18]])) + "</g>";
    s += P("sh-side", poly([[-40, out], [WL, WT], [WL, F], [-40, H + 30]])) + P("sh-side", poly([[430, out], [WR, WT], [WR, F], [430, H + 30]]));
    s += R("sh-wall", WL, WT, WR - WL, F - WT, " data-shop-wall");
    for (i = 1; i < 4; i++) s += R("sh-seam", WL + ((WR - WL) * i) / 4 + (r() - 0.5) * 6, WT, 1.1, F - WT);
    s += R("sh-wallsh", WL, WT, WR - WL, F - WT, ' fill="url(#sh-wallsh)"');
    s += R("sh-curb", WL, F - 9 * sc, WR - WL, 9 * sc) + R("sh-curblit", WL, F - 9 * sc, WR - WL, 0.9);
    s += P("sh-floor", poly([[WL, F], [WR, F], [430, H + 30], [-40, H + 30]]));
    s += P("sh-joint", poly([[195, F], [196.4, F], [214, H + 30], [206, H + 30]]));
    var m0 = at(126, 26), m1 = at(300, 26);
    s += P("sh-mat", poly([[m0[0], m0[1]], [m1[0], m1[1]], [m1[0] + 40, H + 30], [m0[0] - 52, H + 30]])) +
      P("sh-matrim", poly([[m0[0] + 5, m0[1] + 3], [m1[0] - 5, m1[1] + 3], [m1[0] + 29, H + 30], [m0[0] - 40, H + 30]]));
    s += '<g class="sh-day">' + P("sh-floorlit", poly([[WL, F], [WR, F], [430, H + 30], [-40, H + 30]]), ' fill="url(#sh-floorday)"') + "</g>";

    // ---- his things, each a way in ----
    var room = "", spots = {};
    SPOTS.forEach(function (x) { spots[x.id] = x; });
    room += spotHtml({ id: "calendar", href: spots.calendar.href, attr: ' data-month="' + today.y + "-" + pad(today.m) + '"' }, calendar(today), [102, -156, 64, 78], o.glow);
    room += spotHtml(spots.board, board(o.pin || null), [168, -158, 98, 70], o.glow);
    room += spotHtml(spots.pegboard, pegboard(), [274, -162, 88, 104], o.glow);
    // his two kayaks on their wall racks, the grey one over the white one
    var hulls = [[106, 362, -268, 31, true, 0.4], [100, 340, -213, 28, false, 0.44]].slice(0, clamp(nK, 0, 2)), ky = "", racks = "", strips = [];
    hulls.forEach(function (k) {
      var kd = kayak(k[0], k[1], k[2], k[3], k[4], k[5]);
      [0.25, 0.72].forEach(function (u) { var bx = k[0] + (k[1] - k[0]) * u, by = kd.keel(u); racks += bracket(bx, by, by + 13); });
      var sy2 = kd.keel(0.5) + 5;
      strips.push([k[0] + 30, k[1] - 30, sy2]);
      racks += R("sh-strip", k[0] + 30, sy2, k[1] - k[0] - 60, 1.7, ' rx=".8"');
      ky += kd.html;
    });
    room += spotHtml(spots.kayaks, racks + ky, [94, -288, 276, 118], o.glow);
    // the rods in their floor rack, against the wall's rail
    var rr = rnd(41), rods = KIT.rods.slice(0, clamp(nR, 0, RACK)), rk = "";
    rk += R("sh-cast2", 18, -125, 80, 9) + R("sh-rack", 16, -127, 82, 10, ' rx="1"') + R("sh-racklit", 16, -127, 82, 1.1);
    var rodsSvg = "", clips = "", gap = 68 / Math.max(1, rods.length);
    rods.forEach(function (x, k) {
      var cx = 23 + gap * (k + 0.5) + (rr() - 0.5) * 1.4, lean = (rr() - 0.5) * 6 + (cx - 57) * 0.08;
      rodsSvg += rod(rr, cx, x, lean);
      clips += R("sh-iron", cx + lean * (122 / (x.ft * 25)) - 2.3, -122.6, 4.6, 2.4, ' rx=".6"');
    });
    rk += rodsSvg + clips;
    rk += E("sh-cast", 57, 12, 44, 4, ' filter="url(#sh-b3)"') + P("sh-racktop", poly([[19, -4], [95, -4], [99, 3], [15, 3]])) + R("sh-rack", 15, 3, 84, 9, ' rx="1"');
    for (i = 0; i < RACK; i++) rk += E("sh-rackhole", 22 + i * 7.8, -0.4, 2.4, 1.1);
    room += spotHtml({ id: "rods", href: spots.rods.href, attr: ' data-rack data-holds="' + RACK + '"' }, rk, [12, -272, 90, 288], o.glow);
    room += spotHtml(spots.chest, chest(), [142, -62, 142, 80], o.glow);
    s += '<g transform="translate(' + n1(tx) + " " + n1(F) + ") scale(" + sc + ')">' + room + "</g>";

    // ---- the lights: off by day, on after dark, their light falling down
    // the wall from the lamps, under the kayaks from the strips, on the
    // floor, up on the door's underside and out the door toward you ----
    var L = "";
    [at(130, -300), at(340, -300)].forEach(function (c) {
      L += E("sh-cone", c[0], c[1] + 84 * sc, 104 * sc, 104 * sc, ' fill="url(#sh-cone)"') + E("sh-lamp", c[0], c[1] + 14 * sc, 40 * sc, 30 * sc, ' fill="url(#sh-lamp)"');
    });
    strips.forEach(function (k) {
      var a = at(k[0] - 16, k[2]), b = at(k[1] + 16, k[2]);
      L += E("sh-under", (a[0] + b[0]) / 2, a[1] + 20 * sc, (b[0] - a[0]) / 2 + 14 * sc, 26 * sc, ' fill="url(#sh-under)"');
    });
    [at(130, 4), at(340, 4)].forEach(function (c) { L += E("sh-refl", c[0], c[1] + 22 * sc, 15 * sc, 26 * sc, ' fill="url(#sh-pool)" filter="url(#sh-b3)"'); });
    var fp = at(205, 16);
    L += E("sh-pool", fp[0], fp[1], 220 * sc, 46 * sc, ' fill="url(#sh-pool)"') + R("sh-spill", -2, F + 26, 394, H - F, ' fill="url(#sh-spill)"') +
      P("sh-ceilwash", poly([[dl1, dEnd], [dr1, dEnd], [WR, WT], [WL, WT]])) + P("sh-doorwash", poly([[dl0, out], [dr0, out], [dr1, dEnd], [dl1, dEnd]])) +
      R("sh-headlit", dl0, out - 0.5, dr0 - dl0, 3.4);
    s += '<g class="sh-lights" data-shop-light' + (o.night ? " data-on" : "") + ">" + L + "</g>";
    var fx = sconce(130, -300) + sconce(340, -300);
    strips.forEach(function (k) { fx += R("sh-strip", k[0], k[2], k[1] - k[0], 1.7, ' rx=".8"'); });
    s += '<g transform="translate(' + n1(tx) + " " + n1(F) + ") scale(" + sc + ')">' + fx + "</g>";
    // the door's own frame, nearest of all
    s += R("sh-trim", -2, out, 8, H - out + 2) + R("sh-trim", 384, out, 8, H - out + 2) + R("sh-jambsh", 6, out, 1.8, H - out) + R("sh-jambsh", 382.2, out, 1.8, H - out);

    var svg = '<svg class="shop-art" viewBox="0 0 390 ' + H + '" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
      ' aria-hidden="true" focusable="false" data-h="' + H + '"' + (o.night ? " data-night" : "") + ">" + defs + s + "</svg>";
    var tags = SPOTS.map(function (x) {
      var p = at(TAG[x.id][0], TAG[x.id][1]);
      return '<a class="shop-tag" href="' + x.href + '" data-spot-label="' + x.id + '" style="left:' + n1((p[0] / 390) * 1000) / 10 + "%;top:" + n1((p[1] / H) * 1000) / 10 + '%">' + esc(x.label) + "</a>";
    }).join("");
    el.innerHTML = svg + tags;
    el.setAttribute("data-painted", pw + "x" + ph);
  }

  RIG.shop = { lines: lines, line: line, learnFirst: learnFirst, paint: paint, spots: SPOTS, kit: KIT, rack: RACK };
})(typeof window !== "undefined" ? window : globalThis);
