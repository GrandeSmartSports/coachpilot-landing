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

  // Today's read in pieces, for a row with no room for all of it: which
  // words step down at which step (drop), so the time window never has to.
  // 1 the part of the day (the time says it), 2 "No river reading yet" to
  // "No reading", 3 the day's short name (abbr: Wed; tomorrow's is its
  // weekday's), 4 "best", 5 the day words, whole. The pieces are the line
  // word for word (abbr is not a word of it). null: nothing to step (no day
  // words and no time at the end).
  var WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var HOURS = /(best )?((?:until )?\d{1,2}(?::\d\d)?(?: [AP]M)?(?: to \d{1,2}(?::\d\d)?)? [AP]M)$/;
  function readParts(line, lead, iso) {
    line = String(line || "");
    lead = lead && line.indexOf(lead) === 0 ? String(lead) : "";
    var call = line.slice(lead.length), m = HOURS.exec(call), say = m ? call.slice(0, m.index) : call;
    if (!lead && !m) return null;
    var out = { lead: [], say: [], time: [] };
    if (lead) {
      var d = /^(Tomorrow|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)( (?:morning|afternoon|evening))?([,:] )$/.exec(lead);
      var day = d && d[1] === "Tomorrow" ? dayOf(iso) : null;
      var abbr = !d ? "" : d[1] !== "Tomorrow" ? d[1].slice(0, 3) : day ? WEEK[plus(day, 0).dow].slice(0, 3) : "";
      if (!d) out.lead.push({ t: lead });
      else {
        out.lead.push(abbr ? { t: d[1], drop: 3 } : { t: d[1] });
        if (abbr) out.lead.push({ abbr: abbr });
        if (d[2]) out.lead.push({ t: d[2], drop: 1 });
        out.lead.push({ t: d[3] });
      }
    }
    var no = /^No river reading yet/.exec(say), rest = no ? say.slice(no[0].length) : say;
    if (no) out.say.push({ t: "No " }, { t: "river ", drop: 2 }, { t: "reading" }, { t: " yet", drop: 2 });
    if (rest) out.say.push({ t: rest });
    if (m) {
      if (m[1]) out.time.push({ t: m[1], drop: 4 });
      out.time.push({ t: m[2] });
    }
    return out;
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

  // ===================== the picture ========================================
  // The shop is a painting of Coach's own garage: his picture of 11/27,
  // repainted (the jerseys, the logos, the paddle, the net and the bins left
  // out), one for each light: golden (dawn and golden hour), bright (a blue
  // sky), rain (overcast and rain) and night (night, first light and dusk:
  // the skies the app goes dark for, the lamps on).
  // scene.css shows the sky's own one by the root's [data-sky], so a change
  // of sky swaps it with no repaint, and a picture is asked for only when
  // its sky comes. This painter places it: the six things fit between the
  // dock and the lines card at the largest size that fits, each with its tap
  // area and a small plate, all in the picture's own pixels; over the door's
  // top, a band of the live sky, the painting's top fading into it.

  // What he owns, as data: only what a source says he has, and no brand, no
  // model name, no number. Each entry names its source. (The picture is his
  // own garage; anything the shop adds live comes from here.)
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
  var rnd, n1;
  function borrow() {
    var t = RIG.water && RIG.water.tools;
    if (!t) throw new Error("the scene painter (rigs/scene.js) is not loaded");
    rnd = t.rnd; n1 = t.n;
  }
  function R(cls, x, y, w, h, extra) { return '<rect class="' + cls + '" x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(w) + '" height="' + n1(h) + '"' + (extra || "") + "/>"; }
  function E(cls, cx, cy, rx, ry, extra) { return '<ellipse class="' + cls + '" cx="' + n1(cx) + '" cy="' + n1(cy) + '" rx="' + n1(rx) + '" ry="' + n1(ry) + '"' + (extra || "") + "/>"; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Which picture each of the eight skies shows (scene.css says the same,
  // by [data-sky]; the tests hold the two to each other). Every sky the app
  // goes dark for (sky.js: dark) shows the lamp-lit night picture, so dusk
  // never shows a sunlit floor under its stars.
  var PICS = { night: "img/shop-night.webp", firstLight: "img/shop-night.webp", dawn: "img/shop-golden.webp", golden: "img/shop-golden.webp",
    dusk: "img/shop-night.webp", bright: "img/shop-bright.webp", overcast: "img/shop-rain.webp", rain: "img/shop-rain.webp" };

  // Where things are in the picture, in its own pixels (the masters are 1080
  // by 1920; the webp files are the same picture at 900 by 1600). rect: the
  // thing, all of which its tap area holds (the kayaks, the corkboard and
  // the calendar take in the night picture's too: a little higher and to the
  // right there; only the night bows' last pixels past 782 are left to the
  // corkboard and the calendar, whose column at 320 wide is a thumb's width
  // at most). key: what no plate may lie on (the hulls, stepped down along
  // the grey one's sloping deck; the reels; the corkboard's face; the
  // pegboard's face; the chest's face; the calendar's sheet).
  // plate: where its plate goes, [x, y, ax, ay]: the point, and which part
  // of the plate is on it (ax 0 its left, .5 its middle, 1 its right; ay 0
  // its top, 1 its foot), beside its thing or on its lower edge, never on a
  // key. keep: the six things, all of which must show; above them the door's
  // underside, below them the floor and the mat, which run on under the card.
  var ROOM = { w: 1080, h: 1920, keep: [0, 290, 1080, 1230], things: {
    kayaks: { rect: [163, 418, 782, 846], key: [[165, 418, 600, 810], [600, 512, 700, 810], [700, 538, 760, 810], [760, 552, 796, 810]], plate: [474, 852, 0.5, 0] },
    rods: { rect: [0, 375, 163, 1230], key: [[0, 1030, 163, 1140]], plate: [16, 1224, 0, 1] },
    board: { rect: [805, 552, 919, 703], key: [[810, 557, 914, 698]], plate: [862, 548, 0.5, 1] },
    pegboard: { rect: [942, 490, 1080, 1076], key: [[946, 494, 1080, 1072]], plate: [936, 1068, 1, 1] },
    chest: { rect: [307, 967, 717, 1207], key: [[310, 970, 715, 1205]], plate: [728, 1224, 0, 1] },
    calendar: { rect: [805, 716, 921, 851], key: [[811, 719, 918, 847]], plate: [921, 858, 1, 0] }
  } };
  // The plates in the order the eye reads the picture, top to bottom, left
  // to right: the Crew plate over the corkboard, Trips and Seasons under
  // the kayaks and the calendar, Gear at the pegboard's foot, then Learn and
  // Catches on the floor. The Tab key walks them in this order.
  var ORDER = ["board", "kayaks", "calendar", "pegboard", "rods", "chest"];
  // Twelve points over the pegboard (three across, four down), in the
  // picture's pixels (Task 5 hangs no lure count there: the app keeps no
  // list of owned lures; the Gear plate counts what the next season needs).
  var HOOKS = [];
  (function () {
    var p = ROOM.things.pegboard.rect, i, j;
    for (j = 0; j < 4; j++) for (i = 0; i < 3; i++) HOOKS.push({ x: Math.round(p[0] + ((p[2] - p[0]) * (i + 0.5)) / 3), y: Math.round(p[1] + ((p[3] - p[1]) * (j + 0.5)) / 4) });
  })();
  var NEED = 46;    // a thumb's square, CSS px (44 and a little)
  var GIVE = 2;     // CSS px a tap area may yield of its own thing's edge to a neighbour's thumb
  var CHESTGIVE = 6; // CSS px the chest (over 100 px across wherever the tag stands by it) may yield of its left edge to the Get ready tag's thumb, and only to it
  var CLEAR = 8;    // CSS px between the six things' foot and the card
  var BANDH = 160;  // the sky band's own height, in its 390-wide units
  var FEATHER = 3;  // CSS px a side of the picture feathers into its halo, where a side shows (never onto the rods or the pegboard)
  var HALO = 32;    // CSS px past such a side over which the painting's own light, blurred, fades into the dark (never a hard edge)
  var HEM = 24;     // CSS px the halo starts over the band's top, so its blur's own soft top lies where it is still faded out
  var JOIN = 36;    // CSS px over which the painting's top (the door's underside) fades into the sky band
  var TALL = 940;   // a box at least this tall is a tablet's (no phone's is): its sky band is capped
  var SKYCAP = 200; // CSS px of sky under the dock at most, on a tablet
  var SKYFADE = 48; // CSS px over which a capped band's top fades into the shop's dark
  // The live tags (Task 5). The Get ready tag's words, "Get" over "ready",
  // in em of the plates' type (measured: 3.82 by 2.78); the Learn plate as
  // it draws (3.85 em; fit's plate guess, 4.2, is a generous one); a plate's
  // second line makes it 2.82 em tall (2.9 kept), its words about .5 em a letter.
  var TAGW = 3.85, TAGH = 2.85, LEARNW = 3.9, SUBH = 2.9, SUBEM = 0.56;
  // How far a plate's second line may run, in picture px from its point:
  // Catches out to the picture's right edge, Gear in toward the chest's face.
  var SUBROOM = { chest: 330, pegboard: 216 };

  // The tap areas: each thing's own rect, grown about its middle to a
  // thumb's square where it is smaller on screen. Where two would meet they
  // give way to each other along the line between their things, never more
  // than GIVE CSS px past the edge of their own thing (at 320 wide the
  // corkboard and the calendar have 43 px between the kayaks' bows and the
  // pegboard: a px of a neighbour's edge makes their thumb's square), and
  // the room holds them in (B: its left, top, right and foot in picture
  // pixels: the screen's sides, the dock, the card). Every area grows to
  // the same size T (CSS px) or stays its own size if that is bigger; T is
  // the largest, up to NEED, at which none meet, each holding all of its
  // thing; only where that is under 44 may they yield an edge, and only as
  // far as 44 needs.
  // extra (Task 5): the Get ready tag ({ r: its rect, min: the least its
  // tap's left and top may be, past the Learn plate; give: how far, in
  // picture px, the chest may yield of its left edge to it }), its tap placed
  // after the six: they keep the size they get without it (T6), it takes the
  // largest up to NEED, the same rules round it; only where that is under 44
  // does the chest yield more than GIVE, and only as far as 44 needs.
  function grow(s, B, extra) {
    var ids = ORDER.slice(), pairs = [], g = 0, cg = 0, T6 = -1, i, j;
    // (how far a thing's tap may yield of its edge: the chest's left edge more, to the Get ready tag)
    function giveOf(id, k) { return id === "chest" && !k ? Math.max(g, cg) : g; }
    function rectOf(id) { return id === "ready" ? extra.r : ROOM.things[id].rect; }
    function pairUp() {
      pairs = [];
      for (i = 0; i < ids.length; i++) for (j = i + 1; j < ids.length; j++) {
        var p = rectOf(ids[i]), q = rectOf(ids[j]);
        // (they are kept apart along the way their things stand apart most)
        var gx = Math.max(q[0] - p[2], p[0] - q[2]), gy = Math.max(q[1] - p[3], p[1] - q[3]), k = gx >= gy ? 0 : 1, first = p[k] < q[k];
        pairs.push([first ? ids[i] : ids[j], first ? ids[j] : ids[i], k]);
      }
    }
    pairUp();
    function meet(A, C, o) { return A[o].lo < C[o].lo + C[o].S - 1e-6 && C[o].lo < A[o].lo + A[o].S - 1e-6; }
    function place(T) {
      var r = {};
      ids.forEach(function (id) {
        var o = rectOf(id), a = [], k, t = T6 >= 0 && id !== "ready" ? T6 : T;
        for (k = 0; k < 2; k++) {
          // (the Get ready tag is a thumb tall wherever the room allows, however narrow its floor)
          var lo = o[k], hi = o[k + 2], S = Math.min(Math.max(hi - lo, (id === "ready" && k ? Math.max(t, 44.25) : t) / s), B[k + 2] - B[k]);
          var mn = Math.max(B[k], hi - g - S, id === "ready" && extra.min ? extra.min[k] : -Infinity), mx = Math.min(lo + giveOf(id, k), B[k + 2] - S);
          a.push({ lo: Math.max(mn, Math.min(mx, (lo + hi - S) / 2)), S: S, min: mn, max: mx, o0: lo, o1: hi });
        }
        r[id] = a;
      });
      for (var it = 0; it < 120; it++) {
        var worst = 0;
        pairs.forEach(function (pr) {
          var A = r[pr[0]], C = r[pr[1]], k = pr[2];
          if (!meet(A, C, 1 - k)) return;
          var d = A[k].lo + A[k].S - C[k].lo;
          if (d <= 0) return;
          worst = Math.max(worst, d);
          var ga = Math.min(d / 2, A[k].lo - A[k].min), gc = Math.min(d - ga, C[k].max - C[k].lo);
          ga = Math.min(d - gc, A[k].lo - A[k].min);
          A[k].lo -= ga; C[k].lo += gc;
        });
        if (worst < 1e-4) break;
      }
      return r;
    }
    function clash(r) { return pairs.some(function (pr) { var A = r[pr[0]], C = r[pr[1]], k = pr[2]; return meet(A, C, 1 - k) && A[k].lo + A[k].S - C[k].lo > 0.01; }); }
    // the largest T up to cap at which none meet (g: how far each may yield)
    function solve(cap) {
      var lo = 0, hi = cap, r = place(cap);
      if (!clash(r)) return { T: cap, r: r };
      var best = place(0);
      for (var n = 0; n < 16; n++) { var mid = (lo + hi) / 2, m = place(mid); if (clash(m)) hi = mid; else { lo = mid; best = m; } }
      return { T: lo, r: best };
    }
    var got = solve(NEED);
    if (got.T < 44) { g = GIVE / s; got = solve(44.25); }
    if (extra) {
      T6 = got.T; ids.push("ready"); pairUp();
      got = solve(NEED);
      if (got.T < 44 && !g) { g = GIVE / s; got = solve(44.25); }
      if (got.T < 44 && extra.give) { cg = extra.give; got = solve(44.25); }
    }
    var best = got.r;
    // the last word: whatever still meets gives way at the line between them
    pairs.forEach(function (pr) {
      var A = best[pr[0]], C = best[pr[1]], k = pr[2];
      if (!meet(A, C, 1 - k) || A[k].lo + A[k].S <= C[k].lo) return;
      var m = Math.max(A[k].o1 - g, Math.min(C[k].o0 + giveOf(pr[1], k), (A[k].lo + A[k].S + C[k].lo) / 2)), end = C[k].lo + C[k].S;
      A[k].S = m - A[k].lo; C[k].lo = m; C[k].S = end - m;
    });
    var out = {};
    ids.forEach(function (id) { var a = best[id]; out[id] = [a[0].lo, a[1].lo, a[0].lo + a[0].S, a[1].lo + a[1].S]; });
    return out;
  }

  // Where the Get ready tag stands (Task 5), in picture px: its words on two
  // lines, their foot on the Learn plate's, on the floor between the rack
  // (its right edge 163) and the chest (307), where a thumb's tap fits
  // between the Learn plate as it draws (or the rack's tap, which may yield
  // GIVE of its edge) and the chest (which may yield CHESTGIVE of its edge
  // to this tag), its words clear of the chest's key shape and the reels'.
  // Where it cannot (a picture this small: a short phone, phone landscape)
  // and the box has a thumb's room past the picture's left (x, CSS px),
  // beside the rack there, clear of its edge. Where neither holds a thumb:
  // null (the tag stands on the rack: rackSlot). learn: the Learn plate's
  // left edge, CSS px.
  function readySlot(s, fs, x, learn) {
    var w = (TAGW * fs) / s, h = (TAGH * fs) / s, foot = ROOM.things.rods.plate[1], R = ROOM.things.rods.rect[2], C = ROOM.things.chest.rect[0];
    var past = Math.max(R - GIVE / s, (learn + LEARNW * fs - x) / s), l = Math.max((R + C - w) / 2, past, ROOM.things.rods.key[0][2]);
    if (l + w <= ROOM.things.chest.key[0][0] && (C - past) * s + CHESTGIVE >= 44.25) return { side: "right", r: [l, foot - h, l + w, foot], min: [past, -Infinity], give: CHESTGIVE / s };
    if (x >= 44.25 + GIVE) return { side: "left", r: [-6 / s - w, foot - h, -6 / s, foot] };
    return null;
  }
  // Where neither the floor nor the picture's left holds a thumb (the
  // shortest phones, and the picture fitted smaller under a welcome note on
  // 320 and 341 wide ones), the tag stands on the rack itself, over its Learn
  // plate: the rods' tap (t, picture px, as the six fit) is cut across where
  // the reels start (or lower, so Learn keeps a thumb's height under the
  // cut), the Get ready tag taking the rack above the cut, its words right
  // over the reels, Learn the reels and its plate below. The two share the
  // rods' tap, grown out to its left (where nothing else is, as far as the
  // room's left, left0) to a thumb's width and the words' where it is
  // narrower: no other tap, plate or note is met that the rods' tap did not
  // meet. Null where the rack cannot hold the two.
  function rackSlot(s, fs, t, left0) {
    var w = (TAGW * fs) / s, h = (TAGH * fs) / s, k = ROOM.things.rods.key[0], x0 = Math.max(left0, Math.min(t[0], t[2] - Math.max(w, NEED / s)));
    var cut = Math.min(k[1], t[3] - NEED / s), foot = cut - 2 / s, l = Math.max(x0, Math.min(t[2] - w, (k[0] + k[2] - w) / 2));
    if ((cut - t[1]) * s < NEED || foot - h < t[1] || l + w > t[2] + 1e-6) return null;
    return { side: "rack", r: [l, foot - h, l + w, foot], tap: [x0, t[1], t[2], cut], rods: [x0, cut, t[2], t[3]] };
  }

  // fit({ w, h, top, bottom }): where the picture goes in a box w by h (CSS
  // px). top: the dock's foot; bottom: the lines card's top (the box's foot
  // when the card sits below the picture). The scale is the largest at
  // which the six things (ROOM.keep) fit the box's width and the height
  // between the dock and the card, less CLEAR; the picture is centred, the
  // things' foot CLEAR over the card, the floor running on under it.
  // Returns, in CSS px from the box's corner: s (CSS px a picture pixel), x
  // and y (the picture's corner), pw and ph (its size), band (the sky over
  // it: its top, or 0), taps (each thing's tap area; tapsAt: the same in
  // picture pixels), plates (each plate's box, its width a fair guess from
  // its letters; the page measures its own), fs (the plates' type), fade
  // (how far the picture's sides feather into the dark: only where a side
  // shows, the picture narrower than the box or the box a column on a wider
  // screen, wide), halo (how far past such a side the painting's light runs
  // on into the dark, or 0), sky (the band's top and how far its top fades into the
  // dark: 0 and 0 but on a tablet, where the sky under the dock is capped),
  // join (how far the painting's top fades into the band) and chip (where
  // the trip chip's middle goes).
  function fit(o) {
    o = o || {};
    var W = o.w > 0 ? o.w : 390, H = o.h > 0 ? o.h : 816, top = o.top >= 0 ? o.top : 70;
    var bot = o.bottom > 0 ? Math.min(o.bottom, H) : H - 190;
    var K = ROOM.keep, kw = K[2] - K[0], kh = K[3] - K[1];
    var s = Math.min(W / kw, (bot - CLEAR - top) / kh);
    if (!(s > 0.05)) s = 0.05;   // (a box with no room left: as small as it goes, never upside down)
    var x = (W - kw * s) / 2 - K[0] * s, y = bot - CLEAR - K[3] * s;
    var px = function (q) { return [x + q[0] * s, y + q[1] * s, x + q[2] * s, y + q[3] * s]; };
    var fs = Math.round(Math.max(10, Math.min(12, (11 * s * kw) / 390)) * 10) / 10, plates = {};
    var subs = {}, subw = {};
    ORDER.forEach(function (id) {
      var p = ROOM.things[id].plate, label = SPOTS.filter(function (z) { return z.id === id; })[0].label, sub = o.subs && o.subs[id] && SUBROOM[id] ? String(o.subs[id]) : "";
      var w = (label.length * 0.62 + 1.1) * fs, h = 1.58 * fs;
      // a second line: as wide as its words up to its room, one line (cut with a dot dot dot past it)
      if (sub) { subs[id] = sub; subw[id] = Math.max(0, SUBROOM[id] * s - 1.1 * fs); w = Math.max(w, Math.min(sub.length * SUBEM * fs, subw[id]) + 1.1 * fs); h = SUBH * fs; }
      var l = x + p[0] * s - p[2] * w, t = y + p[1] * s - p[3] * h;
      plates[id] = [l, t, l + w, t + h];
    });
    // (Task 5: the Get ready tag beside the Learn plate, with a Get ready line to open; a throw there loses only it)
    var slot = null;
    try { slot = o.ready && o.glow === "rods" ? readySlot(s, fs, x, plates.rods[0]) : null; } catch (e) { warn("the Get ready tag's place", e); slot = null; }
    var room = [-x / s, (top - y) / s, (W - x) / s, K[3]], tapsAt = grow(s, room, slot), taps = {};
    ORDER.forEach(function (id) { taps[id] = px(tapsAt[id]); });
    var ready = slot && tapsAt.ready ? { href: String(o.ready), side: slot.side, tap: px(tapsAt.ready), tapAt: tapsAt.ready, pill: px(slot.r) } : null;
    // The tag shows where its tap holds a thumb (or, where the picture's own
    // taps are smaller, as big as they are) and its words lie inside it, clear
    // of the Learn plate and the chest. Where they do not (a short phone, the
    // picture fitted smaller under a welcome note on the narrowest ones) it
    // stands on the rack instead (rackSlot), the six taps as they are without
    // it but the rods' cut across for it.
    if (ready) {
      var tp = ready.tap, pl = ready.pill, least = Infinity;
      ORDER.forEach(function (id) { least = Math.min(least, taps[id][2] - taps[id][0], taps[id][3] - taps[id][1]); });
      if (Math.min(tp[2] - tp[0], tp[3] - tp[1]) < Math.min(44, least) - 0.01 || pl[0] < tp[0] - 0.01 || pl[2] > tp[2] + 0.01 || pl[1] < tp[1] - 0.01 || pl[3] > tp[3] + 0.01) {
        ready = null; tapsAt = grow(s, room); ORDER.forEach(function (id) { taps[id] = px(tapsAt[id]); });
      }
    }
    if (!ready && o.ready && o.glow === "rods") {
      try {
        var rk = rackSlot(s, fs, tapsAt.rods, room[0]);
        if (rk) { tapsAt.ready = rk.tap; tapsAt.rods = rk.rods; taps.rods = px(rk.rods); ready = { href: String(o.ready), side: rk.side, tap: px(rk.tap), tapAt: rk.tap, pill: px(rk.r) }; }
      } catch (e) { warn("the Get ready tag's place on the rack", e); ready = null; }
    }
    // the glow: a soft light over its thing (the rack), never past its top or
    // foot, its sides at most 20% past the thing's and never past the picture's;
    // only with the Get ready tag beside it
    var gl = null, gid = ready && o.glow && ROOM.things[o.glow] ? o.glow : null;
    if (gid) { var gq = ROOM.things[gid].rect, gw = (gq[2] - gq[0]) * 0.2; gl = px([Math.max(0, gq[0] - gw), gq[1], Math.min(ROOM.w, gq[2] + gw), gq[3]]); }
    var band = Math.max(0, y);
    // a tablet's tall box: SKYCAP of sky under the dock, its top fading into the dark above
    var cut = H >= TALL && y - top > SKYCAP ? y - SKYCAP : 0, sky0 = Math.max(0, cut - SKYFADE), lo = Math.max(top, cut);
    var side = !!o.wide || x > 0.25 || W - (x + ROOM.w * s) > 0.25;
    return { s: s, x: x, y: y, pw: ROOM.w * s, ph: ROOM.h * s, w: W, h: H, top: top, bottom: bot, band: band, keep: px(K), taps: taps, tapsAt: tapsAt, plates: plates, fs: fs,
      fade: side ? FEATHER : 0, halo: side ? HALO : 0, sky: [sky0, cut ? cut - sky0 : 0], join: JOIN, chip: band - lo >= 44 ? (lo + band) / 2 : top + 20,
      subs: subs, subw: subw, ready: ready, glow: gl, glowId: gl ? gid : null, glowX: gl ? x + ((gq[0] + gq[2]) / 2) * s - gl[0] : 0 };
  }

  // The band of sky over the door: the real sky, its light, its stars and
  // its clouds, and no more (a ridge or firs drawn on top of a realistic
  // painting read as clip art), in units 390 wide whose foot BANDH is the
  // horizon, under the painting's fading top. The sky runs on past the units
  // every way, so a band of any shape is all sky, and it meets its box
  // (never blown up to fill a tall one), its stars and clouds kept their size.
  function band() {
    var r = rnd(7), s = "", i, b = BANDH;
    var lampStops = function (a, c) { return '<stop offset="0" style="stop-color:var(--lampc);stop-opacity:' + a + '"/><stop offset=".45" style="stop-color:var(--lampc);stop-opacity:' + c + '"/><stop offset="1" style="stop-color:var(--lampc);stop-opacity:0"/>'; };
    s += "<defs>" +
      '<linearGradient id="sh-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + b + '"><stop offset="0" style="stop-color:var(--sky1)"/><stop offset=".7" style="stop-color:color-mix(in oklab,var(--sky1) 62%,var(--hz))"/><stop offset="1" style="stop-color:var(--hz)"/></linearGradient>' +
      '<radialGradient id="sh-glow"><stop offset="0" style="stop-color:var(--glowc);stop-opacity:1"/><stop offset=".28" style="stop-color:var(--glowc);stop-opacity:.5"/><stop offset="1" style="stop-color:var(--glowc);stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="sh-lamp">' + lampStops("1", ".42") + "</radialGradient>" +
      '<filter id="sh-b6" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="7 2.6"/></filter>' +
      "</defs>";
    s += R("sh-skyf", -2000, -2400, 4390, b + 2402, ' fill="url(#sh-sky)"');
    s += '<g class="w-lightpos"><circle r="150" fill="url(#sh-glow)" class="w-glow"/></g>';
    var st = "";
    for (i = 0; i < 28; i++) st += '<circle cx="' + n1(r() * 390) + '" cy="' + n1(3 + r() * r() * (b - 24)) + '" r="' + n1(0.35 + r() * r() * 0.75) + '" opacity="' + n1(0.35 + r() * 0.65) + '"/>';
    s += '<g class="w-stars">' + st + "</g>";
    var cl = "";
    for (i = 0; i < 5; i++) cl += E(i % 2 ? "w-cl-d" : "w-cl-l", r() * 390, 8 + r() * (b - 30), 60 + r() * 110, 2.5 + r() * 5);
    s += '<g class="w-clouds" filter="url(#sh-b6)">' + cl + "</g>";
    // the towns' glow low on the horizon after dark
    s += E("w-skyglow", 195, b + 2, 300, 34, ' fill="url(#sh-lamp)"');
    return s;
  }

  function r1(v) { return Math.round(v * 10) / 10; }
  // (wide: the box is a column on a wider screen, its sides showing on the dark round it)
  function boxOf(el, o) {
    var w = el.clientWidth || 0;
    return { w: w, h: el.clientHeight || 0, top: o.top, bottom: o.bottom, wide: o.wide != null ? !!o.wide : (root.innerWidth || 0) > w + 1, glow: o.glow, ready: o.ready, subs: o.subs };
  }
  // Each part's place, as written into the page (paint) or set on it (place).
  // The picture's own fades (scene.css .shop-art) are a mask on the same box
  // as the painting, from its sides (--pl, --pr: --fade px) and its top (--pt:
  // --join px), so the fade and the picture always end on the same px. The
  // sky band runs on JOIN px under the painting's fading top, as wide as the
  // painting (where it is narrower than the box the band's foot never shows
  // beside it), its sides feathered as the painting's are. Where a side
  // shows, the halo (scene.css .shop-halo) lies behind them both, the
  // picture's width and HALO px each side, from the band's top to the box's
  // foot (and HEM px over it, --hem): the picture at its own place (--hy:
  // its top, --hw, --hh: its size), each outer strip of it turned over past
  // its side, over the band's own sky (--skyh: its foot; --skyg: the height
  // its colours span).
  function bits(f) {
    var vb = [r1(-f.x / f.s), r1(-f.y / f.s), r1(f.w / f.s), r1(f.h / f.s)].join(" "), full = f.sky[0] + f.sky[1];
    var l = Math.max(0, f.x), bw = Math.min(f.w, f.x + f.pw) - l, across = "left:" + r1(l) + "px;width:" + r1(bw) + "px;";
    var bh = Math.max(0, f.y + f.join - f.sky[0]), hw = f.pw + 2 * f.halo;
    return {
      vb: vb,
      halo: f.halo ? "left:" + r1(f.x - f.halo) + "px;top:" + r1(f.sky[0] - HEM) + "px;width:" + r1(hw) + "px;height:" + r1(Math.max(0, f.h - f.sky[0]) + HEM) + "px;--halo:" + f.halo + "px;--hem:" + HEM + "px;--capfade:" + r1(f.sky[1]) +
        "px;--skyh:" + r1(bh + HEM) + "px;--skyg:" + r1(BANDH * Math.max(0, Math.min(bw / 390, bh / BANDH))) + "px;--hy:" + r1(f.y - f.sky[0] + HEM) + "px;--hw:" + r1(f.pw) + "px;--hh:" + r1(f.ph) + "px;--join:" + f.join + "px" : "display:none",
      art: "background-position:" + r1(f.x) + "px " + r1(f.y) + "px;background-size:" + r1(f.pw) + "px " + r1(f.ph) + "px;--pl:" + r1(f.x) + "px;--pr:" + r1(f.x + f.pw) + "px;--pt:" + r1(f.y) + "px;--fade:" + f.fade + "px;--join:" + f.join + "px",
      sky: across + "top:" + r1(f.sky[0]) + "px;height:" + r1(bh) + "px;--capfade:" + r1(f.sky[1]) + "px;--fade:" + f.fade + "px",
      rain: across + "top:" + r1(full) + "px;height:" + r1(Math.max(0, f.band - full)) + "px",
      chip: "top:" + r1(f.chip) + "px",
      plate: function (id) { var p = ROOM.things[id].plate; return "left:" + r1(f.x + p[0] * f.s) + "px;top:" + r1(f.y + p[1] * f.s) + "px;--ax:" + p[2] + ";--ay:" + p[3] + ";--fs:" + f.fs + "px" +
        (f.subs && f.subs[id] ? ";--subw:" + r1(f.subw[id]) + "px;--al:" + (p[2] === 1 ? "flex-end" : p[2] === 0 ? "flex-start" : "center") : ""); },
      // (Task 5) the rack's light: its box, the light's middle across it (--gx)
      glow: f.glow ? "left:" + r1(f.glow[0]) + "px;top:" + r1(f.glow[1]) + "px;width:" + r1(f.glow[2] - f.glow[0]) + "px;height:" + r1(f.glow[3] - f.glow[1]) + "px;--gx:" + r1(f.glowX) + "px" : "",
      // the Get ready tag: its tap's box; its words' middle (--px) and foot (--pb) in it
      ready: f.ready ? "left:" + r1(f.ready.tap[0]) + "px;top:" + r1(f.ready.tap[1]) + "px;width:" + r1(f.ready.tap[2] - f.ready.tap[0]) + "px;height:" + r1(f.ready.tap[3] - f.ready.tap[1]) +
        "px;--fs:" + f.fs + "px;--px:" + r1((f.ready.pill[0] + f.ready.pill[2]) / 2 - f.ready.tap[0]) + "px;--pb:" + r1(f.ready.tap[3] - f.ready.pill[3]) + "px" : ""
    };
  }

  // The live tags' markup (Task 5): the rack's light, a plate's second
  // line, the Get ready tag (its words in a plate's look, its tap round them).
  function glowHtml(b) { return '<i class="shop-glow" aria-hidden="true" style="' + b.glow + '"></i>'; }
  function subHtml(t) { return '<span class="shop-sub" data-plate-sub>' + esc(t) + "</span>"; }
  function readyHtml(f, b) { return '<a class="shop-ready" href="' + esc(f.ready.href) + '" data-shop-ready style="' + b.ready + '"><b>Get ready</b></a>'; }

  // paint(el, { glow, ready, subs, top, bottom, going }): the shop into el,
  // fitted to el's own box. top: where the dock's foot is, in CSS px from
  // el's top; bottom: where the lines card's top is (el's foot when the card
  // sits below the picture). glow: a spot's id that glows (Task 5: "rods",
  // with a Get ready line), el marked data-glow; ready: that line's link,
  // for the Get ready tag beside the rods' plate; subs: a plate's second
  // line by spot id (chest, pegboard). going: the cards in the trip in progress (0 or none: no trip),
  // which says so in a few words over the picture's top, a way to Hot
  // Trips. Day or night is not asked: scene.css shows the sky's picture.
  // Returns { hooks }: twelve points over the pegboard, in picture pixels.
  function paint(el, o) {
    if (!el) return;
    borrow();
    o = o || {};
    var f = fit(boxOf(el, o)), b = bits(f);
    var taps = ORDER.map(function (id) {
      var x = SPOTS.filter(function (z) { return z.id === id; })[0], t = f.tapsAt[id];
      return '<a href="' + x.href + '" xlink:href="' + x.href + '" tabindex="-1"' + (f.glowId === id ? " data-glow" : "") + ">" +
        R("sh-hit", t[0], t[1], t[2] - t[0], t[3] - t[1], ' data-spot="' + id + '"') + "</a>";
    }).join("");
    var hooks = HOOKS.map(function (h, i) { return '<circle class="sh-hookpt" data-hook="' + i + '" cx="' + h.x + '" cy="' + h.y + '" r="6"/>'; }).join("");
    // (where a side shows: the painting's light past it, behind everything)
    var halo = '<i class="shop-halo" aria-hidden="true" style="' + b.halo + '"><i></i><i></i></i>';
    var art = '<svg class="shop-art" viewBox="' + b.vb + '" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
      ' aria-hidden="true" focusable="false" style="' + b.art + '">' + taps + hooks + "</svg>";
    // (the sky first: the painting lies over its foot, fading into it)
    var sky = '<svg class="shop-sky" viewBox="0 0 390 ' + BANDH + '" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" style="' + b.sky + '">' + band() + "</svg>";
    // (rain is the scenes' own grain over the sky band, never inside the garage: the rain picture has its own)
    var rain = '<div class="sc-rain sh-rainband" data-rain style="' + b.rain + '"></div>';
    var going = o.going > 0 ? '<a class="chip shop-going" href="#/trips" data-shop-going style="' + b.chip + '"><i></i><span>' +
      o.going + (o.going === 1 ? " card" : " cards") + " in this trip</span></a>" : "";
    // the plates in the order the eye reads the picture (the trip chip, at its top, first)
    // (the Get ready tag read beside the rods' plate: after it on the floor, before it where it stands left of the rack or over it)
    var tags = ORDER.map(function (id) {
      var x = SPOTS.filter(function (z) { return z.id === id; })[0], sub = f.subs[id], tg = f.ready && id === "rods" ? readyHtml(f, b) : "";
      var plate = '<a class="shop-tag" href="' + x.href + '" data-spot-label="' + id + '" style="' + b.plate(id) + '"' + (sub ? " data-sub" : "") + ">" + esc(x.label) + (sub ? subHtml(sub) : "") + "</a>";
      return tg && f.ready.side !== "right" ? tg + plate : plate + tg;
    }).join("");
    el.innerHTML = halo + sky + art + (f.glow ? glowHtml(b) : "") + rain + going + tags;
    el.setAttribute("data-painted", f.w + "x" + f.h);
    if (f.glowId) el.setAttribute("data-glow", f.glowId); else if (el.removeAttribute) el.removeAttribute("data-glow");
    return { hooks: HOOKS.slice() };
  }

  // The live tags on a painted shop, made, moved or taken away to match f,
  // the nodes that stay kept (a tag with the keyboard keeps it). Each under
  // its own guard: a slip hides only that tag.
  function tagsPlace(el, f, b) {
    var q = function (sel) { return el.querySelector(sel); };
    try {
      var gl = q("i.shop-glow");
      if (f.glow) { if (gl) gl.setAttribute("style", b.glow); else q("svg.shop-art").insertAdjacentHTML("afterend", glowHtml(b)); el.setAttribute("data-glow", f.glowId); }
      else { if (gl) gl.parentNode.removeChild(gl); el.removeAttribute("data-glow"); }
      ORDER.forEach(function (id) { var r = q('svg.shop-art rect[data-spot="' + id + '"]'), a = r && r.parentNode; if (a) { if (f.glowId === id) a.setAttribute("data-glow", ""); else a.removeAttribute("data-glow"); } });
    } catch (e) { warn("the glow", e); }
    ORDER.forEach(function (id) {
      try {
        var p = q('[data-spot-label="' + id + '"]'), sp = p && p.querySelector("[data-plate-sub]"), t = f.subs[id];
        if (!p) return;
        if (t) { if (!sp) p.insertAdjacentHTML("beforeend", subHtml(t)); else if (sp.textContent !== t) sp.textContent = t; p.setAttribute("data-sub", ""); }
        else { if (sp) p.removeChild(sp); p.removeAttribute("data-sub"); }
      } catch (e) { warn("the " + id + " plate's second line", e); }
    });
    try {
      var rt = q("[data-shop-ready]"), L = q('[data-spot-label="rods"]');
      if (!f.ready || !L) { if (rt) rt.parentNode.removeChild(rt); return; }
      var left = f.ready.side !== "right";
      if (!rt) { L.insertAdjacentHTML(left ? "beforebegin" : "afterend", readyHtml(f, b)); return; }
      if (rt.getAttribute("href") !== f.ready.href) rt.setAttribute("href", f.ready.href);
      rt.setAttribute("style", b.ready);
      // (read beside the rods' plate, on the side it stands: before it, left of the rack or over it)
      if (left ? rt.nextElementSibling !== L : rt.previousElementSibling !== L) L.parentNode.insertBefore(rt, left ? L : L.nextSibling);
    } catch (e) { warn("the Get ready tag", e); }
  }

  // place(el, { top, bottom }): fit what paint drew to el's box and the
  // card as they are now, moving the same nodes (nothing is drawn again,
  // so a plate with the keyboard keeps it). Paints when nothing is there.
  function place(el, o) {
    var art = el && el.querySelector ? el.querySelector("svg.shop-art") : null;
    if (!art) return paint(el, o);
    o = o || {};
    var f = fit(boxOf(el, o)), b = bits(f), q = function (sel) { return el.querySelector(sel); };
    art.setAttribute("viewBox", b.vb);
    art.setAttribute("style", b.art);
    ORDER.forEach(function (id) {
      var t = f.tapsAt[id], e = q('svg.shop-art rect[data-spot="' + id + '"]'), p = q('[data-spot-label="' + id + '"]');
      if (e) { e.setAttribute("x", n1(t[0])); e.setAttribute("y", n1(t[1])); e.setAttribute("width", n1(t[2] - t[0])); e.setAttribute("height", n1(t[3] - t[1])); }
      if (p) p.setAttribute("style", b.plate(id));
    });
    [["i.shop-halo", b.halo], ["svg.shop-sky", b.sky], ["[data-rain]", b.rain], ["[data-shop-going]", b.chip]].forEach(function (x) { var e = q(x[0]); if (e) e.setAttribute("style", x[1]); });
    tagsPlace(el, f, b);
    el.setAttribute("data-painted", f.w + "x" + f.h);
    return { hooks: HOOKS.slice() };
  }

  RIG.shop = { lines: lines, line: line, learnFirst: learnFirst, nextSeason: nextSeason, upcoming: upcoming, paint: paint, spots: SPOTS, kit: KIT, rack: RACK };
  // the picture's own: a refit with no repaint, its fit, which picture each
  // sky shows, where its things are, the plates' keyboard order
  RIG.shop.place = place; RIG.shop.fit = fit; RIG.shop.pictures = PICS; RIG.shop.room = ROOM; RIG.shop.order = ORDER;
  // Today's read in pieces, for a row with no room for all of it
  RIG.shop.readParts = readParts;
})(typeof window !== "undefined" ? window : globalThis);
