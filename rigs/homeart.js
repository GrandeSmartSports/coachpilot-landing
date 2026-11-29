// The four pictures on the shop's cards (Gear, Seasons, Catches, Crew). They
// are drawn for these cards and for nothing else in the app, in the app's own
// hand: layered, flat-painted shapes with soft gradients, the water and the
// air in the live sky's colours (the root's --sky1, --hz, --water1, --water2,
// --r0 to --r5), the things themselves (a lure, a fish, a boat, a leaf) in
// their own paint. Each is an svg of 160 by 160 that fills its card
// (preserveAspectRatio slice), its subject in the top 100 units, where the
// card's white fade does not reach. RIG.homeart[name](id) returns the markup;
// id keeps one picture's gradients apart from the next.
(function (root) {
  "use strict";
  var RIG = (root.RIG = root.RIG || {});

  function n(v) { return Math.round(v * 10) / 10; }
  function mixv(a, b, t) { return "color-mix(in oklab," + a + " " + t + "%," + b + ")"; }
  // a path from points [[x, y], ...]
  function poly(pts) {
    return "M" + pts.map(function (p) { return n(p[0]) + "," + n(p[1]); }).join("L") + "Z";
  }
  function svg(inner, label) {
    return '<svg class="ha" viewBox="0 0 160 160" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"' +
      ' data-art="' + label + '">' + inner + "</svg>";
  }
  function lin(id, stops, x1, y1, x2, y2) {
    return '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + (x1 || 0) + '" y1="' + (y1 || 0) + '" x2="' + (x2 || 0) + '" y2="' + (y2 === undefined ? 160 : y2) + '">' +
      stops.map(function (s) { return '<stop offset="' + s[0] + '" style="stop-color:' + s[1] + '"' + (s[2] != null ? ' stop-opacity="' + s[2] + '"' : "") + "/>"; }).join("") + "</linearGradient>";
  }
  // a fir: four tiers, tip up, its foot on `base`
  function fir(x, base, h, w, fill, extra) {
    var R = [], L = [], i, y, hw;
    for (i = 0; i < 4; i++) {
      y = base - h + h * (0.34 + i * 0.22); if (i === 3) y = base;
      hw = (w / 2) * (0.46 + i * 0.18);
      R.push([x + hw, y]); L.unshift([x - hw, y]);
      if (i < 3) { R.push([x + hw * 0.4, y - h * 0.035]); L.unshift([x - hw * 0.4, y - h * 0.035]); }
    }
    return '<path d="' + poly([[x, base - h]].concat(R, L)) + '" style="fill:' + fill + '"' + (extra || "") + "/>";
  }
  // a stand of firs along a line, left to right, from a seed
  function stand(x0, x1, base, hmin, hmax, w, fill, seed, op) {
    var s = "", x = x0, k = seed || 1;
    while (x < x1) {
      k = (k * 9301 + 49297) % 233280;
      var r = k / 233280, h = hmin + r * (hmax - hmin);
      s += fir(x, base, h, w * (0.8 + r * 0.5), fill);
      x += w * (0.5 + r * 0.35);
    }
    return op ? '<g opacity="' + op + '">' + s + "</g>" : s;
  }

  // ---- Gear: an open tackle box on a dock board ---------------------------------
  function gear(id) {
    var d = "<defs>" +
      lin(id + "p", [[0, "#7a6c5a"], [1, "#4f4436"]]) +
      lin(id + "b", [[0, "#4d5f44"], [1, "#2c372a"]], 0, 52, 0, 126) +
      lin(id + "l", [[0, "#62775a"], [1, "#43523d"]], 0, 6, 0, 40) +
      lin(id + "t", [[0, "#9a9382"], [1, "#c9c2b0"]], 0, 38, 0, 98) +
      lin(id + "m", [[0, "#f2f4f4"], [1, "#98a1a5"]], 0, 0, 0, 12) +
      lin(id + "s", [[0, "#fbfcfc"], [0.55, "#bfc7ca"], [1, "#8d979c"]], 0, 0, 0, 16) +
      lin(id + "g", [[0, "#8fb561"], [1, "#4f7a33"]]) +
      lin(id + "bl", [[0, "#6f9fc4"], [1, "#35597a"]]) +
      '<radialGradient id="' + id + 'j" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ff8a6a"/><stop offset=".55" stop-color="#d23a24"/><stop offset="1" stop-color="#7a1a12"/></radialGradient>' +
      '<filter id="' + id + 'f" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter>' +
      "</defs>";
    var s = d;
    // the dock: three boards, a seam between, the grain, a nail at each end
    var pl = ["#76695a", "#6c6050", "#7d705d"], y0 = [0, 54, 108], i, j;
    for (i = 0; i < 3; i++) {
      s += '<rect x="0" y="' + y0[i] + '" width="160" height="' + (i === 2 ? 60 : 54) + '" style="fill:' + mixv(pl[i], "var(--hz)", 82) + '"/>';
      s += '<rect x="0" y="' + y0[i] + '" width="160" height="22" fill="url(#' + id + 'p)" opacity=".18"/>';
      for (j = 0; j < 5; j++) s += '<path d="M0,' + (y0[i] + 9 + j * 9) + " Q40," + (y0[i] + 7 + j * 9 + (j % 2 ? 2 : -1)) + " 90," + (y0[i] + 10 + j * 9) + " T160," + (y0[i] + 9 + j * 9) + '" fill="none" stroke="#2f271f" stroke-opacity=".16" stroke-width=".6"/>';
      s += '<rect x="0" y="' + (y0[i] + (i === 2 ? 0 : 52)) + '" width="160" height="2.4" fill="#201a14" opacity=".55"/>';
    }
    // the box and all in it, a little smaller, high in the card (the name's fade lies over its foot)
    s += '<g transform="translate(11 0) scale(.86)">';
    // the box's shadow on the boards
    s += '<ellipse cx="82" cy="124" rx="68" ry="9" fill="#14100c" opacity=".5" filter="url(#' + id + 'f)"/>';
    // the lid, up: its inside, a rim, an elastic band across, a pocket of hooks
    s += '<path d="' + poly([[30, 8], [130, 8], [137, 40], [23, 40]]) + '" fill="url(#' + id + 'l)"/>';
    s += '<path d="' + poly([[35, 12], [125, 12], [130, 36], [30, 36]]) + '" fill="#2d3a29" opacity=".34"/>';
    s += '<rect x="30" y="20" width="100" height="2.2" fill="#c9bf9f" opacity=".7"/><rect x="29" y="28" width="102" height="2.2" fill="#c9bf9f" opacity=".7"/>';
    // lures hanging under the band: two spoons and a spinner
    s += '<ellipse cx="52" cy="17" rx="4" ry="8.5" fill="url(#' + id + 's)" transform="rotate(14 52 17)"/><rect x="50.6" y="9" width="1.8" height="16" fill="#c4372a" transform="rotate(14 52 17)" opacity=".85"/>';
    s += '<ellipse cx="80" cy="18" rx="3.6" ry="8" fill="#e0b24e" transform="rotate(-8 80 18)"/><ellipse cx="79.4" cy="16.5" rx="1.2" ry="4.5" fill="#fff3c9" opacity=".6" transform="rotate(-8 80 18)"/>';
    s += '<ellipse cx="108" cy="17" rx="4" ry="8.5" fill="url(#' + id + 's)" transform="rotate(-12 108 17)"/><rect x="106.6" y="9" width="1.8" height="16" fill="#2f6f9b" transform="rotate(-12 108 17)" opacity=".85"/>';
    // the hinge
    s += '<rect x="26" y="38" width="108" height="5" rx="1.5" fill="url(#' + id + 'm)"/>';
    // the box: its walls round the tray
    s += '<path d="' + poly([[16, 42], [144, 42], [149, 124], [11, 124]]) + '" fill="url(#' + id + 'b)"/>';
    s += '<path d="' + poly([[16, 42], [144, 42], [145, 47], [15, 47]]) + '" fill="#8fa684" opacity=".4"/>';
    // the tray, in six cells
    s += '<rect x="23" y="49" width="114" height="62" rx="3" fill="url(#' + id + 't)"/>';
    var cx = [26, 63, 100], cy = [52, 82], cw = 34, ch = [27, 26];
    for (i = 0; i < 2; i++) for (j = 0; j < 3; j++) {
      s += '<rect x="' + cx[j] + '" y="' + cy[i] + '" width="' + cw + '" height="' + ch[i] + '" rx="2" fill="#6d6757" opacity=".34"/>';
      s += '<rect x="' + (cx[j] + 1.2) + '" y="' + (cy[i] + 1.8) + '" width="' + (cw - 2.4) + '" height="' + (ch[i] - 2.8) + '" rx="1.6" fill="#d9d3c1"/>';
    }
    // cell 1: a spoon, red stripe, a treble hook
    s += '<ellipse cx="43" cy="66" rx="5.6" ry="11" fill="url(#' + id + 's)" transform="rotate(24 43 66)"/>' +
      '<rect x="41.4" y="55" width="3.2" height="22" fill="#c9382a" transform="rotate(24 43 66)" opacity=".9"/>' +
      '<circle cx="36.5" cy="56.5" r="1.8" fill="none" stroke="#6b7479" stroke-width="1"/>' +
      '<path d="M49,77 q3,5 -1,8 M49,77 q6,2 5,6" fill="none" stroke="#5d676c" stroke-width="1.1" stroke-linecap="round"/>';
    // cell 2: a spool of green line (seen from above: flange, wraps, hub)
    s += '<circle cx="80" cy="66" r="12" fill="#3a4044"/><circle cx="80" cy="66" r="10.4" fill="url(#' + id + 'g)"/>';
    for (i = 0; i < 5; i++) s += '<circle cx="80" cy="66" r="' + (9.6 - i * 1.4) + '" fill="none" stroke="#2f5420" stroke-opacity=".38" stroke-width=".6"/>';
    s += '<circle cx="80" cy="66" r="3.2" fill="#c3c8ca"/><circle cx="80" cy="66" r="1.2" fill="#555d61"/>';
    // cell 3: a jig, round red head, an orange skirt, the hook
    for (i = 0; i < 9; i++) s += '<path d="M117,70 q' + (-9 + i * 2.2) + ",10 " + (-10 + i * 2.6) + ',16" fill="none" stroke="' + (i % 2 ? "#f0a23a" : "#e5702b") + '" stroke-width="1.6" stroke-linecap="round"/>';
    s += '<circle cx="117" cy="64" r="7" fill="url(#' + id + 'j)"/><circle cx="114.6" cy="61.6" r="1.8" fill="#fff" opacity=".7"/><circle cx="119.6" cy="62.4" r="1.5" fill="#101418"/>';
    // cell 4: a spinner, a gold blade on a wire body
    s += '<path d="M31,104 L56,96" stroke="#59646a" stroke-width="1.4" stroke-linecap="round"/><ellipse cx="43" cy="93" rx="8" ry="4.6" fill="#e0b24e" transform="rotate(-18 43 93)"/><ellipse cx="41" cy="91.6" rx="3.6" ry="1.5" fill="#fff0b8" opacity=".7" transform="rotate(-18 43 93)"/>' +
      '<ellipse cx="55" cy="97.5" rx="5" ry="3" fill="#2f6f9b" transform="rotate(-18 55 97.5)"/><path d="M59,99 q4,3 1,6" fill="none" stroke="#5d676c" stroke-width="1.1" stroke-linecap="round"/>';
    // cell 5: a spool of blue braid
    s += '<circle cx="80" cy="95" r="11" fill="#3a4044"/><circle cx="80" cy="95" r="9.4" fill="url(#' + id + 'bl)"/>';
    for (i = 0; i < 5; i++) s += '<circle cx="80" cy="95" r="' + (8.8 - i * 1.3) + '" fill="none" stroke="#1f3b52" stroke-opacity=".38" stroke-width=".6"/>';
    s += '<circle cx="80" cy="95" r="3" fill="#c3c8ca"/><circle cx="80" cy="95" r="1.1" fill="#555d61"/>';
    // cell 6: soft plastics, a curled pink grub and a chartreuse tail
    s += '<path d="M106,100 q-3,-9 6,-10 q9,0 8,8 q-1,5 -6,4" fill="none" stroke="#f08aa0" stroke-width="5" stroke-linecap="round"/><path d="M106.6,98 q-2,-6 3,-7" fill="none" stroke="#fff" stroke-width="1" opacity=".5" stroke-linecap="round"/>' +
      '<path d="M122,102 q6,-3 10,2" fill="none" stroke="#b5d84a" stroke-width="3.4" stroke-linecap="round"/>';
    // the front: the latch and its rivets
    s += '<rect x="65" y="111" width="30" height="13" rx="2.4" fill="url(#' + id + 'm)"/><rect x="73" y="114.6" width="14" height="5.6" rx="1.6" fill="#59646a" opacity=".7"/>' +
      '<circle cx="69" cy="117.5" r="1.1" fill="#6d777c"/><circle cx="91" cy="117.5" r="1.1" fill="#6d777c"/>';
    s += "</g>";
    return svg(s, "gear");
  }

  // ---- Seasons: a river bend under a low sun, the bank turned to autumn -----------
  function seasons(id) {
    var s = "<defs>" +
      lin(id + "k", [[0, "var(--sky1)"], [1, "var(--hz)"]], 0, 0, 0, 70) +
      lin(id + "w", [[0, mixv("var(--water1)", "var(--hz)", 60)], [1, "var(--water2)"]], 0, 66, 0, 160) +
      '<radialGradient id="' + id + 'r" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(112 62) scale(70 48)"><stop offset="0" stop-color="#ffd58a" stop-opacity=".95"/><stop offset=".4" stop-color="#f0a85a" stop-opacity=".42"/><stop offset="1" stop-color="#f0a85a" stop-opacity="0"/></radialGradient>' +
      lin(id + "m", [[0, "#ffffff", 0], [0.6, "#ffffff", 0.7], [1, "#ffffff", 0.9]], 0, 28, 0, 72) +
      '<filter id="' + id + 'f" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="1.6"/></filter>' +
      "</defs>";
    s += '<rect width="160" height="72" fill="url(#' + id + 'k)"/>';
    s += '<rect width="160" height="80" fill="url(#' + id + 'r)"/>';
    // the far mountain, snow on its crown
    s += '<path d="M26,66 L58,30 L66,35 L78,24 L94,40 L108,36 L140,66Z" style="fill:' + mixv("var(--r0)", "#ffffff", 70) + '" opacity=".92"/>';
    s += '<path d="M58,30 L66,35 L78,24 L86,32 L80,36 L74,34 L68,41 L63,36Z" fill="#fff" opacity=".78"/>';
    s += '<rect x="0" y="28" width="160" height="44" fill="url(#' + id + 'm)" opacity=".5"/>';
    // two ridges of firs, the near one darker
    s += '<path d="M0,66 Q30,56 62,62 T120,60 T160,64 L160,72 L0,72Z" style="fill:' + "var(--r1)" + '"/>';
    s += stand(-4, 164, 70, 6, 13, 7, "var(--r2)", 7, 0.9);
    // the river: wide at the foot, bending away to the horizon, the low sun lying on it
    s += '<path d="M0,160 L0,108 Q38,92 70,86 Q104,80 122,73 L160,70 L160,160Z" fill="url(#' + id + 'w)"/>';
    s += '<path d="M76,72 Q96,72 130,70 L160,70 L160,76 Q120,80 98,86 Q80,94 62,104 Z" fill="url(#' + id + 'r)" opacity=".5"/>';
    var i, y;
    for (i = 0; i < 9; i++) { y = 78 + i * 9; s += '<path d="M' + n(96 + i * 6) + "," + n(y) + " h" + n(18 + i * 3) + '" stroke="#ffe3ad" stroke-opacity="' + n(0.5 - i * 0.04) + '" stroke-width="' + n(0.8 + i * 0.12) + '" stroke-linecap="round"/>'; }
    for (i = 0; i < 7; i++) { y = 96 + i * 9; s += '<path d="M' + n(10 + i * 8) + "," + n(y) + " h" + n(14 + i * 2) + '" stroke="var(--hz)" stroke-opacity=".34" stroke-width="1" stroke-linecap="round"/>'; }
    // the right bank: dark firs on a point
    s += '<path d="M104,160 Q116,112 132,88 Q146,76 160,72 L160,160Z" style="fill:var(--r5)"/>';
    s += stand(110, 166, 100, 38, 66, 20, "var(--r5)", 3);
    s += stand(122, 168, 84, 22, 38, 13, "var(--r4)", 11, 0.95);
    // the left bank: a gravel bar and the alders gone gold and rust, one bare
    s += '<path d="M0,160 L0,100 Q18,106 34,114 Q44,122 40,134 Q30,148 0,160Z" style="fill:' + mixv("#b9b29f", "var(--hz)", 72) + '"/>';
    s += '<path d="M0,128 Q16,124 28,130 Q36,136 30,144 Q16,152 0,156Z" fill="#fff" opacity=".12"/>';
    var al = [[22, 112, 30, "#d3a043"], [44, 106, 24, "#bb6a2b"], [8, 98, 26, "#e0b85a"], [33, 100, 20, "#c98433"]];
    al.forEach(function (a, k) {
      s += '<rect x="' + (a[0] - 1) + '" y="' + a[1] + '" width="2" height="' + (a[2] * 0.62) + '" style="fill:var(--r5)" opacity=".92"/>';
      s += '<circle cx="' + a[0] + '" cy="' + (a[1] - 4) + '" r="' + (a[2] * 0.4) + '" style="fill:' + mixv(a[3], "var(--hz)", 88) + '"/>' +
        '<circle cx="' + (a[0] - a[2] * 0.16) + '" cy="' + (a[1] - 6) + '" r="' + (a[2] * 0.26) + '" fill="#fff0c4" opacity=".16"/>';
    });
    s += '<g style="stroke:var(--r5)" fill="none" stroke-width="1" stroke-linecap="round" opacity=".85"><path d="M60,114 L60,94 M60,102 L54,94 M60,98 L66,90 M60,94 L57,88 M60,106 L67,100"/></g>';
    // leaves on the water
    for (i = 0; i < 7; i++) s += '<ellipse cx="' + n(46 + i * 7 + (i % 2) * 4) + '" cy="' + n(126 + (i * 5) % 17) + '" rx="2" ry="1" fill="#d99a3c" opacity=".8" transform="rotate(' + (i * 25) + " " + n(46 + i * 7) + " " + n(126 + (i * 5) % 17) + ')"/>';
    return svg(s, "seasons");
  }

  // ---- Catches: a fresh coho on a wet dock board ---------------------------------
  function catches(id) {
    var s = "<defs>" +
      lin(id + "b", [[0, "#34453f"], [0.34, "#5c6e69"], [0.56, "#aebbbc"], [1, "#eef1f1"]], 0, 36, 0, 84) +
      lin(id + "p", [[0, "#7a6c5a"], [1, "#4f4436"]]) +
      lin(id + "t", [[0, "#3d4c46"], [1, "#6c7d78"]], 0, 40, 0, 84) +
      lin(id + "r", [[0, "#e7a2b4"], [0.5, "#d9708c"], [1, "#e7a2b4"]], 0, 52, 0, 66) +
      lin(id + "f", [[0, "#56665f"], [1, "#8d9e99"]], 0, 28, 0, 46) +
      '<filter id="' + id + 'f2" x="-20%" y="-60%" width="140%" height="240%"><feGaussianBlur stdDeviation="2.6"/></filter>' +
      "</defs>";
    // boards: two wide planks, wet, the seam between, nails, a sheen of sky
    var pl = ["#74675a", "#6a5e50", "#7b6e5d"], y0 = [0, 52, 106], i, j;
    for (i = 0; i < 3; i++) {
      s += '<rect x="0" y="' + y0[i] + '" width="160" height="' + (i === 2 ? 54 : 54) + '" style="fill:' + mixv(pl[i], "var(--hz)", 78) + '"/>';
      for (j = 0; j < 6; j++) s += '<path d="M0,' + (y0[i] + 7 + j * 8.4) + " Q50," + (y0[i] + 5 + j * 8.4 + (j % 2 ? 2.4 : -1.2)) + " 100," + (y0[i] + 8 + j * 8.4) + " T160," + (y0[i] + 7 + j * 8.4) + '" fill="none" stroke="#2c241c" stroke-opacity=".17" stroke-width=".6"/>';
      s += '<rect x="0" y="' + (y0[i] + 51.6) + '" width="160" height="2.6" fill="#1c1611" opacity=".6"/>';
    }
    s += '<rect x="0" y="0" width="160" height="160" style="fill:var(--hz)" opacity=".14"/>';
    s += '<ellipse cx="38" cy="96" rx="26" ry="5" style="fill:var(--hz)" opacity=".4"/><ellipse cx="128" cy="30" rx="20" ry="4" style="fill:var(--hz)" opacity=".34"/>';
    [[10, 24], [150, 24], [10, 78], [150, 78], [10, 132], [150, 132]].forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.5" fill="#241d16" opacity=".6"/><circle cx="' + (p[0] - .4) + '" cy="' + (p[1] - .5) + '" r=".6" fill="#fff" opacity=".35"/>'; });
    // the fish, laid across the boards, its head to the left
    s += '<ellipse cx="82" cy="86" rx="64" ry="9" fill="#120e0a" opacity=".55" filter="url(#' + id + 'f2)"/>';
    s += '<g transform="rotate(-7 82 58)">';
    // tail, fins behind the body
    s += '<path d="M116,55 L150,33 Q134,60 150,87 L116,65Z" fill="url(#' + id + 't)"/>';
    s += '<path d="M116,55 L150,33 Q142,46 139,58" fill="none" stroke="#1d2723" stroke-opacity=".5" stroke-width=".8"/>';
    s += '<path d="M64,37 L78,22 Q86,25 94,38Z" fill="url(#' + id + 'f)"/><path d="M104,46 L112,38 L116,48Z" fill="#2e3b36" opacity=".8"/>';
    s += '<path d="M96,82 L104,95 L112,82Z" fill="#8f9f9a"/><path d="M70,80 L72,93 L86,82Z" fill="#a6b2ae"/>';
    // the body
    s += '<path d="M16,59 C21,43 46,34 74,34 C98,34 112,46 122,56 L122,64 C112,74 98,84 74,84 C46,84 21,75 16,59Z" fill="url(#' + id + 'b)"/>';
    // the pink of its side, a band along the middle
    s += '<path d="M40,59 C60,54 90,54 118,58 L118,63 C92,67 62,67 40,63Z" fill="url(#' + id + 'r)" opacity=".62"/>';
    // spots on the back
    for (i = 0; i < 26; i++) { var px = 52 + (i * 37) % 66, py = 41 + ((i * 53) % 14) * 0.95; s += '<circle cx="' + px + '" cy="' + n(py + (px - 52) * 0.05) + '" r="' + n(0.7 + (i % 3) * 0.3) + '" fill="#1a2420" opacity=".55"/>'; }
    // the gill cover, the jaw, the eye
    s += '<path d="M40,40 C47,53 47,68 38,80" fill="none" stroke="#25302c" stroke-opacity=".5" stroke-width="1.3"/>';
    s += '<path d="M17,60 C26,64 36,66 44,64" fill="none" stroke="#25302c" stroke-opacity=".55" stroke-width="1"/>';
    s += '<circle cx="28" cy="53.5" r="3.4" fill="#e8eaea"/><circle cx="28" cy="53.5" r="2.5" fill="#0d1210"/><circle cx="27.2" cy="52.6" r=".9" fill="#fff"/>';
    // a wet shine along its back
    s += '<path d="M30,44 C54,36 90,36 112,46" fill="none" stroke="#fff" stroke-opacity=".34" stroke-width="1.6" stroke-linecap="round"/>';
    s += "</g>";
    // drops of water on the boards
    [[30, 104, 2.2], [60, 99, 1.6], [112, 98, 2.4], [136, 90, 1.5], [96, 26, 1.8], [20, 36, 1.5]].forEach(function (d) {
      s += '<ellipse cx="' + d[0] + '" cy="' + d[1] + '" rx="' + d[2] + '" ry="' + n(d[2] * 0.7) + '" fill="#e9eef0" opacity=".5"/><ellipse cx="' + (d[0] - d[2] * 0.3) + '" cy="' + (d[1] - d[2] * 0.3) + '" rx="' + n(d[2] * 0.35) + '" ry="' + n(d[2] * 0.25) + '" fill="#fff" opacity=".8"/>';
    });
    return svg(s, "catches");
  }

  // ---- Crew: three men in a wooden rowboat on calm water, firs behind -------------
  function man(x, y, k, coat, cap) {
    // sitting: shoulders, a cap, no face; the boat hides him below the gunwale
    var s = "";
    s += '<path d="M' + (x - 11) + "," + (y + 38) + " Q" + (x - 12.5) + "," + (y + 8) + " " + x + "," + (y + 5) + " Q" + (x + 12.5) + "," + (y + 8) + " " + (x + 11) + "," + (y + 38) + 'Z" fill="' + coat + '"/>';
    s += '<path d="M' + (x - 11) + "," + (y + 14) + " Q" + (x - 4) + "," + (y + 10) + " " + (x + 2) + "," + (y + 22) + '" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="1.2"/>';
    s += '<circle cx="' + x + '" cy="' + (y - 1) + '" r="5.6" fill="#2a2420"/>';
    if (cap) s += '<path d="M' + (x - 6.4) + "," + (y - 2) + " Q" + x + "," + (y - 11.4) + " " + (x + 6.4) + "," + (y - 2) + " L" + (x + 10) + "," + (y - 1) + " L" + (x - 6.4) + "," + (y - 0.4) + 'Z" fill="' + cap + '"/>';
    return s;
  }
  function crew(id) {
    var s = "<defs>" +
      lin(id + "k", [[0, "var(--sky1)"], [1, "var(--hz)"]], 0, 0, 0, 68) +
      lin(id + "w", [[0, mixv("var(--water1)", "var(--hz)", 55)], [1, "var(--water2)"]], 0, 66, 0, 160) +
      lin(id + "h", [[0, "#9a7648"], [0.5, "#765733"], [1, "#4f3822"]], 0, 84, 0, 112) +
      lin(id + "m", [[0, "var(--hz)", 0], [1, "var(--hz)", 0.85]], 0, 52, 0, 72) +
      '<filter id="' + id + 'f" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="1.2"/></filter>' +
      "</defs>";
    s += '<rect width="160" height="70" fill="url(#' + id + 'k)"/>';
    s += '<path d="M0,56 Q24,48 48,53 T98,50 T160,54 L160,72 L0,72Z" style="fill:var(--r0)"/>';
    s += stand(-4, 164, 70, 12, 24, 9, "var(--r2)", 5, 0.95);
    s += stand(-4, 90, 70, 18, 32, 11, "var(--r3)", 9);
    s += '<rect x="0" y="52" width="160" height="20" fill="url(#' + id + 'm)"/>';
    s += '<rect x="0" y="68" width="160" height="92" fill="url(#' + id + 'w)"/>';
    // the near shore's dark firs, right
    s += stand(130, 170, 74, 30, 52, 20, "var(--r5)", 2);
    s += '<path d="M118,74 Q140,70 160,72 L160,78 L118,78Z" style="fill:var(--r5)"/>';
    // their reflection and the calm of the water
    s += '<g opacity=".28" transform="translate(0 148) scale(1 -1.1)" filter="url(#' + id + 'f)">' + stand(112, 168, 74, 22, 40, 20, "var(--r5)", 2) + "</g>";
    var i;
    for (i = 0; i < 10; i++) s += '<path d="M' + n(6 + (i * 37) % 70) + "," + n(80 + i * 8) + " h" + n(16 + (i % 4) * 6) + '" stroke="var(--hz)" stroke-opacity=".32" stroke-width=".9" stroke-linecap="round"/>';
    // the boat: wake and shadow, the hull in planks, the gunwale, the bow lifted
    s += '<ellipse cx="78" cy="109" rx="58" ry="5" fill="#0d1412" opacity=".42" filter="url(#' + id + 'f)"/>';
    // the men first (the hull's top covers their lower halves), a rod and an oar
    s += '<path d="M112,70 Q134,40 150,56" fill="none" stroke="#2a2218" stroke-width="1.2" stroke-linecap="round"/><path d="M150,56 L150.5,98" stroke="#e6ecee" stroke-opacity=".7" stroke-width=".5"/>';
    s += '<path d="M52,92 L36,112" stroke="#8a6a45" stroke-width="2.2" stroke-linecap="round"/><path d="M38,112 l-5,3.4" stroke="#6a4e2f" stroke-width="3.6" stroke-linecap="round"/>';
    s += man(50, 51, 0, "#35453f", "#1d2623") + man(79, 49, 1, "#5a4636", null) + man(108, 52, 2, "#3b4756", "#221f1b");
    s += '<path d="M24,86 L136,86 L144,76 L146,78 Q142,100 112,108 L52,108 Q28,104 24,86Z" fill="url(#' + id + 'h)"/>';
    for (i = 0; i < 3; i++) s += '<path d="M' + n(28 + i * 2.6) + "," + n(92 + i * 5) + " Q80," + n(94.4 + i * 5) + " " + n(142 - i * 4.4) + "," + n(88 + i * 5) + '" fill="none" stroke="#2a1d10" stroke-opacity=".5" stroke-width=".8"/>';
    s += '<path d="M24,86 L136,86 L145,75" fill="none" stroke="#c6a06a" stroke-width="2.4" stroke-linecap="round"/>';
    s += '<path d="M26,89 L134,89" stroke="#2a1d10" stroke-opacity=".4" stroke-width="1.2"/>';
    s += '<path d="M44,104 Q80,108 118,102" stroke="#fff" stroke-opacity=".22" stroke-width="1" fill="none"/>';
    // its ripple and its reflection
    s += '<path d="M22,110 Q78,118 140,108" fill="none" stroke="var(--hz)" stroke-opacity=".5" stroke-width="1.1" stroke-linecap="round"/>';
    s += '<ellipse cx="82" cy="122" rx="50" ry="5" fill="#3b2a18" opacity=".3" filter="url(#' + id + 'f)"/>';
    return svg(s, "crew");
  }

  RIG.homeart = { gear: gear, seasons: seasons, catches: catches, crew: crew };
})(typeof window !== "undefined" ? window : globalThis);
