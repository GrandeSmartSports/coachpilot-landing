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

  // The first season to open today or within `ahead` days (a day in season
  // whose day before was not), for a plan that has a run card. Rules
  // confirmed, a way in. The shop's Get ready line asks for 30 days and the
  // Gear screen for a year, so the two always name the same season and the
  // same gear. o.today: the day, as YYYY-MM-DD.
  // Returns { i, plan, run, day, fish, when, n } or null; n is the run card's
  // things to get or check.
  function nextSeason(o, ahead) {
    var T = RIG.trips, today = dayOf(o && o.today);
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
      // (the day before today seeds the scan, so a season that opens today counts)
      prev = on(plus(today, -1));
      for (i = 0; i <= ahead; i++) {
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
    best.n = n;
    best.fish = fishName(best.plan.species);
    best.when = MON[best.day.m - 1] + " " + best.day.d;
    return best;
  }
  function readyLine(o) {
    var best = nextSeason(o, AHEAD);
    if (!best) return null;
    var n = best.n, fish = best.fish, when = best.when;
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
  // picture (11/27), seen standing at the open door a step left of its
  // middle: the real sky over the house's front, only the door's leading
  // edge and first panels overhead on their tracks, the back wall big and
  // square on with his two kayaks across it on their brackets, a warm strip
  // under each; his rods tall in their floor rack at the left, this month's
  // calendar and the corkboard under the kayaks, the old chest big on the
  // floor before them on its mat; the right wall angling toward you with the
  // pegboard. By day the light comes in the door; after dark (--lamps) the
  // two lamps and the strips light the room. Nothing in the drawing says day
  // or night: scene.css switches it with the sky, so a change of sky needs
  // no repaint.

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
      { id: "fly-4", kind: "fly", ft: 8, reel: true },           // content.js fly-gear card: "Your rod: 8 ft, 4 weight" and "Your combo: 8 foot, 4 weight, 4 piece, large arbor reel, floating line and a leader"; runs.js cutthroat at Dash Point: "Fly rod, your 4 weight" (have). Drawn with its fly reel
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
  var rnd, n1, poly, smooth, clamp, conifer, ridge;
  function borrow() {
    var t = RIG.water && RIG.water.tools;
    if (!t) throw new Error("the scene painter (rigs/scene.js) is not loaded");
    rnd = t.rnd; n1 = t.n; poly = t.poly; smooth = t.smooth; clamp = t.clamp; conifer = t.conifer; ridge = t.ridgeLine;
  }
  function P(cls, d, extra) { return '<path class="' + cls + '" d="' + d + '"' + (extra || "") + "/>"; }
  function R(cls, x, y, w, h, extra) { return '<rect class="' + cls + '" x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(w) + '" height="' + n1(h) + '"' + (extra || "") + "/>"; }
  function E(cls, cx, cy, rx, ry, extra) { return '<ellipse class="' + cls + '" cx="' + n1(cx) + '" cy="' + n1(cy) + '" rx="' + n1(rx) + '" ry="' + n1(ry) + '"' + (extra || "") + "/>"; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function k3(v) { return Math.round(v * 1000) / 1000; }
  // a thing drawn in its own units, k times its size about (x, y)
  function scaled(k, x, y, inner) { return k === 1 ? inner : '<g transform="matrix(' + k3(k) + " 0 0 " + k3(k) + " " + k3(x - k * x) + " " + k3(y - k * y) + ')">' + inner + "</g>"; }

  // ---- the room, standing at its door ----
  // One-point perspective with the eye a step left of the door's middle:
  // the back wall square on, the right wall, the floor and the ceiling
  // running toward you. A point in the room is (x, y, d): x across the back
  // wall from the jamb's edge and y up it (negative, the picture's own way),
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
    // a picture point back to the wall: the wall height that stands at picture y on the plane at depth d
    g.yAt = function (y, d) { return ((y - g.vy) / g.s(d) + g.vy - g.bb) / g.sc; };
    // the wall x that stands at picture x on the plane at depth d
    g.xAt = function (x, d) { return ((x - g.vx) / g.s(d) + g.vx - g.bl) / g.sc; };
    g.quad = function (a) { return poly(a.map(function (p) { return g.pt(p[0], p[1], p[2]); })); };
    return g;
  }

  // ---- the parts on the back wall, in wall units ----
  // A kayak on its wall brackets, deck out and a little up, as his hang: the
  // hull's side in shade under its sheer line, the deck over it in the
  // light, the dark cockpit with its rim and the seat back in it, the bow
  // sweeping up at the right, the stern lifting a little at the left.
  // x0, x1: stern and bow; y: the deck's top amidships; d: how deep it is
  // drawn. Returns the drawing and where its keel runs (for the brackets).
  // where a hull stands at u along it (0 the stern, 1 the bow): its deck's
  // top edge, its sheer line and its keel
  // (long and low: the deck nearly flat, the bow lifting a little, the
  // hull deepest at the cockpit and running out fine to both ends)
  function hullAt(x0, x1, y, d, u) {
    var up = Math.pow(Math.max(0, (u - 0.78) / 0.22), 2) * d * 0.3 + Math.pow(Math.max(0, (0.08 - u) / 0.08), 2) * d * 0.05;
    var w = 1 - Math.pow(Math.abs(2 * u - 1.06) / 1.06, 5), dep = d * Math.max(0.08, w) * (1 - 0.06 * Math.abs(2 * u - 1));
    return { x: x0 + (x1 - x0) * u, top: y - up + d * 0.05 * (1 - w), keel: y - up * 0.5 + dep, sheer: y - up * 0.9 + d * 0.05 * (1 - w) + dep * 0.36 };
  }
  function kayak(x0, x1, y, d, grey) {
    var L = x1 - x0, top = [], keel = [], sheer = [], i, N = 30;
    function at(u) { return hullAt(x0, x1, y, d, u); }
    for (i = 0; i <= N; i++) { var a = at(i / N); top.push([a.x, a.top]); keel.push([a.x, a.keel]); sheer.push([a.x, a.sheer]); }
    var bow = [x1 + L * 0.035, y - d * 0.42], stern = [x0 - L * 0.012, y - d * 0.02];
    var hull = smooth(top.concat([bow], keel.slice().reverse(), [stern]));
    // the deck: from its top edge down to the sheer line, in the light
    var deck = smooth(top.concat([bow], sheer.slice().reverse(), [stern]));
    // the sheer line: the deck's edge, a thin dark crease with the light over it
    var sh = [], k;
    for (k = 1; k <= N - 1; k++) sh.push([sheer[k][0], sheer[k][1] - d * 0.015]);
    for (k = N - 1; k >= 1; k--) sh.push([sheer[k][0], sheer[k][1] + d * 0.05]);
    // the light along the deck's crown and a long sheen down the hull's shoulder
    var crown = [], sheen = [];
    for (k = 3; k <= N - 4; k++) crown.push([top[k][0], top[k][1] + d * 0.07]);
    for (k = N - 4; k >= 3; k--) crown.push([top[k][0], top[k][1] + d * (0.12 + 0.05 * Math.sin((Math.PI * (k - 3)) / (N - 7)))]);
    for (k = 4; k <= N - 6; k++) sheen.push([sheer[k][0], sheer[k][1] + d * 0.1]);
    for (k = N - 6; k >= 4; k--) sheen.push([sheer[k][0], sheer[k][1] + d * (0.15 + 0.05 * Math.sin((Math.PI * (k - 4)) / (N - 10)))]);
    var kl = [];
    for (k = 2; k <= N - 2; k++) kl.push([keel[k][0], keel[k][1] - d * 0.09]);
    for (k = N - 2; k >= 2; k--) kl.push([keel[k][0], keel[k][1] - d * 0.01]);
    // the cockpit on the deck, behind the middle: its rim, the dark well, the seat back
    var c = at(0.42), cx = c.x, cy = c.top + (c.sheer - c.top) * 0.52, rx = L * 0.1, ry = (c.sheer - c.top) * 0.3;
    var seat = poly([[cx - rx * 0.92, cy + ry * 0.2], [cx - rx * 0.84, cy - ry * 0.95], [cx - rx * 0.5, cy - ry * 1.05], [cx - rx * 0.42, cy + ry * 0.35]]);
    var html = '<g data-kayak="' + (grey ? "grey" : "white") + '">' +
      // its soft shadow on the wall (which way it falls is the sky's: scene.css)
      P("sh-cast", hull, ' filter="url(#sh-b3)"') +
      P(grey ? "sh-k1" : "sh-k2", hull) + P("sh-hullsh", hull, ' fill="url(#sh-hullfall)"') + P("sh-keel", smooth(kl)) + P("sh-klit", smooth(sheen)) +
      P("sh-deck", deck) + P("sh-decklit", smooth(crown)) + P("sh-sheer", smooth(sh)) +
      E("sh-coaming", cx, cy, rx + 2.2, ry + 1.5) + E("sh-cockpit", cx, cy + ry * 0.08, rx, ry) + P("sh-seatb", seat) + "</g>";
    return { html: html, keel: function (u) { return at(clamp(u, 0, 1)).keel; }, top: function (u) { return at(clamp(u, 0, 1)).top; } };
  }
  // A wall bracket under a hull: its plate down the wall, its arm out under
  // the keel and the pad the hull rests on; lit along its door side, its
  // fold in shade. x: where it stands; y0: the keel there; len: the plate's drop.
  function bracket(id, x, y0, len) {
    return '<g data-bracket="' + id + '">' + R("sh-iron", x - 1.8, y0 - 1, 3.6, len + 1, ' rx=".6"') + R("sh-propl", x - 1.8, y0 - 1, 0.9, len + 1) + R("sh-propf", x + 0.9, y0 - 1, 0.9, len + 1) +
      P("sh-iron", poly([[x - 1.6, y0 + 4], [x + 6.6, y0 - 0.8], [x + 7.6, y0 + 1], [x + 1.6, y0 + 7.4]])) +
      R("sh-pad", x - 5.2, y0 - 2.6, 13, 3.4, ' rx="1.2"') + R("sh-touch", x - 4.6, y0 + 0.6, 12, 1, ' rx=".5"') + "</g>";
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
  // A fly reel at the butt of a fly rod, seen face on: its frame, the wide
  // spool of a large arbor reel with its ports, the hub and the handle; its
  // foot on the reel seat. m: the reel seat, o: the side it sits to.
  function flyreel(m, o) {
    var x = m[0], y = m[1], cx = x + o * 6.4, r = 6;
    var ports = "", k;
    for (k = 0; k < 5; k++) { var a = (k / 5) * Math.PI * 2 + 0.4; ports += E("sh-reel", cx + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56, 1, 1); }
    return '<g class="sh-reels" data-reel="fly">' + R("sh-reel", x - 1.6, y - 2.4, 3.2, 4.8, ' rx=".8"') + P("sh-reel", poly([[x, y - 1.4], [cx - o * r * 0.7, y - 1.6], [cx - o * r * 0.7, y + 1.6], [x, y + 1.4]])) +
      E("sh-reel", cx, y, r, r) + E("sh-spool", cx, y, r * 0.8, r * 0.8) + ports + E("sh-reel", cx, y, 1.4, 1.4) +
      E("sh-reellit", cx - r * 0.42, y - r * 0.42, 1.3, 2.2) + E("sh-reel", cx + o * r * 0.48, y + r * 0.3, 1.4, 1.4) + "</g>";
  }
  // One rod standing in the rack: the blank tapering to the tip with its lit
  // side toward the door, the cork, the reel seat, a few guides, its own
  // thin soft shadow on the wall, and its reel only where the kit records one.
  // base: where its butt stands (a fly rod with its reel rests on the
  // rack's foot, so the reel at its butt shows over it).
  function rod(x, rodIn, lean, side, lift, base) {
    var len = rodIn.ft * 22, k = rodIn.kind, sy = Math.round(len * 0.2 + (lift || 0)), y0 = base || 0;
    var w0 = k === "surf" ? 3.2 : k === "fly" ? 2 : 2.5, w1 = k === "fly" ? 0.45 : 0.7;
    function at(u) { return [x + lean * u, y0 - len * u]; }
    function blank(u0, u1, a, b, dx) { var p0 = at(u0), p1 = at(u1); dx = dx || 0; return poly([[p0[0] - a / 2 + dx, p0[1]], [p1[0] - b / 2 + dx, p1[1]], [p1[0] + b / 2 + dx, p1[1]], [p0[0] + a / 2 + dx, p0[1]]]); }
    var ug = function (dy) { return dy / len; }, gw = w0 + 1.9;
    var s = P("sh-rodsh", blank(0.06, 0.9, w0 * 1.4, w1 * 2, 3.4), ' filter="url(#sh-b1)"') + P("sh-blank", blank(0, 1, w0, w1)) + P("sh-bllit", blank(0.08, 0.94, w0 * 0.34, w1 * 0.42, w0 * 0.22));
    if (k === "fly") s += rodIn.reel ? P("sh-iron", blank(0, ug(10), w0 + 1.2, w0 + 1.2)) + P("sh-cork", blank(ug(10), ug(34), gw, gw - 0.5)) : P("sh-cork", blank(ug(6), ug(30), gw, gw - 0.5));
    else if (k === "surf") s += P("sh-cork", blank(ug(4), ug(44), gw, gw)) + P("sh-iron", blank(ug(44), ug(57), w0 + 1.2, w0 + 1.2)) + P("sh-cork", blank(ug(57), ug(70), gw, gw - 0.3));
    else s += P("sh-cork", blank(ug(3), ug(sy - 5), gw, gw)) + P("sh-iron", blank(ug(sy - 5), ug(sy + 5), w0 + 1.1, w0 + 1.1)) + P("sh-cork", blank(ug(sy + 5), ug(sy + 15), gw, gw - 0.3));
    // the guides: small dark knots up the blank, closer toward the tip
    for (var i = 1; i <= 5; i++) { var g = at(0.3 + 0.62 * (1 - Math.pow(1 - i / 5.6, 1.6))); s += E("sh-blank", g[0], g[1], 1.3 - i * 0.12, 0.7); }
    if (rodIn.reel) s += k === "cast" ? caster(at(ug(sy))) : k === "fly" ? flyreel(at(ug(5)), side) : spinner(at(ug(sy)), side);
    return '<g data-rod="' + esc(rodIn.id) + '">' + s + "</g>";
  }
  // This month on the wall: a picture of the water at the top, the month on
  // its band, the days as squares, today in gold, the days gone darker.
  // cx, yb: its middle and its foot; W: how wide (58, or wider than tall
  // where its plate needs it).
  function calendar(day, cx, yb, W) {
    var y = day.y, m = day.m, d = day.d, first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), len = new Date(Date.UTC(y, m, 0)).getUTCDate();
    W = W || 58;
    var Hh = 72, x0 = cx - W / 2, y0 = yb - Hh, cw = 6.2, ch = 3.7, gx = 1.1, gy = 1, gl = cx - (7 * cw + 6 * gx) / 2, gt = y0 + 38, cells = "", r = rnd(5);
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
    var W = 84, Hh = 60, x0 = cx - W / 2, y0 = yb - Hh, r = rnd(19), s = "", i;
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
  // The pegboard on the right wall, between depths d0 and d1 and heights yt
  // and yb: its warm hardboard in a wooden frame, its holes, and its empty
  // hooks, three along and four down, each sticking out into the room (the
  // lures he owns hang from them once the app knows them; hooks lists where
  // each hook's tip is and how big a thing hanging there is drawn); and,
  // under it, the small hook the Gear tag hangs from (nail: where).
  function pegboard(g, d0, d1, yt, yb) {
    var X = g.wd, s = "", hooks = [], i, j;
    var fr = g.quad([[X, yt - 4, d0 - 0.02], [X, yt - 4, d1 + 0.02], [X, yb + 4, d1 + 0.02], [X, yb + 4, d0 - 0.02]]);
    s += P("sh-cast", fr, ' filter="url(#sh-b3)"') + P("sh-touch", g.quad([[X, yt - 2.6, d0 - 0.018], [X, yt - 2.6, d1 + 0.024], [X, yb + 5.4, d1 + 0.024], [X, yb + 5.4, d0 - 0.018]]));
    s += P("sh-pegf", fr) + P("sh-propl", g.quad([[X, yt - 4, d0 - 0.02], [X, yt - 4, d1 + 0.02], [X, yt - 2.6, d1 + 0.02], [X, yt - 2.6, d0 - 0.02]]));
    s += P("sh-peg", g.quad([[X, yt, d0], [X, yt, d1], [X, yb, d1], [X, yb, d0]]));
    // the board's light: brighter toward the door, its far edge in the corner's shade
    s += P("sh-pegsh", g.quad([[X, yt, d0], [X, yt, d1], [X, yb, d1], [X, yb, d0]]), ' fill="url(#sh-pegfall)"');
    s += P("sh-propf", g.quad([[X, yb - 3, d0], [X, yb - 3, d1], [X, yb, d1], [X, yb, d0]]));
    var cols = 12, rows = 15, holes = "";
    for (i = 0; i < cols; i++) for (j = 0; j < rows; j++) {
      var d = d0 + (d1 - d0) * (i + 0.5) / cols, y = yt + (yb - yt) * (j + 0.5) / rows, p = g.pt(X, y, d), m = g.s(d) * g.sc;
      holes += E("sh-pegdot", p[0], p[1], 0.42 * m, 0.7 * m);
    }
    s += '<g class="sh-pegholes">' + holes + "</g>";
    var step = (yb - yt - 28) / 3;
    for (j = 0; j < 4; j++) for (i = 0; i < 3; i++) {
      var hd = d0 + (d1 - d0) * (0.2 + 0.3 * i), hy = yt + 14 + j * step, b = g.pt(X, hy, hd), a = g.pt(X - 10, hy, hd), mm = g.s(hd) * g.sc, t = [a[0] - 0.4 * mm, a[1] - 2.6 * mm];
      hooks.push({ x: a[0], y: a[1], k: mm });
      s += E("sh-hookb", b[0], b[1], 0.7 * mm, 1.3 * mm) + '<path class="sh-hook" data-hook="' + n1(a[0]) + "," + n1(a[1]) + "," + k3(mm) + '" d="' + poly([[b[0], b[1] - 0.6 * mm], [a[0] + 0.3 * mm, a[1] - 0.6 * mm], [t[0] + 0.5 * mm, t[1]], [t[0] - 0.5 * mm, t[1]], [a[0] - 0.7 * mm, a[1] + 0.6 * mm], [b[0], b[1] + 0.6 * mm]]) + '"/>';
    }
    // the tag's own hook, in the frame's foot at the middle
    var nd = (d0 + d1) / 2, nb = g.pt(X, yb + 6, nd), na = g.pt(X - 5, yb + 6, nd), nk = g.s(nd) * g.sc;
    s += E("sh-hookb", nb[0], nb[1], 0.8 * nk, 1.2 * nk) + P("sh-iron", poly([[nb[0], nb[1] - 0.5 * nk], [na[0], na[1] - 0.5 * nk], [na[0] - 0.3 * nk, na[1] + 1.6 * nk], [na[0] - 1.2 * nk, na[1] + 1.6 * nk], [na[0] - 0.8 * nk, na[1] + 0.5 * nk], [nb[0], nb[1] + 0.5 * nk]]));
    return { html: '<g data-prop="pegboard">' + s + "</g>", hooks: hooks, nail: [na[0] - 0.8 * nk, na[1] + 1.6 * nk], foot: Math.max(g.pt(X, yb + 4, d0 - 0.02)[1], g.pt(X, yb + 4, d1 + 0.02)[1]) };
  }
  // A wall lamp: its plate and arm, the shade, the bulb (lit after dark).
  // At (x, y) in the units it is drawn in, k its size, o which way its arm
  // reaches (1 out from the back wall, -1 out from the right wall).
  function sconce(x, y, k, o) {
    var ox = o < 0 ? -6 * k : 0;
    return R("sh-iron", x - 2.4 * k, y - 2 * k, 4.8 * k, 9 * k, ' rx="' + n1(k) + '"') +
      P("sh-iron", poly([[x - 0.8 * k, y], [x + 0.8 * k + ox, y + 0.6 * k], [x + 0.8 * k + ox, y + 7 * k], [x - 0.8 * k + ox, y + 7 * k]])) +
      P("sh-shade", poly([[x - 7.8 * k + ox, y + 13 * k], [x - 3.8 * k + ox, y + 5.4 * k], [x + 3.8 * k + ox, y + 5.4 * k], [x + 7.8 * k + ox, y + 13 * k]])) +
      P("sh-shadelit", poly([[x - 7.8 * k + ox, y + 13 * k], [x - 3.8 * k + ox, y + 5.4 * k], [x - 2.4 * k + ox, y + 5.4 * k], [x - 5.6 * k + ox, y + 13 * k]])) +
      E("sh-bulb", x + ox, y + 13.2 * k, 4.8 * k, 1.9 * k);
  }

  // ---- on the floor: the chest, the rack, the mat ----
  // The old chest on the floor in front of the back wall: its top (left
  // clear: the newest catch will lie there), an end where the eye sees one,
  // the front with its lid, bands, iron corners, the brass latch and worn
  // edges. x0, x1 across, h tall, from depth dB to its front at dF.
  function chest(g, x0, x1, h, dB, dF) {
    var r = rnd(31), s = "", f = g.plane(dF), w = x1 - x0, i;
    // the soft shadow it throws back up the wall's foot (scene.css turns it with the light), and the tight dark line where it meets the floor
    s += P("sh-cast", g.quad([[x0 + 4, -h * 0.7, dB - 0.01], [x1 - 4, -h * 0.7, dB - 0.01], [x1, 0, dF], [x0, 0, dF]]), ' filter="url(#sh-b3)"');
    s += P("sh-touch", g.quad([[x0 - 2, 0, dB - 0.006], [x1 + 2, 0, dB - 0.006], [x1 + 3, 0, dF + 0.012], [x0 - 2, 0, dF + 0.012]]), ' filter="url(#sh-b1)"');
    // an end, where the eye stands past it
    if (g.pt(x0, 0, dF)[0] > g.vx) s += P("sh-chside", g.quad([[x0, 0, dB], [x0, -h, dB], [x0, -h, dF], [x0, 0, dF]])) + P("sh-iron", g.quad([[x0, -h * 0.62, dB + (dF - dB) * 0.3], [x0, -h * 0.62, dB + (dF - dB) * 0.7], [x0, -h * 0.52, dB + (dF - dB) * 0.7], [x0, -h * 0.52, dB + (dF - dB) * 0.3]]));
    if (g.pt(x1, 0, dF)[0] < g.vx) s += P("sh-chside", g.quad([[x1, 0, dB], [x1, -h, dB], [x1, -h, dF], [x1, 0, dF]]));
    s += P("sh-chtop", g.quad([[x0, -h, dB], [x1, -h, dB], [x1, -h, dF], [x0, -h, dF]]));
    s += P("sh-chtoplit", g.quad([[x0, -h, dF - (dF - dB) * 0.16], [x1, -h, dF - (dF - dB) * 0.16], [x1, -h, dF], [x0, -h, dF]]));
    [[w * 0.18, w * 0.24], [w * 0.76, w * 0.82]].forEach(function (b) {
      s += P("sh-strap", g.quad([[x0 + b[0], -h, dB], [x0 + b[1], -h, dB], [x0 + b[1], -h, dF], [x0 + b[0], -h, dF]]));
    });
    // the front, square on at its own depth
    var fr = R("sh-chest", x0, -h, w, h) + R("sh-chlid", x0, -h, w, 11) + R("sh-chdark", x0, -h + 11, w, 2.2);
    for (i = 0; i < 4; i++) fr += R("sh-grain", x0 + 1, -h + 18 + i * 7 + (r() - 0.5) * 2, w - 2, 0.7);
    [[w * 0.18, w * 0.24], [w * 0.76, w * 0.82]].forEach(function (b) { fr += R("sh-strap", x0 + b[0], -h, b[1] - b[0], h); });
    [[x0, -h, 1, 1], [x1, -h, -1, 1], [x0, 0, 1, -1], [x1, 0, -1, -1]].forEach(function (c) {
      var x = c[0], y = c[1], dx = c[2], dy = c[3];
      fr += P("sh-iron", poly([[x, y], [x + dx * 9, y], [x + dx * 9, y + dy * 3], [x + dx * 3, y + dy * 3], [x + dx * 3, y + dy * 9], [x, y + dy * 9]]));
    });
    fr += R("sh-latch", x0 + w / 2 - 5.5, -h + 6, 11, 12, ' rx="1"') + R("sh-chdark", x0 + w / 2 - 1.8, -h + 12.5, 3.6, 3.6, ' rx=".8"');
    for (i = 0; i < 7; i++) { var wx = x0 + 6 + r() * (w - 14); fr += R("sh-scuff", wx, -h + 10.4 + r() * 1.2, 3 + r() * 9, 0.9 + r() * 0.6, ' rx=".4"'); }
    // the light on its top front edge, the shade low on the front and toward its far end
    fr += R("sh-propl", x0, -h, w, 1.1) + R("sh-propf", x0, -9, w, 9, ' fill="url(#sh-foot)"') + R("sh-propf", x1 - 3, -h, 3, h);
    s += "<g" + f + ">" + fr + "</g>";
    return '<g data-prop="chest">' + s + "</g>";
  }
  // The rods' floor rack: a wooden foot with its holes, a bar on the wall
  // with a clip for each rod, the rods standing between them. Its shadows
  // are soft and its own: one under the foot on the floor, one thin one
  // behind each rod (rod()), never a slab on the wall.
  function rack(g, rods, x0, x1, hF) {
    var dr = 0.06, s = "", i, rr = rnd(41), gap = (x1 - x0 - 8) / Math.max(1, RACK);
    s += P("sh-touch", g.quad([[x0 - 2, 0, 0.004], [x1 + 2, 0, 0.004], [x1 + 3, 0, dr + 0.016], [x0 - 2, 0, dr + 0.016]]), ' filter="url(#sh-b1)"');
    var cf = g.pt((x0 + x1) / 2, 0, dr * 0.5), ck = g.s(dr * 0.5) * g.sc;
    s += E("sh-cast", cf[0], cf[1], (x1 - x0) * 0.56 * ck, 5 * ck, ' filter="url(#sh-b3)"');
    // the bar on the wall and its clips
    var bar = R("sh-rack", x0 - 2, -120, x1 - x0 + 4, 7, ' rx="1"') + R("sh-propl", x0 - 2, -120, x1 - x0 + 4, 1.1) + R("sh-propf", x0 - 2, -114.6, x1 - x0 + 4, 1.6);
    var rodsSvg = "", clips = "";
    // stood so a bare rod stands between reels, each reel at its own height
    rods = rods.slice().sort(function (a, b) { return RACKED.indexOf(a.id) - RACKED.indexOf(b.id); });
    var nth = 0;
    rods.forEach(function (x, k) {
      var cx = x0 + 4 + gap * (k + 0.5) + (rr() - 0.5) * 1.2, lean = (rr() - 0.5) * 4 + (cx - (x0 + x1) / 2) * 0.06;
      var b0 = x.kind === "fly" && x.reel ? 3 - hF : 0;
      rodsSvg += rod(cx, x, lean, 1, x.reel ? [0, 20, 8, 22][nth++ % 4] : 0, b0);
      clips += R("sh-iron", cx + lean * ((117 + b0) / (x.ft * 22)) - 2.4, -118, 4.8, 2.6, ' rx=".6"');
    });
    s += "<g" + g.plane(0.004) + ">" + bar + "</g>";
    s += P("sh-racktop", g.quad([[x0, -hF, 0.004], [x1, -hF, 0.004], [x1, -hF, dr], [x0, -hF, dr]]));
    for (i = 0; i < RACK; i++) { var hp = g.pt(x0 + 4 + gap * (i + 0.5), -hF, dr * 0.55), hk = g.s(dr * 0.55) * g.sc; s += E("sh-rackhole", hp[0], hp[1], 2.4 * hk, 0.9 * hk); }
    s += "<g" + g.plane(0.03) + ">" + rodsSvg + clips + "</g>";
    s += "<g" + g.plane(dr) + ">" + R("sh-rack", x0, -hF, x1 - x0, hF, ' rx="1"') + R("sh-propl", x0, -hF, x1 - x0, 1) + R("sh-propf", x0, -3.4, x1 - x0, 3.4) + "</g>";
    if (g.pt(x0, 0, dr)[0] > g.vx) s += P("sh-chside", g.quad([[x0, 0, 0.004], [x0, -hF, 0.004], [x0, -hF, dr], [x0, 0, dr]]));
    return s;
  }

  // A spot: its painted things in a link to its place, on its own tap
  // ground (hits: [x0, y0, x1, y1] boxes in picture units, each its own,
  // never the box round a neighbour).
  function spotHtml(spot, inner, hits, glow, attr) {
    var ground = hits.map(function (h) { return R("sh-hit", h[0], h[1], h[2] - h[0], h[3] - h[1]); }).join("");
    return '<a href="' + spot.href + '" xlink:href="' + spot.href + '" tabindex="-1"' + (glow === spot.id ? " data-glow" : "") + ">" +
      '<g data-spot="' + spot.id + '"' + (attr || "") + ">" + ground + inner + "</g></a>";
  }
  function box(pts) {
    var b = [1e9, 1e9, -1e9, -1e9];
    pts.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); });
    return b;
  }
  function join(a, b, pad) { return [Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[2], b[2]) + pad, Math.max(a[3], b[3]) + pad]; }
  function meets(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }

  // paint(el, { owned: { kayaks, rods }, glow, today: "YYYY-MM-DD", pin: { id, dow, day } | null, top, under, going })
  // Draws one SVG with the six spots, and a plate by each, into el, fitted
  // to el's own shape. top: where the dock's foot is, in CSS pixels from the
  // top of el (the dock floats on the sky); a band of sky always shows
  // under it. under: how far up from el's foot the lines card usually
  // reaches, in CSS pixels; the floor runs on 20 px under its top edge, as
  // the water runs under the hero card. Day or night is not asked:
  // scene.css lights the room by the sky.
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

    // ---- where things stand. The sky from the top down to the house's
    // front: at least 52 CSS px of it under the dock, more on a tall screen.
    // Then the header over the door, a thin painted band, and the room from
    // the door's top to its threshold. We stand at the door line: the door's
    // own frame is the picture's (only the left jamb shows, a narrow near
    // edge), and the back wall is as tall as the room leaves it (K, how much
    // nearer the door is than the back wall, 1.45 to 1.9). The threshold
    // lies 20 px under the card's usual top edge (under), so the floor runs
    // on under it; but every way in stays over the card at its tallest (most:
    // a long name and a long pick), so where a short screen cannot have
    // both, the threshold rises and the driveway runs on under the card ----
    var top = (o.top > 0 ? o.top : 70) * u;
    var skyB = top + (52 + clamp((H / u - 560) * 0.1, 0, 14)) * u;
    var under = o.under > 40 ? o.under : 70, most = Math.max(under, o.most > 40 ? o.most : under), CT = H - under * u, CW = H - most * u;
    var OT = skyB + 9 * u, JL = 12 * u, BR = 298, EYE = 176, dB = 0.08, dF = 0.2;
    // the room's shape for a threshold at y: K, a wall unit in the picture
    // (sc), the eye's height (vy) and the back wall's foot (bb); and where
    // the chest's front stands on the floor (the lowest way in, its tag on it)
    function shape(y) { var sp = y - OT, K = clamp(sp / 280, 1.45, 1.9), k2 = sp / K / 280, vy = OT + K * (280 - EYE) * k2; return { K: K, sc: k2, vy: vy, bb: vy + EYE * k2 }; }
    function chestFoot(y) { var q = shape(y); return q.vy + (q.bb - q.vy) / (1 - dF * (1 - 1 / q.K)); }
    var OB = CT + 20 * u;
    if (chestFoot(OB) > CW - 8 * u) {
      var lo = OT + 120 * u, hi = OB;
      for (i = 0; i < 24; i++) { var mid = (lo + hi) / 2; if (chestFoot(mid) > CW - 8 * u) hi = mid; else lo = mid; }
      OB = lo;
    }
    var span = OB - OT, g = shape(OB);
    // the floor runs on past the threshold where the threshold had to rise,
    // to 20 px under the card's top: no edge closes the room off (FB: where
    // the floor ends; dN: its depth there, past the door's own plane)
    var FB = Math.max(OB, CT + 20 * u), dN = FB > OB ? Math.min(1.6, (1 - (g.bb - g.vy) / (FB - g.vy)) / (1 - 1 / g.K)) : 1;
    // a step left of the middle; in a shallow room further, so the door's
    // right jamb stays past the picture's edge and the right wall runs off it
    g.vx = Math.min(150, (g.K * BR - 404) / (g.K - 1));
    g.bl = JL;
    g.wd = (BR - JL) / g.sc;
    roomOf(g);
    var WD = g.wd, pt = g.pt, sc = g.sc;
    // The plates are things of the room: their type scales with it (11 CSS
    // px where a wall unit is a pixel), never under 10 px or over 12. px1:
    // a CSS px in wall units. CLR: the CSS px kept clear under a plate, so a
    // tap just under it is its own.
    var fs = Math.round(clamp((11 * sc) / u, 10, 12) * 10) / 10, px1 = u / sc, CLR = 12;
    var plateW = function (t) { return (t.length * 0.54 + 1.06) * fs * u; }, plateH = 1.6 * fs * u, tagH = 1.84 * fs * u;

    // ---- the floor: the chest big in the middle ground, a trunk's shape (its
    // front three times as long as it is tall, in the room's own units, so a
    // short screen never stretches it); the rack at the left against the wall ----
    // (never under 30 CSS px tall, so a thumb finds it on the smallest phone)
    var chH = Math.max(38, (30 * u) / (sc * g.s(dF))), cxm = g.xAt(176, dF), cx0 = cxm - chH * 1.5, cx1 = cxm + chH * 1.5;
    var cT = g.yAt(pt(0, -chH, dB)[1], 0);
    var rx0 = (13 - JL) / sc, rx1 = rx0 + 48, hF = 22;
    // ---- up the back wall: the plates under the calendar and the board
    // keep CLR over the chest's top; the calendar and the board stand on
    // them, each wider than its plate (the calendar grows wider than tall
    // where it must: cw across, ch up); the white kayak over them, the grey
    // over it, its bow under the ceiling ----
    // (and each big enough that its plate is well under half of it)
    var cw = clamp((1.08 * plateW("Seasons")) / (58 * sc), 1, 1.8), ch = Math.min(cw, 1.12);
    var cb = clamp(Math.max((1.08 * plateW("Crew")) / (84 * sc), Math.sqrt((plateW("Crew") * plateH) / (0.38 * 84 * 60 * sc * sc))), 1, 1.45);
    var plB = cT - CLR * px1, plT = plB - plateH / sc, calB = plT - 3 * px1, calT = calB - 76 * ch, bdT = calB - 60 * cb;
    var calX = (98 - JL) / sc, bdX = (246 - JL) / sc;
    // the kayaks across the wall (picture x; they hang on their brackets'
    // plane, dK out from the wall), each its keel clear over the calendar
    // and the board, the grey's brackets clear of the white's deck, the
    // grey's bow under the ceiling. Each keeps a kayak's shape, in the
    // room's own units (the grey a little the longer, as his are): as deep
    // as its length says; where the wall is short both shrink together
    // about the middle, never slimmer.
    var dK = 0.03, kmW = g.xAt(183, dK), kmG = g.xAt(182, dK), hlW = 105, hlG = 108;
    var fitK = 1, yW, yG, dG, dW, wX0, wX1, gX0, gX1;
    var onK = function (wallY) { return g.yAt(g.bb + wallY * sc, dK); };   // a wall height, on the kayaks' plane
    var uOf = function (px, a, b) { return (g.xAt(px, dK) - a) / (b - a); };
    function lowest(a, b, d, ua, ub) { var m = -1e9, k; for (k = 0; k <= 16; k++) m = Math.max(m, hullAt(a, b, 0, d, clamp(ua + ((ub - ua) * k) / 16, 0, 1)).keel); return m; }
    var calP = [98 - 29 * cw * sc, 98 + 29 * cw * sc], bdP = [246 - 42 * cb * sc, 246 + 42 * cb * sc];
    for (var tries = 0; tries < 14; tries++) {
      wX0 = kmW - hlW * fitK; wX1 = kmW + hlW * fitK; gX0 = kmG - hlG * fitK; gX1 = kmG + hlG * fitK;
      dW = (wX1 - wX0) * 0.146; dG = (gX1 - gX0) * 0.159;
      yW = Math.min(onK(calT - 4 * ch - 6) - lowest(wX0, wX1, dW, uOf(calP[0], wX0, wX1), uOf(calP[1], wX0, wX1)),
        onK(bdT - 6) - lowest(wX0, wX1, dW, uOf(bdP[0], wX0, wX1), uOf(bdP[1], wX0, wX1)));
      yG = 1e9;
      for (var bi = 0; bi < 2; bi++) {
        var tb = [0.3, 0.62][bi], bx = gX0 + (gX1 - gX0) * tb;
        yG = Math.min(yG, hullAt(wX0, wX1, yW, dW, (bx - wX0) / (wX1 - wX0)).top - 4 - 12 - hullAt(gX0, gX1, 0, dG, tb).keel);
      }
      if (yG - dG * 0.42 >= onK(-274) || fitK < 0.6) break;
      fitK *= 0.95;
    }
    // ---- the pegboard on the right wall, from near its corner toward you ----
    var px0 = BR + 8, px1p = Math.min(366, 390 - 18 * u), d0 = g.dAt(px0), d1 = g.dAt(px1p), dm = (d0 + d1) / 2, pyT = -204, pyB = -104;
    var sp = {}, lab = {}, own = {}, parts = [];
    SPOTS.forEach(function (x) { sp[x.id] = x; });
    // the door rolled up: its leading edge just in at the top, its sections back to dE
    var dDF = 0.985, dE = 0.57, yD = -278, Xd0 = g.xAt(JL, 1) - 6, Xd1 = WD - 22;
    var kw = kayak(wX0, wX1, yW, dW, false), kg = kayak(gX0, gX1, yG, dG, true);

    // ---- defs: the sky, the lights, the light by day, the board's specks ----
    var lampStops = function (a, b) { return '<stop offset="0" style="stop-color:var(--lampc);stop-opacity:' + a + '"/><stop offset=".45" style="stop-color:var(--lampc);stop-opacity:' + b + '"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/>'; };
    var BW = pt(WD, 0, 0)[0], ceilD = pt(0, -280, dE)[1], bt = pt(0, -280, 0)[1];
    var defs = "<defs>" +
      '<linearGradient id="sh-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + n1(skyB) + '"><stop offset="0" style="stop-color:var(--sky1)"/><stop offset=".7" style="stop-color:color-mix(in oklab,var(--sky1) 62%,var(--hz))"/><stop offset="1" style="stop-color:var(--hz)"/></linearGradient>' +
      '<radialGradient id="sh-glow"><stop offset="0" style="stop-color:var(--glowc);stop-opacity:1"/><stop offset=".28" style="stop-color:var(--glowc);stop-opacity:.5"/><stop offset="1" style="stop-color:var(--glowc);stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="sh-lamp">' + lampStops("1", ".42") + "</radialGradient>" +
      // a lamp's light falling down the wall: brightest just under it
      '<radialGradient id="sh-cone" cx=".5" cy=".5" r=".5" fx=".5" fy=".12">' + lampStops(".95", ".4") + "</radialGradient>" +
      // a strip's light down the wall under its kayak
      '<radialGradient id="sh-under" cx=".5" cy=".5" r=".5" fx=".5" fy=".04">' + lampStops("1", ".55") + "</radialGradient>" +
      // a hull's volume: its side turning away from the light into shade toward the keel
      '<linearGradient id="sh-hullfall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset=".45" style="stop-color:var(--shade);stop-opacity:.06"/><stop offset=".75" style="stop-color:var(--shade);stop-opacity:.26"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.58"/></linearGradient>' +
      // and up onto the belly of the hull over it: brightest at its foot
      '<radialGradient id="sh-up" cx=".5" cy=".5" r=".5" fx=".5" fy=".96">' + lampStops(".85", ".3") + "</radialGradient>" +
      // right under a strip the wall is nearly white with its light
      '<radialGradient id="sh-hot" cx=".5" cy=".5" r=".5" fx=".5" fy=".1"><stop offset="0" style="stop-color:color-mix(in oklab,var(--lampc) 55%,var(--lum));stop-opacity:1"/><stop offset=".5" style="stop-color:var(--lampc);stop-opacity:.6"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="sh-pool">' + lampStops(".62", ".24") + "</radialGradient>" +
      '<linearGradient id="sh-spill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--lampc);stop-opacity:.42"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/></linearGradient>' +
      // by day: the door's light, strongest on the near floor, gone by the back wall
      '<linearGradient id="sh-floorday" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(g.bb) + '" x2="0" y2="' + n1(FB) + '"><stop offset="0" style="stop-color:var(--hz);stop-opacity:0"/><stop offset=".38" style="stop-color:color-mix(in oklab,var(--sky1) 40%,var(--hz));stop-opacity:.34"/><stop offset=".72" style="stop-color:color-mix(in oklab,var(--hz) 40%,var(--lum));stop-opacity:.86"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--hz) 30%,var(--lum));stop-opacity:.96"/></linearGradient>' +
      // the back wall: lighter low and in the middle where the door's light lands, the top corners in shade
      '<radialGradient id="sh-wallfall" gradientUnits="userSpaceOnUse" cx="' + n1(JL + WD * sc * 0.44) + '" cy="' + n1(g.bb) + '" r="' + n1(Math.max(WD * sc * 0.8, 260 * sc)) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset=".55" style="stop-color:var(--shade);stop-opacity:.1"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.5"/></radialGradient>' +
      '<linearGradient id="sh-walllow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--hz);stop-opacity:0"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--hz) 50%,var(--lum));stop-opacity:.5"/></linearGradient>' +
      // the right wall: the door's light on its near end, shade toward the corner
      '<linearGradient id="sh-sidelit" gradientUnits="userSpaceOnUse" x1="' + n1(BW) + '" y1="0" x2="390" y2="0"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.6"/><stop offset=".75" style="stop-color:var(--shade);stop-opacity:.1"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="sh-pegfall" gradientUnits="userSpaceOnUse" x1="' + n1(px0) + '" y1="0" x2="' + n1(px1p) + '" y2="0"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.34"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="sh-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.5"/></linearGradient>' +
      // the door's underside: its leading edge catching the driveway's light, falling into the room's shade
      '<linearGradient id="sh-doorlight" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(OT) + '" x2="0" y2="' + n1(ceilD) + '"><stop offset="0" style="stop-color:color-mix(in oklab,var(--hz) 40%,var(--lum));stop-opacity:.5"/><stop offset=".4" style="stop-color:var(--hz);stop-opacity:.14"/><stop offset="1" style="stop-color:var(--hz);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="sh-doorfall" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(OT) + '" x2="0" y2="' + n1(ceilD) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.05"/><stop offset=".45" style="stop-color:var(--shade);stop-opacity:.34"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.8"/></linearGradient>' +
      // the ceiling past the door, deep in the room's shade, a little lighter at the back wall's lamp
      '<linearGradient id="sh-ceil" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(ceilD) + '" x2="0" y2="' + n1(bt) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.9"/><stop offset=".6" style="stop-color:var(--shade);stop-opacity:.56"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.28"/></linearGradient>' +
      // the eave's soft shadow down the header; the jamb's inner face lit by the sky, most near the ground
      '<linearGradient id="sh-eavefall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.6"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="sh-jambfall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in oklab,var(--hz) 60%,var(--r3));stop-opacity:.3"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--hz) 55%,var(--lum));stop-opacity:.8"/></linearGradient>' +
      // the back of the floor in the room's shade, the door's light gone before it gets there
      '<linearGradient id="sh-backfall" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(g.bb) + '" x2="0" y2="' + n1(pt(0, 0, 0.6)[1]) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:.7"/><stop offset=".45" style="stop-color:var(--shade);stop-opacity:.32"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      // a grey day's dimness falls on the far room and the ceiling (rain's the most), the near floor keeps the door's light
      '<linearGradient id="sh-greyfall" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(OT) + '" x2="0" y2="' + n1(FB) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:1"/><stop offset=".22" style="stop-color:var(--shade);stop-opacity:.6"/><stop offset=".6" style="stop-color:var(--shade);stop-opacity:.5"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:0"/></linearGradient>' +
      // the day's light falls off from the door: the room's far corners and its top in shade, the near floor the lightest (on the room itself: the things carry their own light)
      '<radialGradient id="sh-falloff" gradientUnits="userSpaceOnUse" cx="' + n1(g.vx + 30) + '" cy="' + n1(FB + 30 * u) + '" r="' + n1((FB - OT) * 1.18) + '"><stop offset="0" style="stop-color:var(--shade);stop-opacity:0"/><stop offset=".45" style="stop-color:var(--shade);stop-opacity:0"/><stop offset=".78" style="stop-color:var(--shade);stop-opacity:.44"/><stop offset="1" style="stop-color:var(--shade);stop-opacity:.8"/></radialGradient>' +
      // the wet driveway: the sky in it, brightest at the lip
      '<linearGradient id="sh-wetfall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in oklab,var(--sky2) 60%,var(--lum));stop-opacity:.7"/><stop offset="1" style="stop-color:var(--sky1);stop-opacity:.1"/></linearGradient>' +
      '<pattern id="sh-specks" width="9" height="7" patternUnits="userSpaceOnUse"><circle class="sh-specka" cx="1.5" cy="2" r=".55"/><circle class="sh-specka" cx="6.2" cy="1.1" r=".4"/><circle class="sh-specka" cx="4.1" cy="5.3" r=".6"/><circle class="sh-specka" cx="8" cy="4.6" r=".35"/></pattern>' +
      '<filter id="sh-b1" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".9"/></filter>' +
      '<filter id="sh-b3" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.6"/></filter>' +
      '<filter id="sh-b6" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="7 2.6"/></filter>' +
      "</defs>";

    // ---- outside: the real sky over the house, the far ridge, the firs ----
    s += R("sh-skyf", 0, 0, 390, skyB + 2, ' fill="url(#sh-sky)"');
    s += '<g class="w-lightpos"><circle r="150" fill="url(#sh-glow)" class="w-glow"/></g>';
    var st = "";
    for (i = 0; i < 28; i++) st += '<circle cx="' + n1(r() * 390) + '" cy="' + n1(3 + r() * r() * (skyB - 24)) + '" r="' + n1(0.35 + r() * r() * 0.75) + '" opacity="' + n1(0.35 + r() * 0.65) + '"/>';
    s += '<g class="w-stars">' + st + "</g>";
    var cl = "";
    for (i = 0; i < 5; i++) cl += E(i % 2 ? "w-cl-d" : "w-cl-l", r() * 390, 8 + r() * (skyB - 30), 60 + r() * 110, 2.5 + r() * 5);
    s += '<g class="w-clouds" filter="url(#sh-b6)">' + cl + "</g>";
    var fr = rnd(23), near = "";
    // the far ridge in the scene painter's own hand: soft swells of small rounded crowns
    s += E("w-skyglow", 195, skyB + 2, 300, 34, ' fill="url(#sh-lamp)"') + '<path class="w-l1" d="' + ridge(23, -6, 396, skyB + 2, 15) + '"/>';
    // the near firs, more of them to the right, none a pair
    [[10, 24], [27, 18], [214, 20], [236, 30], [258, 42], [281, 34], [305, 50], [329, 38], [352, 46], [377, 40]].forEach(function (c) { near += conifer(fr, c[0] + (fr() - 0.5) * 6, skyB + 3, c[1] + fr() * 8); });
    s += E("w-mist", 195, skyB - 2, 240, 6, ' filter="url(#sh-b6)"') + P("w-l2", near);

    // ---- the room: the ceiling, the right wall, the floor, the back wall ----
    var XL = -420;   // far past the jamb: the room is wider than its door
    s += P("sh-ceil", g.quad([[XL, -280, 0], [WD, -280, 0], [WD, -280, 1], [XL, -280, 1]]));
    s += P("sh-ceilsh", g.quad([[XL, -280, 0], [WD, -280, 0], [WD, -280, dE], [XL, -280, dE]]), ' fill="url(#sh-ceil)"');
    s += P("sh-sidew", g.quad([[WD, 0, 0], [WD, -280, 0], [WD, -280, 1], [WD, 0, 1]]), ' data-wall="right"');
    s += P("sh-floor", g.quad([[XL, 0, 0], [WD, 0, 0], [WD, 0, dN], [XL, 0, dN]]));
    var bw = "<g" + g.plane(0) + ">" + R("sh-wall", XL, -280, WD - XL, 280, " data-shop-wall");
    for (i = 1; i < 6; i++) bw += R("sh-seam", (WD * i) / 5 - 30 + (r() - 0.5) * 10, -280, 1.2, 270);
    bw += R("sh-wallsh", XL, -280, WD - XL, 280, ' fill="url(#sh-wallfall)"') + R("sh-ao", XL, -280, WD - XL, 8, ' filter="url(#sh-b1)"');
    bw += R("sh-curb", XL, -10, WD - XL, 10) + R("sh-curblit", XL, -10, WD - XL, 1) + "</g>";
    s += bw;
    // where the walls meet: a soft dark seam in the corner, the right wall's curb and its shade toward the corner
    s += P("sh-ao", g.quad([[WD - 3, 0, 0], [WD - 3, -280, 0], [WD, -280, 0.02], [WD, 0, 0.02]]), ' filter="url(#sh-b1)"');
    s += P("sh-curb", g.quad([[WD, 0, 0], [WD, -10, 0], [WD, -10, 1], [WD, 0, 1]])) + P("sh-sidesh", g.quad([[WD, 0, 0], [WD, -280, 0], [WD, -280, 1], [WD, 0, 1]]), ' fill="url(#sh-sidelit)"');
    // the floor in shade along the foot of the walls, where little light reaches
    s += P("sh-ao", g.quad([[XL, 0, 0], [WD, 0, 0], [WD, 0, 0.05], [XL, 0, 0.05]]), ' filter="url(#sh-b1)"');
    s += P("sh-floorback", g.quad([[XL, 0, 0], [WD, 0, 0], [WD, 0, 0.6], [XL, 0, 0.6]]), ' fill="url(#sh-backfall)"');
    // the concrete: its joints, a few old stains
    var jx = g.xAt(178, 0.5);
    s += P("sh-joint", g.quad([[jx, 0, 0], [jx + 1.6, 0, 0], [jx + 1.6, 0, 1], [jx, 0, 1]])) + P("sh-joint", g.quad([[XL, 0, 0.55], [WD, 0, 0.55], [WD, 0, 0.558], [XL, 0, 0.558]]));
    var fsd = rnd(13);
    for (i = 0; i < 6; i++) { var sp0 = pt(g.xAt(30 + fsd() * 330, 0.5), 0, 0.1 + fsd() * 0.75), sk = g.s(0.5) * sc; s += E("sh-stain", sp0[0], sp0[1], (8 + fsd() * 16) * sk, (1.6 + fsd() * 2.4) * sk, ' filter="url(#sh-b1)"'); }
    var fr0 = pt(g.xAt(40, 0.45), 0, 0.4), fr1 = pt(g.xAt(96, 0.45), 0, 0.5);
    s += '<rect class="sh-floorref" fill="none" x="' + n1(fr0[0]) + '" y="' + n1(fr0[1]) + '" width="' + n1(fr1[0] - fr0[0]) + '" height="' + n1(fr1[1] - fr0[1]) + '"/>';
    s += '<path class="sh-sidewref" fill="none" d="' + g.quad([[WD, -60, d0 + 0.05], [WD, -60, d1 - 0.05], [WD, -20, d1 - 0.05], [WD, -20, d0 + 0.05]]) + '"/>';

    // ---- overhead: only the door's leading edge and its first sections, on
    // their tracks. Its underside is a shaded thing with a lit edge, never a
    // grid of light: four sections from the header back, each with its
    // raised panels running back to the eye's point, a dark joint and its
    // hinges between them, all falling into the room's shade. The tracks run
    // on past the door's end to their hangers ----
    var nP = 4, dw = "", dj = "", sec = (dDF - dE) / nP, cw2 = (Xd1 - Xd0 - 16) / 4;
    for (i = 0; i < nP; i++) {
      var da = dDF - sec * i, db = da - sec, pn = da - sec * 0.18, pf = db + sec * 0.22;
      dw += P("sh-door", g.quad([[Xd0, yD, da], [Xd1, yD, da], [Xd1, yD, db], [Xd0, yD, db]]));
      for (var c = 0; c < 4; c++) {
        var px = Xd0 + 8 + cw2 * c + 4, qx = Xd0 + 8 + cw2 * (c + 1) - 4;
        dw += P("sh-doorrec", g.quad([[px - 2, yD, pn + 0.01], [qx + 2, yD, pn + 0.01], [qx + 2, yD, pf - 0.01], [px - 2, yD, pf - 0.01]]));
        dw += P("sh-doorpan", g.quad([[px, yD, pn], [qx, yD, pn], [qx, yD, pf], [px, yD, pf]]));
        dw += P("sh-doorpl", g.quad([[px, yD, pn], [qx, yD, pn], [qx, yD, pn - sec * 0.08], [px, yD, pn - sec * 0.08]]));
      }
      if (i < nP - 1) {
        dj += P("sh-doorseam", g.quad([[Xd0, yD, db + 0.006], [Xd1, yD, db + 0.006], [Xd1, yD, db - 0.004], [Xd0, yD, db - 0.004]]));
        [0.25, 0.5, 0.75].forEach(function (t) { var hx = Xd0 + (Xd1 - Xd0) * t; dj += P("sh-hinge", g.quad([[hx - 3.5, yD + 1, db + 0.012], [hx + 3.5, yD + 1, db + 0.012], [hx + 3.5, yD + 1, db - 0.012], [hx - 3.5, yD + 1, db - 0.012]])); });
      }
      // at each end of the section's joint, a roller in its track
      [[Xd0, -1], [Xd1, 1]].forEach(function (e) {
        var rp = g.pt(e[0] + e[1] * 3, yD + 3, db), rk = g.s(db) * sc;
        dj += P("sh-iron", g.quad([[e[0], yD, db + 0.016], [e[0] + e[1] * 7, yD, db + 0.016], [e[0] + e[1] * 7, yD, db - 0.012], [e[0], yD, db - 0.012]])) +
          E("sh-roller", rp[0], rp[1], 3 * rk, 2.2 * rk) + E("sh-ironlit", rp[0] - 0.8 * rk, rp[1] - 0.8 * rk, 1.1 * rk, 0.7 * rk);
      });
    }
    // the falloff into the room's shade, under the joints and hinges
    dw += P("sh-doorsh", g.quad([[Xd0, yD, dDF], [Xd1, yD, dDF], [Xd1, yD, dE], [Xd0, yD, dE]]), ' fill="url(#sh-doorfall)"');
    // by day its leading edge catches the driveway's light
    dw += '<g class="sh-day">' + P("sh-doorday", g.quad([[Xd0, yD, dDF], [Xd1, yD, dDF], [Xd1, yD, dE], [Xd0, yD, dE]]), ' fill="url(#sh-doorlight)"') + "</g>" + dj;
    // its leading edge: the bottom rail and its rubber seal, the light along it
    dw += P("sh-doorseal", g.quad([[Xd0, yD + 4, dDF], [Xd1, yD + 4, dDF], [Xd1, yD, dDF - 0.012], [Xd0, yD, dDF - 0.012]])) + P("sh-doorlit", g.quad([[Xd0, yD + 4, dDF], [Xd1, yD + 4, dDF], [Xd1, yD + 2.6, dDF], [Xd0, yD + 2.6, dDF]]));
    [[Xd0 - 3, -1], [Xd1 + 3, 1]].forEach(function (t) {
      var x = t[0], o2 = t[1];
      dw += P("sh-track", g.quad([[x, -280, 1.02], [x, -280, dE - 0.1], [x + o2 * 1.5, -268, dE - 0.1], [x + o2 * 1.5, -268, 1.02]])) +
        P("sh-tracklit", g.quad([[x + o2 * 1.5, -269.6, 1.02], [x + o2 * 1.5, -269.6, dE - 0.1], [x + o2 * 1.5, -268, dE - 0.1], [x + o2 * 1.5, -268, 1.02]]));
      [dE - 0.08, (dE + 1) / 2].forEach(function (d) { dw += P("sh-iron", g.quad([[x, -280, d], [x, -280, d + 0.012], [x + o2 * 7, -270, d + 0.012], [x + o2 * 7, -270, d]])); });
    });
    s += '<g class="sh-overhead">' + dw + "</g>";

    // ---- the day's light, in through the door (none after dark: .sh-day) ----
    // The near floor brightest, falling off to the back wall; and the sun
    // over your right shoulder lying through the door in a long patch (its
    // right edge the door's own shadow), up the back wall as far as the
    // sky's sun is low. How strong, how high: the sky's (scene.css).
    var sB = WD * 0.7, sOff = -WD * 0.16, sunF = g.quad([[XL * 0.2, 0, 1], [sB, 0, 1], [sB + sOff, 0, 0], [XL * 0.2, 0, 0]]);
    var sunW = "<g" + g.plane(0) + ">" + P("sh-shaftw", poly([[XL * 0.2, 0], [sB + sOff, 0], [sB + sOff - 34, -150], [XL * 0.2, -150]])) + "</g>";
    var day = R("sh-walllow", -2, g.bb - 150 * sc, BW + 2, 150 * sc, ' fill="url(#sh-walllow)"') +
      P("sh-floorlit", g.quad([[XL, 0, 0], [WD, 0, 0], [WD, 0, dN], [XL, 0, dN]]), ' fill="url(#sh-floorday)"') +
      '<g class="sh-shaft" filter="url(#sh-b3)">' + P("sh-shaftf", sunF) + sunW + "</g>";
    s += '<g class="sh-day">' + day + "</g>";
    // the strips under the kayaks: soft by day, strong after dark
    var hulls = [[gX0, gX1, yG, dG, true, kg], [wX0, wX1, yW, dW, false, kw]].slice(0, clamp(nK, 0, 2)), kds = [], sg = "";
    hulls.forEach(function (k) {
      var sy2 = k[5].keel(0.46) + 4, a = pt(k[0] + (k[1] - k[0]) * 0.18, sy2, dK), b = pt(k[0] + (k[1] - k[0]) * 0.74, sy2, dK);
      kds.push({ k: k, sy: sy2 });
      // the wash starts at the strip and falls down the wall, brightest just under it
      sg += E("sh-underlit", (a[0] + b[0]) / 2, a[1] + 38 * sc, (b[0] - a[0]) / 2 + 22 * sc, 42 * sc, ' fill="url(#sh-under)"') +
        E("sh-underhot", (a[0] + b[0]) / 2, a[1] + 13 * sc, (b[0] - a[0]) / 2 + 6 * sc, 17 * sc, ' fill="url(#sh-under)"') +
        E("sh-stripband", (a[0] + b[0]) / 2, a[1] + 6 * sc, (b[0] - a[0]) / 2 - 4 * sc, 9 * sc, ' fill="url(#sh-hot)"');
    });
    // their gold on the sealed floor at the foot of the wall
    var kc = (gX0 + gX1) / 2, kh = (gX1 - gX0) / 2;
    if (hulls.length) { var shn = pt(kc, 0, 0.06); sg += E("sh-sheen", shn[0], shn[1], kh * 0.8 * g.s(0.06) * sc, 6 * g.s(0.06) * sc, ' fill="url(#sh-pool)" filter="url(#sh-b3)"'); }
    s += '<g class="sh-stripglow">' + sg + "</g>";

    // ---- after dark: the lamps' light on the walls and the floor (.sh-lights follows --lamps) ----
    var lampX = (36 - JL) / sc, lampL = pt(lampX, -262, 0), lampR = pt(WD, -230, dm), kR = g.s(dm) * sc;
    var L1 = E("sh-wash", lampL[0] + 4 * sc, lampL[1] + 120 * sc, 70 * sc, 130 * sc, ' fill="url(#sh-cone)"') +
      E("sh-wash", lampR[0], lampR[1] + 110 * kR, 40 * kR, 120 * kR, ' fill="url(#sh-cone)"');
    var fp1 = pt(rx0 + (rx1 - rx0) / 2, 0, 0.12), fp2 = pt(kc, 0, 0.1), fp3 = pt(WD - 20, 0, dm);
    [[lampX + 4, 0.16], [WD - 8, dm + 0.12]].forEach(function (q) { var rp = pt(q[0], 0, q[1]), rk2 = g.s(q[1]) * sc; L1 += E("sh-refl", rp[0], rp[1] + 4 * rk2, 7 * rk2, 30 * rk2, ' fill="url(#sh-pool)" filter="url(#sh-b3)"'); });
    L1 += E("sh-pool", fp1[0], fp1[1], 60 * sc, 12 * sc, ' fill="url(#sh-pool)"') + E("sh-pool", fp2[0], fp2[1], 150 * sc, 20 * sc, ' fill="url(#sh-pool)"') + E("sh-pool", fp3[0], fp3[1], 34 * kR, 22 * kR, ' fill="url(#sh-pool)"');
    // and, as on the water under the pier's lamps, each light's reflection
    // runs toward you down the sealed floor in broken streaks
    var ladder = function (x, w) {
      var o2 = "", k;
      for (k = 0; k < 5; k++) { var d = 0.09 + k * 0.08, q = pt(x + (k % 2 ? 1.5 : -1), 0, d), kk = g.s(d) * sc; o2 += E("sh-streak", q[0], q[1], w * (0.6 + k * 0.22) * kk, (1.8 + k * 0.6) * kk, ' fill="url(#sh-lamp)" opacity="' + n1(0.9 - k * 0.15) + '"'); }
      return o2;
    };
    // and after dark each strip floods the wall under its kayak, as his do
    kds.forEach(function (e) {
      var a = pt(e.k[0] + (e.k[1] - e.k[0]) * 0.2, e.sy, dK), b = pt(e.k[0] + (e.k[1] - e.k[0]) * 0.72, e.sy, dK);
      L1 += E("sh-wash", (a[0] + b[0]) / 2, a[1] + 34 * sc, (b[0] - a[0]) / 2 + 40 * sc, 62 * sc, ' fill="url(#sh-under)"');
    });
    L1 += ladder(lampX + 6, 10);
    kds.forEach(function (e) { L1 += ladder((e.k[0] + e.k[1]) / 2 - 6, (e.k[1] - e.k[0]) * 0.14); });
    L1 += P("sh-ceilwash", g.quad([[XL, -280, 0], [WD, -280, 0], [WD, -280, dE], [XL, -280, dE]])) + P("sh-doorwash", g.quad([[Xd0, yD, dE], [Xd1, yD, dE], [Xd1, yD, dDF], [Xd0, yD, dDF]]));
    // ---- the mat on the floor before the chest: a border, a few contour
    // lines like a lake chart's (no mark, no logo), lying in perspective ----
    // (long, as his runs toward the door: from the chest to a little short of the card's top)
    var mx0 = cx0 - 2, mx1 = cx1 + 4, m0 = dF + 0.012, mw = mx1 - mx0;
    var mN = (CT - 36 * u - g.vy) / (g.bb - g.vy), m1 = clamp((1 - 1 / mN) / (1 - 1 / g.K), dF + 0.3, 0.9);
    s += P("sh-touch", g.quad([[mx0 - 1, 0, m0 - 0.005], [mx1 + 1, 0, m0 - 0.005], [mx1 + 3, 0, m1 + 0.01], [mx0 - 3, 0, m1 + 0.01]]), ' filter="url(#sh-b1)"');
    s += P("sh-mat", g.quad([[mx0, 0, m0], [mx1, 0, m0], [mx1 + 2, 0, m1], [mx0 - 2, 0, m1]])) + P("sh-matb", g.quad([[mx0 + mw * 0.06, 0, m0 + 0.03], [mx1 - mw * 0.06, 0, m0 + 0.03], [mx1 - mw * 0.05, 0, m1 - 0.04], [mx0 + mw * 0.05, 0, m1 - 0.04]]));
    var weave = "", mr = rnd(57);
    for (i = 1; i < 7; i++) {
      var wd2 = m0 + 0.04 + ((m1 - m0 - 0.09) * i) / 7, wph = mr() * 6, am = 0.01 + mr() * 0.012, fw = [], bk = [];
      for (var t2 = 0; t2 <= 16; t2++) {
        var xl = mx0 + mw * 0.07, xr = mx1 - mw * 0.07, x2 = xl + ((xr - xl) * t2) / 16, dd = wd2 + am * Math.sin(t2 * 0.55 + wph) + am * 0.5 * Math.sin(t2 * 1.3 + wph * 2);
        fw.push(pt(x2, 0, dd)); bk.unshift(pt(x2, 0, dd + 0.004));
      }
      weave += P("sh-matw", smooth(fw.concat(bk)));
    }
    s += weave + P("sh-propl", g.quad([[mx0 - 2, 0, m1 - 0.006], [mx1 + 2, 0, m1 - 0.006], [mx1 + 2, 0, m1], [mx0 - 2, 0, m1]]));
    // (the lamps' light and reflections fall on the mat too)
    s += '<g class="sh-lights" data-shop-light>' + L1 + "</g>";

    // ---- his things, each a way in ----
    // the kayaks on their brackets, the grey one over the white one, each
    // with its warm strip on the wall under it
    var racks = "", ky = "", strips = "";
    kds.forEach(function (e) {
      var k = e.k, id = k[4] ? "grey" : "white";
      [0.3, 0.62].forEach(function (t) { var bx = k[0] + (k[1] - k[0]) * t; racks += bracket(id, bx, k[5].keel(t), k[4] ? 12 : 14); });
      var sa = k[0] + (k[1] - k[0]) * 0.2, sb2 = k[0] + (k[1] - k[0]) * 0.72;
      strips += R("sh-stripbloom", sa, e.sy - 2.4, sb2 - sa, 6, ' rx="3" filter="url(#sh-b1)"') + R("sh-strip", sa + 4, e.sy - 0.4, sb2 - sa - 8, 2.2, ' rx="1"');
      ky += k[5].html + E("sh-bellyglow", (k[0] + k[1]) / 2, e.sy - k[3] * 0.3, (k[1] - k[0]) * 0.38, k[3] * 0.34, ' fill="url(#sh-up)"');
    });
    if (kds.length) parts.push({ spot: sp.kayaks, inner: "<g" + g.plane(dK) + ">" + racks + strips + ky + "</g>" });
    // the calendar and the corkboard on the back wall, clear of every bracket
    own.calendar = box([pt(calX - 29 * cw, calB - 76 * ch, 0), pt(calX + 29 * cw, calB + 1, 0)]);
    parts.push({ spot: sp.calendar, inner: "<g" + g.plane(0) + ">" + scaled(ch, calX, calB, calendar(today, calX, calB, (58 * cw) / ch)) + "</g>", attr: ' data-month="' + today.y + "-" + pad(today.m) + '"' });
    own.board = box([pt(bdX - 42 * cb, calB - 60 * cb, 0), pt(bdX + 42 * cb, calB + 1, 0)]);
    parts.push({ spot: sp.board, inner: "<g" + g.plane(0) + ">" + scaled(cb, bdX, calB, board(o.pin || null, bdX, calB)) + "</g>" });
    // the rods in their floor rack against the wall at the left
    var rods = KIT.rods.slice(0, clamp(nR, 0, RACK)), tallest = 0;
    rods.forEach(function (x) { tallest = Math.max(tallest, x.ft * 22); });
    own.rods = box([pt(rx0 - 2, -tallest - 4, 0.03), pt(rx1 + 2, 0, 0.07)]);
    parts.push({ spot: sp.rods, inner: rack(g, rods, rx0, rx1, hF), attr: ' data-rack data-holds="' + RACK + '"' });
    // the pegboard on the right wall
    var peg = pegboard(g, d0, d1, pyT, pyB);
    own.pegboard = box([pt(WD, pyT - 5, d0 - 0.02), pt(WD, pyB + 6, d1 + 0.02), pt(WD, pyT - 5, d1 + 0.02), pt(WD - 10, pyT + 10, d1), pt(WD, pyB + 8, (d0 + d1) / 2)]);
    parts.push({ spot: sp.pegboard, inner: peg.html, attr: ' data-on-wall="right"' });
    // the old chest
    own.chest = box([pt(cx0, -chH, dB), pt(cx1, -chH, dB), pt(cx0, 0, dF), pt(cx1, 0, dF)]);
    parts.push({ spot: sp.chest, inner: chest(g, cx0, cx1, chH, dB, dF) });
    // The kayaks' own ground is the hulls' in three stretches (stern, middle,
    // bow), each as deep as the hulls are there, so it never reaches down
    // over the calendar or the board: a box round both would.
    if (kds.length) {
      var cuts = [-1e9, calP[1] + 3, bdP[0] - 3, 1e9], segs = [null, null, null];
      var addPt = function (p) { for (var q = 0; q < 3; q++) if (p[0] >= cuts[q] && p[0] < cuts[q + 1]) segs[q] = segs[q] ? join(segs[q], [p[0], p[1], p[0], p[1]], 0) : [p[0], p[1], p[0], p[1]]; };
      kds.forEach(function (e) {
        var k = e.k, j;
        for (j = 0; j <= 48; j++) { var h = hullAt(k[0], k[1], k[2], k[3], j / 48); addPt(pt(h.x, h.top, dK)); addPt(pt(h.x, h.keel, dK)); }
        addPt(pt(k[1] + (k[1] - k[0]) * 0.035, k[2] - k[3] * 0.42, dK)); addPt(pt(k[0] - (k[1] - k[0]) * 0.012, k[2], dK));
        [0.3, 0.62].forEach(function (t) { addPt(pt(k[0] + (k[1] - k[0]) * t, k[5].keel(t) + 15, dK)); });
        addPt(pt(k[0] + (k[1] - k[0]) * 0.2, e.sy + 4, dK)); addPt(pt(k[0] + (k[1] - k[0]) * 0.72, e.sy + 4, dK));
      });
      own.kayaks = segs.filter(Boolean).map(function (b) { return [b[0] - 1, b[1] - 1, b[2] + 1, b[3] + 1]; });
    }
    ["calendar", "board", "rods", "pegboard", "chest"].forEach(function (id) { if (own[id]) own[id] = [own[id]]; });

    // ---- the plates: few, small and part of the room, each by its thing.
    // On the back wall a plate screwed flat under what it names; Gear hangs
    // by its cord from the hook under the pegboard; the two floor things
    // wear a tag tied to them (the rack's foot, the chest's lid). lit: how
    // much of the room's light falls where it hangs after dark (scene.css) ----
    function plate(id, cx, y, hang, lit) {
      var w = plateW(sp[id].label), h = hang ? tagH : plateH, x0 = clamp(cx - w / 2, 4 * u, 390 - 4 * u - w);
      lab[id] = { x: x0 + w / 2, y: y, box: [x0, y, x0 + w, y + h], hang: hang ? Math.max(4, Math.round((hang / u) * 10) / 10) : 0, lit: lit };
    }
    if (kds.length) { var tk = kds[kds.length - 1], tu = 0.46, tp = pt(tk.k[0] + (tk.k[1] - tk.k[0]) * tu, tk.sy + 4, dK); plate("kayaks", tp[0], tp[1] + 4 * u, 0, "hi"); }
    plate("calendar", JL + calX * sc, g.bb + plT * sc, 0, "lo");
    plate("board", JL + bdX * sc, g.bb + plT * sc, 0, "lo");
    // (it hangs clear of the board's lowest corner, the cord as long as that needs)
    var gy = Math.max(peg.nail[1] + 5 * u, peg.foot + 2 * u);
    plate("pegboard", peg.nail[0], gy, gy - peg.nail[1], "lo");
    var ft = pt((rx0 + rx1) / 2, -hF, 0.06);
    plate("rods", ft[0], ft[1] + 4 * u, 4 * u, "lo");
    // (tied at the lid's edge, it hangs on the front below the latch's foot)
    var lid = pt(cx0 + (cx1 - cx0) * 0.28, -chH + 11.5, dF), lf = pt(cx0, -chH + 19.5, dF);
    plate("chest", lid[0], lf[1], lf[1] - lid[1], "lo");

    // Each plate's ring widens its tap toward a thumb's 44 px (11 px over
    // it, 14 under, 6 at the sides), cut back where it would reach a
    // neighbour's thing (to its edge) or a neighbour's plate (halfway), so
    // it never takes their taps. (Its thing's own ground, below, carries the
    // rest of a thumb's square: a deeper ring would lie over the words
    // painted on the thing, the month, the pinned day, or the hooks.)
    var ringOf = {};
    SPOTS.forEach(function (x) {
      var id = x.id, a = lab[id] && lab[id].box;
      if (!a) return;
      var R4 = [11, 6, 14, 6];   // top, right, bottom, left, in CSS px
      // Gear's ring stops under the board: its hooks stay the pegboard's own
      if (id === "pegboard") R4[0] = Math.min(R4[0], (a[1] - peg.foot) / u - 1);
      SPOTS.forEach(function (y) {
        if (y.id === id) return;
        var obs = (own[y.id] || []).map(function (b) { return [b, 1]; });
        if (lab[y.id]) obs.push([lab[y.id].box, 0.5]);
        obs.forEach(function (q) {
          var b = q[0], f = q[1];
          if (b[0] < a[2] + R4[1] * u && b[2] > a[0] - R4[3] * u) {
            if (b[3] <= a[1] + 0.5) R4[0] = Math.min(R4[0], ((a[1] - b[3]) * f) / u - 1);
            else if (b[1] >= a[3] - 0.5) R4[2] = Math.min(R4[2], ((b[1] - a[3]) * f) / u - 1);
          }
          if (b[1] < a[3] + R4[2] * u && b[3] > a[1] - R4[0] * u) {
            if (b[2] <= a[0] + 0.5) R4[3] = Math.min(R4[3], ((a[0] - b[2]) * f) / u - 1);
            else if (b[0] >= a[2] - 0.5) R4[1] = Math.min(R4[1], ((b[0] - a[2]) * f) / u - 1);
          }
        });
      });
      R4 = R4.map(function (v) { return Math.max(0, Math.floor(v)); });
      ringOf[id] = R4;
      lab[id].tap = [a[0] - R4[3] * u, a[1] - R4[0] * u, a[2] + R4[1] * u, a[3] + R4[2] * u];
    });

    // A thing a thumb can find: its tap ground is its own drawn box, grown
    // to 46 CSS px each way about its middle where the wall is free. It
    // never lies over a neighbour's thing, a neighbour's plate and its ring,
    // or a neighbour's ground; what it gives up on one side it takes on the other.
    var tb = {};
    function thumb(id, b) {
      var need = 46 * u, others = [];
      SPOTS.forEach(function (x) {
        if (x.id === id) return;
        (own[x.id] || []).forEach(function (q) { others.push(q); });
        if (lab[x.id]) others.push(lab[x.id].tap);
        (tb[x.id] || []).forEach(function (q) { others.push(q); });
      });
      function fitIn(t) {
        others.forEach(function (n) {
          if (!meets(n, t)) return;
          var gap = [b[1] - n[3], n[1] - b[3], b[0] - n[2], n[0] - b[2]], k = gap.indexOf(Math.max.apply(null, gap));
          if (k === 0) t[1] = Math.max(t[1], Math.min(n[3], b[1]));
          else if (k === 1) t[3] = Math.min(t[3], Math.max(n[1], b[3]));
          else if (k === 2) t[0] = Math.max(t[0], Math.min(n[2], b[0]));
          else t[2] = Math.min(t[2], Math.max(n[0], b[2]));
        });
        return t;
      }
      // whatever still reaches a neighbour gives way on the side that keeps the most of it
      function strict(t) {
        others.forEach(function (n) {
          if (!meets(n, t)) return;
          var opts = [[t[0], n[3], t[2], t[3]], [t[0], t[1], t[2], n[1]], [n[2], t[1], t[2], t[3]], [t[0], t[1], n[0], t[3]]], best = null, area = -1;
          opts.forEach(function (q) { var a = Math.max(0, q[2] - q[0]) * Math.max(0, q[3] - q[1]); if (a > area) { area = a; best = q; } });
          t = best;
        });
        return t;
      }
      var gx = Math.max(0, need - (b[2] - b[0])) / 2, gy = Math.max(0, need - (b[3] - b[1])) / 2;
      var t = fitIn([b[0] - gx, b[1] - gy, b[2] + gx, b[3] + gy]);
      if (t[3] - t[1] < need) t = fitIn([t[0], Math.min(t[1], t[3] - need), t[2], Math.max(t[3], t[1] + need)]);
      if (t[2] - t[0] < need) t = fitIn([Math.min(t[0], t[2] - need), t[1], Math.max(t[2], t[0] + need), t[3]]);
      t = strict(t);
      return t[2] - t[0] > 1 && t[3] - t[1] > 1 ? t : null;
    }
    SPOTS.forEach(function (x) {
      if (!own[x.id]) return;
      tb[x.id] = x.id === "kayaks" ? own.kayaks.map(function (b) { return thumb("kayaks", b); }).filter(Boolean) : [thumb(x.id, own[x.id][0])].filter(Boolean);
    });
    // drawn back to front: the wall's things, then the rack, the pegboard and the chest before them
    var room = "";
    parts.forEach(function (q) { room += spotHtml(q.spot, q.inner, tb[q.spot.id] || [], o.glow, q.attr); });
    // (the day's light falling off from the door lies on the room, under his things)
    s += R("sh-falloff", 0, OT, 390, FB - OT, ' fill="url(#sh-falloff)"') + room;

    // ---- the sun on the things standing in its patch ----
    s += '<g class="sh-day"><g class="sh-shaft sh-onprops" filter="url(#sh-b3)">' + P("sh-shaftf", sunF) + sunW + "</g></g>";
    // ---- a grey day is a dimmer room (--roomdim); rain a cooler, darker one
    // (--rain); and the day's air between you and the back wall, so the far
    // is paler than the near things in front of it ----
    s += R("sh-dim", 0, OT, 390, FB - OT, ' fill="url(#sh-greyfall)"') + R("sh-raindim", 0, OT, 390, FB - OT, ' fill="url(#sh-greyfall)"') + R("sh-haze", JL, bt, BW - JL, g.bb - bt);
    // ---- after dark, in the air: the lamps' light falling on what is under them, their halos ----
    var L2 = E("sh-cone", lampL[0] + 4 * sc, lampL[1] + 104 * sc, 60 * sc, 112 * sc, ' fill="url(#sh-cone)"') +
      E("sh-cone sh-coner", lampR[0] - 4 * kR, lampR[1] + 84 * kR, 32 * kR, 90 * kR, ' fill="url(#sh-cone)"') +
      E("sh-halo", lampL[0], lampL[1] + 13 * sc, 24 * sc, 15 * sc, ' fill="url(#sh-lamp)"') + E("sh-halo", lampR[0] - 6 * kR, lampR[1] + 13 * kR, 21 * kR, 14 * kR, ' fill="url(#sh-lamp)"') +
      // the right lamp's light on the face of the pegboard under it
      P("sh-pegwash", g.quad([[WD, pyT - 4, d0 - 0.02], [WD, pyT - 4, d1 + 0.02], [WD, pyB + 4, d1 + 0.02], [WD, pyB + 4, d0 - 0.02]]), ' fill="url(#sh-cone)"');
    s += '<g class="sh-lights sh-air" data-shop-light>' + L2 + "</g>";
    // the lamps themselves, in front of their own glow: one on the back wall
    // over the rods, one on the right wall over the pegboard
    s += "<g" + g.plane(0) + ' data-lamp="' + n1(lampL[0]) + "," + n1(lampL[1] + 13 * sc) + '">' + sconce(lampX, -262, 1, 1) + "</g>" +
      '<g data-lamp="' + n1(lampR[0] - 6 * kR) + "," + n1(lampR[1] + 13 * kR) + '">' + sconce(lampR[0], lampR[1], kR, -1) + "</g>";

    // ---- nearest of all: the house's front over the door, the jamb, the driveway ----
    // The header is a thin painted band: the eave's soft shadow over it, a
    // siding course, its trim lit by the driveway at its foot. The jamb down
    // the left is a narrow near-dark edge, its inner face catching the sky.
    // Then the driveway past the threshold, under the card's top edge: no
    // ruled lip closes the room off; the floor runs on under the card.
    var hH = OT - skyB;
    var nearH = '<g class="sh-near">' + R("sh-header", -2, skyB, 394, hH + 0.5) + R("sh-eave", -2, skyB, 394, hH * 0.6, ' fill="url(#sh-eavefall)"') +
      R("sh-siding", -2, skyB + hH * 0.42, 394, 0.8) + R("sh-seallit", -2, OT - 2, 394, 2) +
      R("sh-frame2", -2, OT, JL + 2, OB - OT) + R("sh-jamblit", JL - 1.6 * u, OT, 1.6 * u, OB - OT, ' fill="url(#sh-jambfall)"') + R("sh-jambedge", JL - 0.6, OT, 0.6, OB - OT);
    nearH += R("sh-apron", -2, FB, 394, H - FB + 2) + R("sh-apronlit", -2, FB + 3, 394, H - FB) + "</g>";
    s += nearH;
    s += '<g class="sh-lights" data-shop-light>' + R("sh-spill", -2, FB, 394, H - FB + 2, ' fill="url(#sh-spill)"') + "</g>";
    // ---- rain (--rain): the near floor is wet with the sky in it, and the
    // room is cooler and darker (above); the rain itself falls outside, as
    // the scenes' own grain (.sc-rain) over the sky and the driveway, never
    // under the roof (the layers follow the picture, after the svg) ----
    var rr2 = rnd(71), wet = "";
    var wy = pt(0, 0, 0.92)[1];
    wet += R("sh-wetsheen", -2, wy, 394, FB - wy, ' fill="url(#sh-wetfall)"') + R("sh-wetsheen", -2, FB + 2.6, 394, H - FB, ' fill="url(#sh-wetfall)"');
    for (i = 0; i < 9; i++) { var wx2 = rr2() * 380, wl = 20 + rr2() * 60; wet += R("sh-wetglint", wx2, (i % 2 ? FB + 4 + rr2() * 10 * u : wy + rr2() * (FB - wy - 3)), wl, 0.9 * u, ' rx=".4"'); }
    s += '<g class="sh-wet">' + wet + "</g>";

    var svg = '<svg class="shop-art" viewBox="0 0 390 ' + H + '" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
      ' aria-hidden="true" focusable="false" data-h="' + H + '" data-eye="' + n1(g.vx) + "," + n1(g.vy) + '">' + defs + s + "</svg>";
    // the plates in the order the eye reads the picture: top to bottom, left to right
    var order = SPOTS.filter(function (x) { return lab[x.id]; }).sort(function (a, b) {
      // (a plate's middle against another's: on one line when they are within a plate's height)
      var A = lab[a.id], B = lab[b.id], ma = (A.box[1] + A.box[3]) / 2, mb = (B.box[1] + B.box[3]) / 2;
      return Math.abs(ma - mb) < A.box[3] - A.box[1] ? A.x - B.x : ma - mb;
    });
    var tags = order.map(function (x) {
      var p = lab[x.id], R4 = ringOf[x.id];
      return '<a class="shop-tag" href="' + x.href + '" data-spot-label="' + x.id + '"' + (p.hang ? " data-hang" : "") + ' data-lit="' + p.lit + '" style="left:' + Math.round((p.x / 390) * 10000) / 100 + "%;top:" + Math.round((p.y / H) * 10000) / 100 + "%;--fs:" + fs + "px;" +
        ["--rt:", "--rr:", "--rb:", "--rl:"].map(function (k, j) { return k + R4[j] + "px"; }).join(";") + (p.hang ? ";--cord:" + p.hang + "px" : "") + '">' + esc(x.label) + "</a>";
    }).join("");
    var going = o.going > 0 ? '<a class="chip shop-going" href="#/trips" data-shop-going style="top:' + Math.round(((top + skyB) / 2 / H) * 10000) / 100 + '%"><i></i><span>' +
      o.going + (o.going === 1 ? " card" : " cards") + " in this trip</span></a>" : "";
    var pc = function (y) { return Math.round((y / H) * 10000) / 100 + "%"; };
    var rainHtml = '<div class="sc-rain sh-rainband" data-rain style="top:0;height:' + pc(skyB) + '"></div><div class="sc-rain sh-rainband" data-rain style="top:' + pc(FB) + ';bottom:0"></div>';
    // The trip chip rides the sky at the top of the picture, so it comes
    // first for a keyboard: the order of the tab key is the order of the eye.
    el.innerHTML = svg + rainHtml + going + tags;
    el.setAttribute("data-painted", pw + "x" + ph);
    return { hooks: peg.hooks };
  }

  RIG.shop = { lines: lines, line: line, learnFirst: learnFirst, nextSeason: nextSeason, paint: paint, spots: SPOTS, kit: KIT, rack: RACK };
})(typeof window !== "undefined" ? window : globalThis);
