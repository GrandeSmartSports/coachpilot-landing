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

  // ---- shared brushwork -------------------------------------------------------
  function rnd(seed) {
    var k = (seed | 0) % 233280; if (k <= 0) k += 233280;
    return function () { k = (k * 9301 + 49297) % 233280; return k / 233280; };
  }
  // the filters every picture carries: a waver in an edge (so a fir is never ruled),
  // three softnesses, and the paper's tooth laid over all of it
  function common(id) {
    return '<filter id="' + id + 'r" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".07 .05" numOctaves="2" seed="4" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="3.4" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation=".35"/></filter>' +
      '<filter id="' + id + 'q" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".05 .04" numOctaves="2" seed="9" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="4.6" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1"/></filter>' +
      '<filter id="' + id + 'b1" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="1"/></filter>' +
      '<filter id="' + id + 'b2" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="2.4"/></filter>' +
      '<filter id="' + id + 'b4" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="4.5"/></filter>' +
      '<filter id="' + id + 'n" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="5"/><feColorMatrix type="matrix" values="0 0 0 0 .08  0 0 0 0 .06  0 0 0 0 .05  0 0 0 .9 -.38"/></filter>' +
      '<filter id="' + id + 'y" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".6 .9" numOctaves="2" seed="11"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 .97  0 0 0 0 .9  0 0 0 .7 -.34"/></filter>';
  }
  function tooth(id) {
    return '<rect width="160" height="160" fill="#000" filter="url(#' + id + 'n)" opacity=".26"/><rect width="160" height="160" fill="#000" filter="url(#' + id + 'y)" opacity=".08"/>';
  }
  // a conifer in boughs that droop, thin at the tip, a ragged edge; each half its own path
  function fir2(x, base, h, w, fill, k) {
    var r = rnd(Math.round(x * 13 + base * 7 + (k || 0))), tiers = 7, sg, out = "", i, y0, yo, hw, d, xi, yi, ty = base - h, lean = (r() - 0.5) * w * 0.5;
    function ax(y) { return x + lean * (base - y) / h; }
    for (sg = -1; sg <= 1; sg += 2) {
      d = "M" + n(ax(ty)) + "," + n(ty);
      for (i = 0; i < tiers; i++) {
        y0 = ty + h * 0.9 * (i / tiers); yo = Math.min(base, y0 + (h / tiers) * (1.35 + r() * 0.35));
        hw = (w / 2) * (0.22 + 0.78 * (i + 1) / tiers) * (0.7 + r() * 0.6);
        d += "Q" + n(ax(y0) + sg * hw * 0.5) + "," + n(y0 + (yo - y0) * 0.28) + " " + n(ax(yo) + sg * hw) + "," + n(yo);
        xi = ax(yo) + sg * hw * (0.2 + r() * 0.14); yi = Math.min(base, yo - (h / tiers) * (0.38 + r() * 0.2));
        d += "L" + n(xi) + "," + n(yi);
      }
      d += "L" + n(x + sg * 0.5) + "," + n(base) + "L" + n(x - sg * 0.4) + "," + n(base) + "Z";
      out += '<path d="' + d + '" style="fill:' + fill + '"/>';
    }
    return out;
  }
  function stand2(x0, x1, base, hmin, hmax, w, fill, seed, op) {
    var s = "", x = x0, k = seed || 1;
    while (x < x1) {
      k = (k * 9301 + 49297) % 233280;
      var r = k / 233280, h = hmin + r * (hmax - hmin);
      s += fir2(x, base, h, w * (0.8 + r * 0.5), fill, seed);
      x += w * (0.42 + r * 0.3);
    }
    return op ? '<g opacity="' + op + '">' + s + "</g>" : s;
  }
  // a mist: a band of the horizon's own colour, thickest at the middle
  function mist(id, y, hgt, op) {
    return '<rect x="-10" y="' + y + '" width="180" height="' + hgt + '" style="fill:var(--hz)" opacity="' + op + '" filter="url(#' + id + 'b4)"/>';
  }

  // ---- Gear: an old tackle tray, close, in the light off the water ---------------
  // a plug (crankbait): head left, a lip, trebles; local origin at its middle
  function plug(id, x, y, L, rot, back, belly, bars, k) {
    var H = L * 0.27, h2 = H * 0.5, c = id + "pl" + k, hd = -L / 2;
    var body = "M" + n(hd) + ",0.6C" + n(hd + 2) + "," + n(-h2 * 1.05) + " " + n(-L * 0.12) + "," + n(-h2 * 1.2) + " " + n(L * 0.12) + "," + n(-h2 * 0.98) +
      "C" + n(L * 0.34) + "," + n(-h2 * 0.74) + " " + n(L * 0.44) + "," + n(-h2 * 0.22) + " " + n(L / 2) + ",0C" + n(L * 0.44) + "," + n(h2 * 0.4) + " " + n(L * 0.3) + "," + n(h2 * 0.84) + " " + n(L * 0.05) + "," + n(h2 * 1.1) +
      "C" + n(-L * 0.18) + "," + n(h2 * 1.24) + " " + n(hd + 2) + "," + n(h2 * 1.08) + " " + n(hd) + ",0.6Z";
    var s = '<g transform="translate(' + x + " " + y + ") rotate(" + rot + ')">';
    s += '<defs><linearGradient id="' + c + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:' + back + '"/><stop offset=".45" style="stop-color:' + mixv(back, belly, 55) + '"/><stop offset=".78" style="stop-color:' + belly + '"/><stop offset="1" style="stop-color:' + mixv(belly, "#6a5a40", 70) + '"/></linearGradient><clipPath id="' + c + 'c"><path d="' + body + '"/></clipPath></defs>';
    s += '<ellipse cx="2" cy="' + n(H * 0.95) + '" rx="' + n(L * 0.5) + '" ry="' + n(H * 0.3) + '" fill="#0c0a07" opacity=".5" filter="url(#' + id + 'b1)"/>';
    // a lip of clear plastic under the head
    s += '<path d="M' + n(hd + 2.5) + "," + n(h2 * 0.5) + " L" + n(hd - 5.5) + "," + n(h2 * 1.9) + " L" + n(hd - 1) + "," + n(h2 * 2.2) + " L" + n(hd + 6) + "," + n(h2 * 0.9) + 'Z" fill="#9fb2b8" opacity=".62"/>';
    s += '<path d="' + body + '" fill="url(#' + c + 'g)"/>';
    s += '<g clip-path="url(#' + c + 'c)">';
    // scales: rows of small arcs; or bars, if it wears them
    var i, j;
    for (i = 0; i < 3; i++) for (j = 0; j < 9; j++) s += '<path d="M' + n(hd + 6 + j * L * 0.1 + (i % 2) * L * 0.05) + "," + n(-h2 * 0.5 + i * h2 * 0.6) + " q" + n(L * 0.025) + ",-0.2 " + n(L * 0.02) + ',' + n(h2 * 0.46) + '" fill="none" stroke="#000" stroke-opacity=".13" stroke-width=".5"/>';
    if (bars) for (i = 0; i < 6; i++) s += '<path d="M' + n(hd + L * (0.26 + i * 0.1)) + "," + n(-h2 * 1.4) + " l" + n(L * 0.03) + "," + n(H * 2.6) + '" stroke="#2c2016" stroke-opacity=".5" stroke-width="' + n(L * 0.045) + '"/>';
    s += '<rect x="' + hd + '" y="' + n(h2 * 0.1) + '" width="' + L + '" height="' + n(H) + '" fill="#000" opacity=".16"/>';
    s += '<path d="M' + n(hd + 3) + "," + n(-h2 * 0.62) + " C" + n(-L * 0.1) + "," + n(-h2 * 0.9) + " " + n(L * 0.2) + "," + n(-h2 * 0.8) + " " + n(L * 0.4) + "," + n(-h2 * 0.3) + '" fill="none" stroke="#fff6df" stroke-opacity=".55" stroke-width="' + n(H * 0.1) + '" stroke-linecap="round" filter="url(#' + id + 'b1)"/>';
    s += "</g>";
    // gill line, painted eye
    s += '<path d="M' + n(hd + L * 0.22) + "," + n(-h2 * 0.9) + " Q" + n(hd + L * 0.27) + ",0 " + n(hd + L * 0.2) + "," + n(h2 * 0.9) + '" fill="none" stroke="#1d1710" stroke-opacity=".5" stroke-width=".7"/>';
    s += '<circle cx="' + n(hd + L * 0.13) + '" cy="' + n(-h2 * 0.2) + '" r="' + n(H * 0.17) + '" fill="#e9dfbd"/><circle cx="' + n(hd + L * 0.13) + '" cy="' + n(-h2 * 0.2) + '" r="' + n(H * 0.09) + '" fill="#171109"/>';
    // two treble hooks: a ring and three fine barbs each
    [[L * 0.06, h2 * 1.1], [L / 2 - 0.5, 0]].forEach(function (p) {
      s += '<circle cx="' + n(p[0]) + '" cy="' + n(p[1] + 0.8) + '" r="1" fill="none" stroke="#a9b1b4" stroke-width=".5"/>' +
        '<path d="M' + n(p[0]) + "," + n(p[1] + 1.6) + " q-2,3 -4.4,2.2 M" + n(p[0]) + "," + n(p[1] + 1.6) + " q2,3.4 4.6,2 M" + n(p[0]) + "," + n(p[1] + 1.6) + " q0.4,3.4 0.4,5.4" + '" fill="none" stroke="#9ba3a6" stroke-width=".7" stroke-linecap="round"/>';
    });
    return s + "</g>";
  }
  // a spoon: hammered, tarnished, a split ring and a hook
  function spoon(id, x, y, L, rot, c1, c2, stripe, k) {
    var W = L * 0.4, c = id + "sp" + k;
    var body = "M0," + n(-L / 2) + "C" + n(W * 0.9) + "," + n(-L * 0.4) + " " + n(W * 1.12) + "," + n(L * 0.12) + " " + n(W * 0.3) + "," + n(L / 2) + "L" + n(-W * 0.3) + "," + n(L / 2) + "C" + n(-W * 1.12) + "," + n(L * 0.12) + " " + n(-W * 0.9) + "," + n(-L * 0.4) + " 0," + n(-L / 2) + "Z";
    var s = '<g transform="translate(' + x + " " + y + ") rotate(" + rot + ')">';
    s += '<defs><linearGradient id="' + c + 'g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:' + mixv(c2, "#201a12", 60) + '"/><stop offset=".26" style="stop-color:' + c1 + '"/><stop offset=".42" style="stop-color:#fff8e6"/><stop offset=".62" style="stop-color:' + c2 + '"/><stop offset="1" style="stop-color:' + mixv(c2, "#201a12", 55) + '"/></linearGradient>' +
      '<radialGradient id="' + c + 'p" cx=".5" cy=".6" r=".7"><stop offset="0" stop-color="#3a2c1c" stop-opacity=".0"/><stop offset=".7" stop-color="#3a2c1c" stop-opacity=".22"/><stop offset="1" stop-color="#2a1e12" stop-opacity=".5"/></radialGradient><clipPath id="' + c + 'c"><path d="' + body + '"/></clipPath></defs>';
    s += '<ellipse cx="2.4" cy="2" rx="' + n(W * 1.1) + '" ry="' + n(L * 0.48) + '" fill="#0c0a07" opacity=".5" filter="url(#' + id + 'b1)"/>';
    s += '<path d="' + body + '" fill="url(#' + c + 'g)"/><path d="' + body + '" fill="url(#' + c + 'p)"/>';
    s += '<g clip-path="url(#' + c + 'c)">';
    if (stripe) s += '<path d="M' + n(-W * 0.2) + "," + n(-L * 0.5) + " L" + n(W * 0.34) + "," + n(-L * 0.5) + " L" + n(W * 0.18) + "," + n(L * 0.5) + " L" + n(-W * 0.36) + "," + n(L * 0.5) + 'Z" fill="' + stripe + '" opacity=".62"/>';
    var i, rr = rnd(k * 17 + 5);
    for (i = 0; i < 16; i++) s += '<circle cx="' + n((rr() - 0.5) * W * 1.5) + '" cy="' + n((rr() - 0.5) * L * 0.9) + '" r="' + n(0.5 + rr() * 0.7) + '" fill="#000" opacity=".13"/>';
    s += "</g>";
    s += '<path d="M' + n(-W * 0.6) + "," + n(-L * 0.18) + " Q" + n(-W * 0.4) + "," + n(L * 0.2) + " " + n(-W * 0.12) + "," + n(L * 0.4) + '" fill="none" stroke="#fffbea" stroke-opacity=".5" stroke-width=".9" stroke-linecap="round" filter="url(#' + id + 'b1)"/>';
    s += '<circle cx="0" cy="' + n(-L * 0.44) + '" r="1.3" fill="#1b140c"/><circle cx="0" cy="' + n(-L * 0.55) + '" r="2" fill="none" stroke="#a7aeb0" stroke-width=".8"/>';
    s += '<circle cx="0" cy="' + n(L * 0.51) + '" r="1.7" fill="none" stroke="#a7aeb0" stroke-width=".8"/><path d="M0,' + n(L * 0.52 + 1.7) + " q-3,3.4 -0.4,6.4 M0," + n(L * 0.52 + 1.7) + ' q3.6,2 3,5" fill="none" stroke="#9ba3a6" stroke-width=".8" stroke-linecap="round"/>';
    return s + "</g>";
  }
  function gear(id) {
    var s = "<defs>" + common(id) +
      lin(id + "w", [[0, "#8a7d6a"], [0.5, "#6e6252"], [1, "#4a4033"]], 0, 0, 0, 130) +
      lin(id + "o", [[0, "#8a6a46"], [0.4, "#654a2e"], [1, "#3a2a1a"]], 0, 8, 0, 120) +
      lin(id + "d", [[0, "#9a7b55"], [0.5, "#6a4e31"], [1, "#46321e"]], 0, 0, 0, 10) +
      lin(id + "f", [[0, "#5a5a45"], [1, "#3c3d30"]], 0, 15, 0, 113) +
      '<linearGradient id="' + id + 'is" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".4"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="' + id + 'iw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>' +
      '<radialGradient id="' + id + 'li" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(150 10) scale(130 110)"><stop offset="0" style="stop-color:var(--hz)" stop-opacity=".55"/><stop offset="1" style="stop-color:var(--hz)" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="' + id + 'vg" cx=".5" cy=".42" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#0b0805" stop-opacity=".4"/></radialGradient>' +
      '<linearGradient id="' + id + 'sp" gradientUnits="objectBoundingBox" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:#4c5d3d"/><stop offset=".3" style="stop-color:#8da474"/><stop offset=".55" style="stop-color:#5f7549"/><stop offset="1" style="stop-color:#34432a"/></linearGradient>' +
      "</defs>";
    var i, j, r = rnd(41);
    // the dock behind, out of focus: grey boards, a seam, the light on it
    s += '<g filter="url(#' + id + 'b1)">';
    for (i = 0; i < 3; i++) {
      s += '<rect x="-4" y="' + (i * 54 - 2) + '" width="170" height="56" style="fill:' + mixv(["#8b8071", "#7d7262", "#928675"][i], "var(--hz)", 80) + '"/>';
      s += '<rect x="-4" y="' + (i * 54 + 52) + '" width="170" height="3" fill="#1b1510" opacity=".6"/>';
      for (j = 0; j < 5; j++) s += '<path d="M-4,' + (i * 54 + 8 + j * 10) + " Q60," + (i * 54 + 6 + j * 10 + r() * 3) + " 164," + (i * 54 + 9 + j * 10) + '" fill="none" stroke="#2f271f" stroke-opacity=".18" stroke-width=".7"/>';
    }
    s += "</g>";
    s += '<g transform="rotate(-2.4 80 62)">';
    // the tray's shadow on the boards, then the tray: a frame of old oak
    s += '<rect x="10" y="14" width="150" height="116" rx="5" fill="#0b0805" opacity=".6" filter="url(#' + id + 'b2)"/>';
    s += '<rect x="4" y="6" width="152" height="118" rx="5" fill="url(#' + id + 'o)"/>';
    for (j = 0; j < 7; j++) s += '<path d="M6,' + (10 + j * 17) + " Q50," + (8 + j * 17 + r() * 3) + " 100," + (11 + j * 17) + " T154," + (10 + j * 17) + '" fill="none" stroke="#1f150b" stroke-opacity=".28" stroke-width=".6"/>';
    s += '<rect x="4" y="6" width="152" height="3" rx="1.5" fill="#d9b982" opacity=".4"/><rect x="153" y="8" width="3" height="114" fill="#d9b982" opacity=".16"/>';
    // the floor of it, felt gone dark, and the shadow the frame throws in
    s += '<rect x="13" y="14" width="134" height="100" rx="1.5" fill="url(#' + id + 'f)"/>';
    // dividers: oak strips, their lit edges and the shadow behind each
    function vdiv(x, y0, y1) { return '<rect x="' + (x + 1.6) + '" y="' + y0 + '" width="5" height="' + (y1 - y0) + '" fill="#000" opacity=".4" filter="url(#' + id + 'b1)"/><rect x="' + x + '" y="' + y0 + '" width="3.2" height="' + (y1 - y0) + '" fill="url(#' + id + 'o)"/><rect x="' + x + '" y="' + y0 + '" width="1" height="' + (y1 - y0) + '" fill="#e0c28c" opacity=".35"/>'; }
    function hdiv(y, x0, x1) { return '<rect x="' + x0 + '" y="' + (y + 1.4) + '" width="' + (x1 - x0) + '" height="4" fill="#000" opacity=".4" filter="url(#' + id + 'b1)"/><rect x="' + x0 + '" y="' + y + '" width="' + (x1 - x0) + '" height="3" fill="url(#' + id + 'd)"/><rect x="' + x0 + '" y="' + y + '" width="' + (x1 - x0) + '" height="0.9" fill="#e0c28c" opacity=".4"/>'; }
    var cells = [[13, 14, 56, 100], [58, 14, 46, 49], [58, 63, 46, 51], [104, 14, 43, 33], [104, 47, 43, 67]];
    cells.forEach(function (c) { s += '<rect x="' + c[0] + '" y="' + c[1] + '" width="' + c[2] + '" height="12" fill="url(#' + id + 'is)"/><rect x="' + c[0] + '" y="' + c[1] + '" width="9" height="' + c[3] + '" fill="url(#' + id + 'iw)"/>'; });
    // L: three plugs, laid at angles
    s += plug(id, 36, 42, 31, -66, "#566644", "#dcd2b0", false, 1);
    s += plug(id, 24, 60, 30, -74, "#7b4e37", "#dcbe7c", true, 2);
    s += plug(id, 44, 88, 34, 62, "#4d5d68", "#d3d6cd", false, 3);
    // MT: a spool of green monofilament, on its flat, in the light
    var cx = 81, cy = 41;
    s += '<ellipse cx="' + (cx + 3) + '" cy="' + (cy + 11) + '" rx="22" ry="8" fill="#000" opacity=".5" filter="url(#' + id + 'b1)"/>';
    s += '<path d="M' + (cx - 18) + "," + (cy + 2) + " L" + (cx - 18) + "," + (cy + 8) + " A18,8 0 0 0 " + (cx + 18) + "," + (cy + 8) + " L" + (cx + 18) + "," + (cy + 2) + 'Z" fill="#5a5f60"/>';
    s += '<path d="M' + (cx - 15) + "," + (cy - 1) + " L" + (cx - 15) + "," + (cy + 8) + " A15,6.6 0 0 0 " + (cx + 15) + "," + (cy + 8) + " L" + (cx + 15) + "," + (cy - 1) + 'Z" fill="url(#' + id + 'sp)"/>';
    for (i = 0; i < 6; i++) s += '<path d="M' + (cx - 15) + "," + (cy + 1 + i * 1.3) + " A15,6.6 0 0 0 " + (cx + 15) + "," + (cy + 1 + i * 1.3) + '" fill="none" stroke="#1d2a14" stroke-opacity=".28" stroke-width=".4"/>';
    s += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="18" ry="8" style="fill:' + "#a9aeb0" + '"/><ellipse cx="' + cx + '" cy="' + (cy - 0.6) + '" rx="16.4" ry="6.9" fill="#d2d6d6"/>';
    s += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="14.6" ry="6" fill="url(#' + id + 'sp)"/>';
    for (i = 0; i < 5; i++) s += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (13.6 - i * 1.7) + '" ry="' + (5.4 - i * 0.68) + '" fill="none" stroke="#1d2a14" stroke-opacity=".3" stroke-width=".4"/>';
    s += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="5" ry="2.1" fill="#bdc2c4"/><ellipse cx="' + cx + '" cy="' + (cy + 0.2) + '" rx="3.2" ry="1.3" fill="#262a2b"/>';
    s += '<path d="M' + (cx - 14) + "," + (cy - 2) + " Q" + (cx - 6) + "," + (cy - 5.4) + " " + (cx + 4) + "," + (cy - 5) + '" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="1" stroke-linecap="round" filter="url(#' + id + 'b1)"/>';
    // MB: two spoons, one pewter with a faded red stripe, one brass
    s += spoon(id, 72, 90, 27, 14, "#c9cdc9", "#8b9496", "#8c3a2c", 1);
    s += spoon(id, 91, 86, 24, -16, "#e2c27c", "#a07c34", null, 2);
    // RT: three jigs in a row, lead heads, skirts of silk and bucktail
    var jc = [["#7b8a4e", "#556332"], ["#c28a45", "#8a5a26"], ["#4a4f58", "#2b2f36"]];
    for (i = 0; i < 3; i++) {
      var jx = 113 + i * 13, jy = 24;
      s += '<ellipse cx="' + (jx + 2.4) + '" cy="' + (jy + 8) + '" rx="5" ry="9" fill="#000" opacity=".38" filter="url(#' + id + 'b1)"/>';
      for (j = 0; j < 11; j++) s += '<path d="M' + jx + "," + (jy + 2) + " q" + n((j - 5) * 0.9) + ",7 " + n((j - 5) * 1.35) + "," + n(11 + (j % 3)) + '" fill="none" stroke="' + (j % 3 ? jc[i][0] : jc[i][1]) + '" stroke-width="1.15" stroke-linecap="round" stroke-opacity=".92"/>';
      s += '<circle cx="' + jx + '" cy="' + (jy - 2) + '" r="3.6" fill="#7e858a"/><circle cx="' + (jx - 1) + '" cy="' + (jy - 3.2) + '" r="1.6" fill="#e9eceb" opacity=".7"/><circle cx="' + (jx + 1.8) + '" cy="' + (jy - 2.4) + '" r=".6" fill="#14181b"/>';
      s += '<path d="M' + jx + "," + (jy - 5.4) + " q0,-2 1.6,-2.6" + '" fill="none" stroke="#9ba3a6" stroke-width=".7" stroke-linecap="round"/>';
    }
    // RB: a paddletail swimbait, a curled worm, a hook with a bead
    s += '<ellipse cx="127" cy="94" rx="19" ry="5" fill="#000" opacity=".35" filter="url(#' + id + 'b1)"/>';
    s += '<path d="M112,70 C119,66 133,66 139,71 C141,73 142,77 139,79 C132,83 118,82 112,76Z" style="fill:' + mixv("#7d8f62", "var(--hz)", 90) + '" opacity=".95"/>';
    s += '<path d="M112,70 C119,66 133,66 139,71 C130,70 120,70 112,73Z" fill="#fff" opacity=".2"/>';
    s += '<path d="M138,72 C143,69 147,70 148,66 C149,72 147,76 148,81 C146,77 142,78 138,78Z" style="fill:' + mixv("#7d8f62", "var(--hz)", 80) + '"/>';
    s += '<circle cx="117" cy="72.4" r="1.5" fill="#d9d4a8"/><circle cx="117" cy="72.4" r=".7" fill="#16140c"/>';
    s += '<path d="M112,98 C108,89 120,86 124,92 C128,98 120,103 117,98" fill="none" stroke="#3b2a3c" stroke-width="4.4" stroke-linecap="round"/><path d="M112,98 C108,89 120,86 124,92 C128,98 120,103 117,98" fill="none" stroke="#6a4a69" stroke-width="2.4" stroke-linecap="round"/><path d="M111,92 C113,88 117,87 120,88.6" fill="none" stroke="#c9b3c9" stroke-opacity=".55" stroke-width="1" stroke-linecap="round"/>';
    s += '<path d="M136,104 q8,-6 12,1" fill="none" stroke="#9ba3a6" stroke-width=".8" stroke-linecap="round"/><circle cx="135.4" cy="104.4" r="1.4" fill="#b88a3c"/>';
    // the frame's brass at the corners, gone green at the screws
    [[7, 9], [147, 9]].forEach(function (p) { s += '<rect x="' + p[0] + '" y="' + p[1] + '" width="6" height="9" rx="1" fill="#a58545"/><rect x="' + p[0] + '" y="' + p[1] + '" width="6" height="9" rx="1" fill="#5c7b5a" opacity=".3"/><circle cx="' + (p[0] + 3) + '" cy="' + (p[1] + 4.5) + '" r="1" fill="#3a2f18"/>'; });
    s += "</g>";
    s += '<rect width="160" height="160" fill="url(#' + id + 'li)"/><rect width="160" height="160" fill="url(#' + id + 'vg)"/>';
    s += tooth(id);
    return svg(s, "gear");
  }

  // ---- Seasons: a river in the first mist of autumn, firs in layers ---------------
  function seasons(id) {
    var s = "<defs>" + common(id) +
      lin(id + "k", [[0, "var(--sky1)"], [0.7, mixv("var(--sky1)", "var(--hz)", 40)], [1, "var(--hz)"]], 0, 0, 0, 76) +
      lin(id + "w", [[0, mixv("var(--hz)", "var(--water1)", 62)], [0.3, mixv("var(--hz)", "var(--water1)", 28)], [0.6, "var(--water1)"], [1, "var(--water2)"]], 0, 72, 0, 160) +
      '<radialGradient id="' + id + 'r" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(108 66) scale(78 46)"><stop offset="0" stop-color="#ffe2a8" stop-opacity=".9"/><stop offset=".4" stop-color="#f3b872" stop-opacity=".38"/><stop offset="1" stop-color="#f3b872" stop-opacity="0"/></radialGradient>' +
      lin(id + "m", [[0, "var(--hz)", 0], [0.55, "var(--hz)", 0.8], [1, "var(--hz)", 0]], 0, 50, 0, 80) +
      lin(id + "fd", [[0, "#000", 0], [1, "#000", 0.35]], 0, 118, 0, 160) +
      "</defs>";
    var i, y, r = rnd(23);
    s += '<rect y="-30" width="160" height="110" fill="url(#' + id + 'k)"/><rect y="-30" width="160" height="116" fill="url(#' + id + 'r)"/>';
    s += '<g transform="translate(0 -20)">';
    // a far range, hardly there: blue in the air, a pale light on its east faces
    s += '<g filter="url(#' + id + 'q)"><path d="M-6,70 L8,56 L22,60 L40,44 L52,50 L68,34 L82,46 L96,40 L112,54 L128,48 L146,60 L166,56 L166,76 L-6,76Z" style="fill:' + mixv("var(--r0)", "var(--hz)", 70) + '" opacity=".8"/>' +
      '<path d="M68,34 L82,46 L74,58 L64,48Z" style="fill:var(--hz)" opacity=".34"/></g>';
    s += mist(id, 54, 20, 0.78);
    // the first ridge of firs, blue and soft, then more mist in the hollows
    s += '<g filter="url(#' + id + 'q)">' + stand2(-8, 168, 72, 7, 14, 6, mixv("var(--r1)", "var(--hz)", 64), 7, 0.9) + "</g>";
    s += mist(id, 62, 14, 0.7);
    s += '<g filter="url(#' + id + 'r)">' + stand2(-8, 168, 77, 12, 22, 8, mixv("var(--r2)", "var(--hz)", 74), 5, 1) + "</g>";
    s += '<rect x="0" y="52" width="160" height="30" fill="url(#' + id + 'm)" opacity=".4"/>';
    // the river, from the far bend to the foot, still enough to carry the light
    s += '<path d="M0,190 L0,96 Q40,88 74,82 Q106,78 130,76 L160,75 L160,190Z" fill="url(#' + id + 'w)"/>';
    // the far banks, upside down and blurred, the way still water holds them
    s += '<g opacity=".4" filter="url(#' + id + 'b2)" transform="translate(0 154) scale(1 -1.25)">' + stand2(-8, 168, 77, 10, 20, 8, mixv("var(--r2)", "var(--hz)", 74), 5, 1) + "</g>";
    s += '<path d="M78,74 Q104,74 160,74 L160,86 Q120,88 102,96 Q86,106 70,122 Z" fill="url(#' + id + 'r)" opacity=".85"/>';
    for (i = 0; i < 12; i++) { y = 80 + i * 7; s += '<path d="M' + n(92 + i * 3 + r() * 10) + "," + n(y) + " h" + n(12 + r() * 20 + i * 2.4) + '" stroke="#ffe7b8" stroke-opacity="' + n(0.5 - i * 0.032) + '" stroke-width="' + n(0.7 + i * 0.1) + '" stroke-linecap="round"/>'; }
    for (i = 0; i < 9; i++) { y = 92 + i * 7.5; s += '<path d="M' + n(r() * 70) + "," + n(y) + " h" + n(10 + r() * 22) + '" style="stroke:var(--hz)" stroke-opacity=".28" stroke-width=".8" stroke-linecap="round"/>'; }
    s += mist(id, 72, 10, 0.5);
    // the right bank: dark firs on a point, large and ragged, one sharp near the water
    s += '<path d="M118,190 Q126,128 142,108 Q152,98 160,94 L160,190Z" style="fill:var(--r5)"/>';
    s += '<g opacity=".34" filter="url(#' + id + 'b2)" transform="translate(0 214) scale(1 -1.1)">' + stand2(118, 168, 100, 30, 58, 16, "var(--r5)", 3) + "</g>";
    s += '<g filter="url(#' + id + 'q)" opacity=".8">' + stand2(96, 170, 90, 14, 30, 11, mixv("var(--r3)", "var(--hz)", 70), 17, 1) + "</g>" + '<g filter="url(#' + id + 'r)">' + stand2(112, 170, 100, 22, 40, 14, mixv("var(--r4)", "var(--hz)", 82), 11, 1) + stand2(120, 170, 110, 34, 64, 19, "var(--r5)", 3) + "</g>";
    s += '<g transform="translate(0 -22)">';
    // the left bank: a gravel bar, the alders gone to gold and rust in blots of leaf
    s += '<path d="M0,190 L0,108 Q16,112 32,120 Q44,128 40,140 Q30,152 0,190Z" style="fill:' + mixv("#a9a28e", "var(--hz)", 70) + '"/>';
    s += '<path d="M0,134 Q14,130 28,136 Q34,142 26,148 Q14,154 0,158Z" fill="#fff" opacity=".1"/>';
    var al = [[26, 118, 22, "#b88d3e"], [10, 106, 24, "#c79b46"], [42, 114, 16, "#a8643a"], [33, 104, 18, "#c9a04e"]];
    al.forEach(function (a) {
      s += '<path d="M' + a[0] + "," + (a[1] + 16) + " L" + a[0] + "," + (a[1] - 4) + '" style="stroke:var(--r5)" stroke-width="1.4" stroke-linecap="round" opacity=".8"/>';
      s += '<g filter="url(#' + id + 'q)">';
      for (i = 0; i < 9; i++) s += '<circle cx="' + n(a[0] + (r() - 0.5) * a[2]) + '" cy="' + n(a[1] - 6 + (r() - 0.5) * a[2] * 0.6) + '" r="' + n(a[2] * (0.12 + r() * 0.12)) + '" style="fill:' + mixv(a[3], "var(--hz)", 76 + r() * 18) + '"/>';
      s += "</g>";
    });
    s += '<g filter="url(#' + id + 'r)" style="stroke:var(--r5)" fill="none" stroke-width=".9" stroke-linecap="round" opacity=".75"><path d="M62,118 L62,98 M62,106 L56,98 M62,102 L68,94 M62,98 L58,92"/></g>';
    for (i = 0; i < 8; i++) s += '<ellipse cx="' + n(46 + i * 7 + (i % 2) * 4) + '" cy="' + n(128 + (i * 5) % 17) + '" rx="1.8" ry=".8" fill="#c99645" opacity=".7" transform="rotate(' + (i * 25) + " " + n(46 + i * 7) + " " + n(128 + (i * 5) % 17) + ')"/>';
    s += "</g></g>";
    s += tooth(id);
    return svg(s, "seasons");
  }

  // ---- Catches: a cutthroat on wet dock boards, the sky lying in the wet -----------
  function catches(id) {
    var s = "<defs>" + common(id) +
      lin(id + "b", [[0, "#2f3a2c"], [0.3, "#5b6a45"], [0.52, "#a09a62"], [0.7, "#cfc3a0"], [1, "#efe8d4"]], 0, 38, 0, 80) +
      lin(id + "t", [[0, "#3a4430"], [1, "#8a8d62"]], 0, 36, 0, 82) +
      lin(id + "o", [[0, "#8a8d62", 0.9], [1, "#b57b4c", 0.7]], 0, 0, 0, 20) +
      '<linearGradient id="' + id + 'h" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#24301f" stop-opacity=".0"/><stop offset=".8" stop-color="#1c2618" stop-opacity=".25"/><stop offset="1" stop-color="#1c2618" stop-opacity=".5"/></linearGradient>' +
      '<linearGradient id="' + id + 'sh" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="160" y2="110"><stop offset="0" style="stop-color:var(--hz)" stop-opacity=".0"/><stop offset=".45" style="stop-color:var(--hz)" stop-opacity=".5"/><stop offset="1" style="stop-color:var(--hz)" stop-opacity=".05"/></linearGradient>' +
      '<linearGradient id="' + id + 'rf" gradientUnits="userSpaceOnUse" x1="0" y1="78" x2="0" y2="112"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<mask id="' + id + 'rm"><rect width="160" height="160" fill="url(#' + id + 'rf)"/></mask>' +
      '<radialGradient id="' + id + 'vg" cx=".5" cy=".4" r=".78"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#0b0805" stop-opacity=".5"/></radialGradient>' +
      '<clipPath id="' + id + 'cc"><path d="M148,60 C146,52 138,47 122,44 C104,41 84,40 64,44 C46,48 34,52 22,56 L14,62 L22,66 C34,70 48,74 66,76 C86,78 106,77 124,73 C138,70 146,66 148,60Z"/></clipPath>' +
      "</defs>";
    var i, j, r = rnd(77), pl = ["#7a6d5d", "#6c6050", "#807361"], y0 = [-6, 50, 106];
    // wet boards, dark where the water stands, a bright seam of sky between
    for (i = 0; i < 3; i++) {
      s += '<rect x="-4" y="' + y0[i] + '" width="170" height="57" style="fill:' + mixv(pl[i], "var(--hz)", 78) + '"/>';
      for (j = 0; j < 7; j++) s += '<path d="M-4,' + n(y0[i] + 6 + j * 8) + " Q50," + n(y0[i] + 4 + j * 8 + r() * 3) + " 100," + n(y0[i] + 7 + j * 8) + " T164," + n(y0[i] + 6 + j * 8) + '" fill="none" stroke="#2a2118" stroke-opacity=".2" stroke-width=".6"/>';
      s += '<rect x="-4" y="' + (y0[i] + 51) + '" width="170" height="3.4" fill="#17110c" opacity=".7"/><rect x="-4" y="' + (y0[i] + 54) + '" width="170" height="1" style="fill:var(--hz)" opacity=".5"/>';
    }
    s += '<rect width="160" height="160" fill="#000" opacity=".1"/><rect width="160" height="160" fill="url(#' + id + 'sh)"/>';
    // the nails
    [[10, 22], [150, 22], [10, 78], [150, 78]].forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.4" fill="#1d1710" opacity=".7"/><circle cx="' + (p[0] - 0.4) + '" cy="' + (p[1] - 0.5) + '" r=".6" style="fill:var(--hz)" opacity=".5"/>'; });
    // pools and a trickle off the fish
    s += '<ellipse cx="44" cy="92" rx="26" ry="3.6" style="fill:var(--hz)" opacity=".42" filter="url(#' + id + 'b1)"/><ellipse cx="126" cy="26" rx="22" ry="3" style="fill:var(--hz)" opacity=".34" filter="url(#' + id + 'b1)"/>';
    // the fish: drawn straight, head right, then laid down bent
    var f = '';
    // tail and the fins behind
    f += '<g transform="rotate(-15 30 59)"><path d="M32,56 L8,36 Q14,44 12,50 Q18,58 12,66 Q14,74 8,84 L32,64Z" fill="url(#' + id + 't)" opacity=".95"/>';
    for (i = 0; i < 9; i++) f += '<path d="M32,60 L' + n(10 + i * 0.4) + "," + n(38 + i * 5.3) + '" stroke="#1d2518" stroke-opacity=".28" stroke-width=".4"/>';
    for (i = 0; i < 16; i++) f += '<circle cx="' + n(13 + r() * 16) + '" cy="' + n(40 + r() * 40) + '" r="' + n(0.5 + r() * 0.5) + '" fill="#161c12" opacity=".5"/>';
    f += "</g>";
    f += '<path d="M60,44 Q70,28 88,31 Q96,32 98,43Z" fill="url(#' + id + 't)" opacity=".9"/><path d="M76,41 L86,32 L94,34" fill="none" stroke="#161c12" stroke-opacity=".3" stroke-width=".4"/>';
    f += '<path d="M112,74 Q104,88 94,90 Q92,80 98,76Z" fill="#c07a46" opacity=".8"/><path d="M86,76 Q76,90 66,92 Q70,80 74,75Z" fill="#c9895a" opacity=".7"/>';
    f += '<path d="M40,72 Q32,80 24,80 Q28,74 32,70Z" fill="#c9895a" opacity=".6"/><path d="M34,46 Q30,44 28,47 Q32,48 34,50Z" fill="#3a4430" opacity=".9"/>';
    // the body
    f += '<path d="M148,60 C146,52 138,47 122,44 C104,41 84,40 64,44 C46,48 34,52 22,56 L14,62 L22,66 C34,70 48,74 66,76 C86,78 106,77 124,73 C138,70 146,66 148,60Z" fill="url(#' + id + 'b)"/>';
    f += '<g clip-path="url(#' + id + 'cc)">';
    // the lit copper flush on the flank
    f += '<path d="M40,60 C70,54 108,55 140,61 L140,66 C108,67 70,66 40,66Z" fill="#c8814e" opacity=".5" filter="url(#' + id + 'b1)"/>';
    f += '<rect x="14" y="36" width="140" height="13" fill="#0c1209" opacity=".3" filter="url(#' + id + 'b1)"/><rect x="14" y="72" width="140" height="8" fill="#6a4a2a" opacity=".22" filter="url(#' + id + 'b1)"/>';
    // scales, row on row
    for (i = 0; i < 8; i++) for (j = 0; j < 24; j++) f += '<path d="M' + n(26 + j * 5.2 + (i % 2) * 2.6) + "," + n(44 + i * 4) + " q1.6,1.4 0,3" + '" fill="none" stroke="#000" stroke-opacity=".12" stroke-width=".4"/>';
    // spots, small and black, thick on the back and toward the tail
    for (i = 0; i < 90; i++) { var px = 24 + r() * 100, py = 44 + r() * 28; f += '<circle cx="' + n(px) + '" cy="' + n(py) + '" r="' + n(0.45 + r() * 0.55) + '" fill="#141a10" opacity="' + n(Math.max(0.12, 0.8 - (py - 44) * 0.022 - (px > 100 ? (px - 100) * 0.015 : 0))) + '"/>'; }
    // the lateral line, a row of lighter pores
    f += '<path d="M44,58 Q86,54 126,58" fill="none" stroke="#efe6c8" stroke-opacity=".28" stroke-width=".5" stroke-dasharray=".8 1.4"/>';
    f += '<rect x="14" y="38" width="140" height="40" fill="url(#' + id + 'h)"/>';
    f += "</g>";
    // head: the gill cover, the jaw and the slash under it, the eye
    f += '<path d="M122,45 C128,52 128,64 120,74" fill="none" stroke="#1d2518" stroke-opacity=".5" stroke-width="1"/><path d="M124,48 C129,54 129,64 123,72" fill="none" stroke="#f1e6c4" stroke-opacity=".3" stroke-width=".7"/>';
    f += '<path d="M123,73 Q131,76 138,71" fill="none" stroke="#a8412a" stroke-opacity=".75" stroke-width="1" stroke-linecap="round"/><path d="M124,74.4 Q131,77 137,72.4" fill="none" stroke="#d65f3a" stroke-opacity=".3" stroke-width=".7" stroke-linecap="round"/>';
    f += '<path d="M148,60 Q142,63.4 132,63" fill="none" stroke="#1a2216" stroke-opacity=".6" stroke-width=".8"/>';
    f += '<circle cx="138" cy="54" r="3.7" fill="#d9cf9a"/><circle cx="138" cy="54" r="2.7" fill="#0f140c"/><circle cx="137" cy="53" r=".9" fill="#fff" opacity=".85"/>';
    // the wet on it: a long shine down the back, a gleam over the eye and the cheek
    f += '<path d="M30,50 C60,42 100,42 124,48" fill="none" stroke="#fff6df" stroke-opacity=".5" stroke-width="1.8" stroke-linecap="round" filter="url(#' + id + 'b1)"/>';
    f += '<ellipse cx="130" cy="58" rx="5" ry="2.4" fill="#fff" opacity=".24" filter="url(#' + id + 'b1)"/>';
    // its shadow and the wet beneath, then the fish, laid at a slight bow
    s += '<ellipse cx="82" cy="86" rx="68" ry="8" fill="#0a0705" opacity=".5" filter="url(#' + id + 'b2)"/>';
    s += '<g mask="url(#' + id + 'rm)" opacity=".75"><g transform="translate(0 156) scale(1 -1) rotate(3 80 60)" filter="url(#' + id + 'b1)">' + f + "</g></g>";
    s += '<g transform="rotate(3 80 60)">' + f + "</g>";
    // drops of water on the boards
    [[28, 96, 2], [64, 94, 1.5], [118, 90, 2.2], [140, 84, 1.4], [100, 24, 1.8], [20, 36, 1.4]].forEach(function (d) {
      s += '<ellipse cx="' + d[0] + '" cy="' + d[1] + '" rx="' + d[2] + '" ry="' + n(d[2] * 0.7) + '" style="fill:var(--hz)" opacity=".6"/><ellipse cx="' + n(d[0] - d[2] * 0.3) + '" cy="' + n(d[1] - d[2] * 0.3) + '" rx="' + n(d[2] * 0.35) + '" ry="' + n(d[2] * 0.25) + '" fill="#fff" opacity=".8"/>';
    });
    s += '<rect width="160" height="160" fill="url(#' + id + 'vg)"/>' + tooth(id);
    return svg(s, "catches");
  }

  // ---- Crew: three men in a wooden rowboat, soft in the mist, firs behind ----------
  // a man seated, seen from the side-on: shoulders and back in one mass, a hat or a hood
  // (x is his middle, y the gunwale line his hips are behind). Silhouette, a rim of the low light.
  function figure(id, x, y, kind, ink) {
    var s = '<g>';
    var back, head;
    if (kind === "row") {
      // leaning into the oars: shoulders forward, arms out
      back = "M" + (x - 8) + "," + y + " C" + (x - 9) + "," + (y - 9) + " " + (x - 6) + "," + (y - 16) + " " + (x - 1) + "," + (y - 18) + " C" + (x + 4) + "," + (y - 19) + " " + (x + 8) + "," + (y - 15) + " " + (x + 9) + "," + (y - 8) + " L" + (x + 10) + "," + y + "Z";
      head = "M" + (x - 3.4) + "," + (y - 19) + " C" + (x - 3.8) + "," + (y - 23) + " " + (x - 1) + "," + (y - 26.4) + " " + (x + 1.6) + "," + (y - 26.2) + " C" + (x + 4) + "," + (y - 26) + " " + (x + 5) + "," + (y - 23) + " " + (x + 4.2) + "," + (y - 19.8) + "Z" +
        "M" + (x - 5.6) + "," + (y - 23.6) + " C" + (x - 3) + "," + (y - 27.4) + " " + (x + 3) + "," + (y - 28.4) + " " + (x + 6.2) + "," + (y - 24) + " L" + (x + 8.6) + "," + (y - 23.4) + " L" + (x + 6) + "," + (y - 22.4) + " C" + (x + 2) + "," + (y - 24.4) + " " + (x - 2.4) + "," + (y - 23.8) + " " + (x - 5.6) + "," + (y - 22.8) + "Z";
    } else if (kind === "rod") {
      // upright, a hood up, one arm lifting the rod
      back = "M" + (x - 8) + "," + y + " C" + (x - 8.4) + "," + (y - 10) + " " + (x - 5.4) + "," + (y - 18.4) + " " + x + "," + (y - 19.6) + " C" + (x + 5) + "," + (y - 20) + " " + (x + 8) + "," + (y - 14) + " " + (x + 8.6) + "," + (y - 6) + " L" + (x + 9) + "," + y + "Z";
      head = "M" + (x - 5.6) + "," + (y - 20) + " C" + (x - 6.2) + "," + (y - 26) + " " + (x - 2.6) + "," + (y - 30) + " " + (x + 1.2) + "," + (y - 29.6) + " C" + (x + 4.6) + "," + (y - 29.2) + " " + (x + 6) + "," + (y - 25.6) + " " + (x + 5.4) + "," + (y - 21.6) + " C" + (x + 3) + "," + (y - 19.4) + " " + (x - 2) + "," + (y - 19) + " " + (x - 5.6) + "," + (y - 20) + "Z";
    } else {
      // stern, hat with a brim, a coat collar
      back = "M" + (x - 9) + "," + y + " C" + (x - 9.6) + "," + (y - 8) + " " + (x - 6.6) + "," + (y - 15.4) + " " + (x - 1.4) + "," + (y - 17.4) + " C" + (x + 4) + "," + (y - 18) + " " + (x + 8.4) + "," + (y - 13) + " " + (x + 9.2) + "," + (y - 6) + " L" + (x + 9.6) + "," + y + "Z";
      head = "M" + (x - 3.8) + "," + (y - 18) + " C" + (x - 4.4) + "," + (y - 22) + " " + (x - 2) + "," + (y - 25) + " " + (x + 1) + "," + (y - 25) + " C" + (x + 3.8) + "," + (y - 25) + " " + (x + 5) + "," + (y - 22) + " " + (x + 4.4) + "," + (y - 18.8) + "Z" +
        "M" + (x - 7.4) + "," + (y - 23) + " L" + (x - 3.4) + "," + (y - 24.2) + " C" + (x - 2) + "," + (y - 28) + " " + (x + 3) + "," + (y - 28.4) + " " + (x + 4.4) + "," + (y - 24.4) + " L" + (x + 9) + "," + (y - 23.2) + " C" + (x + 3) + "," + (y - 21.8) + " " + (x - 2) + "," + (y - 21.6) + " " + (x - 7.4) + "," + (y - 23) + "Z";
    }
    s += '<path d="' + back + '" style="fill:' + ink + '"/><path d="' + head + '" style="fill:' + ink + '"/>';
    // a thread of the low light along the shoulder nearest the sun
    s += '<path d="' + back.split(" L")[0].replace(/^M[^C]*/, "M" + (x + 1) + "," + (y - 19.2) + " ") + '" fill="none" stroke="#ffe3b0" stroke-opacity=".34" stroke-width=".6" stroke-linecap="round"/>';
    return s + "</g>";
  }
  function crew(id) {
    var s = "<defs>" + common(id) +
      lin(id + "k", [[0, "var(--sky1)"], [0.7, mixv("var(--sky1)", "var(--hz)", 38)], [1, "var(--hz)"]], 0, 0, 0, 52) +
      lin(id + "w", [[0, mixv("var(--hz)", "var(--water1)", 62)], [0.28, mixv("var(--hz)", "var(--water1)", 30)], [0.6, "var(--water1)"], [1, "var(--water2)"]], 0, 66, 0, 190) +
      lin(id + "h", [[0, "#9a7a50"], [0.4, "#6f5232"], [1, "#3f2c1b"]], 0, 78, 0, 100) +
      '<radialGradient id="' + id + 'r" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(80 46) scale(90 36)"><stop offset="0" stop-color="#ffe2a8" stop-opacity=".7"/><stop offset=".5" stop-color="#f3b872" stop-opacity=".22"/><stop offset="1" stop-color="#f3b872" stop-opacity="0"/></radialGradient>' +
      lin(id + "m", [[0, "var(--hz)", 0], [0.5, "var(--hz)", 0.8], [1, "var(--hz)", 0]], 0, 44, 0, 80) +
      "</defs>";
    var i, r = rnd(31), ink = mixv("var(--r5)", "var(--hz)", 76);
    s += '<rect y="-30" width="160" height="104" fill="url(#' + id + 'k)"/><rect y="-30" width="160" height="108" fill="url(#' + id + 'r)"/>';
    s += '<g transform="translate(0 -31)">';
    s += '<g filter="url(#' + id + 'q)"><path d="M-6,76 L10,62 L26,66 L46,50 L62,58 L84,44 L100,54 L120,48 L140,60 L166,56 L166,80 L-6,80Z" style="fill:' + mixv("var(--r0)", "var(--hz)", 70) + '" opacity=".7"/></g>';
    s += mist(id, 56, 18, 0.7);
    s += '<g filter="url(#' + id + 'q)">' + stand2(-8, 168, 78, 8, 15, 6, mixv("var(--r1)", "var(--hz)", 62), 13, 0.92) + "</g>";
    s += mist(id, 64, 12, 0.6);
    s += '<g filter="url(#' + id + 'r)">' + stand2(-8, 100, 82, 18, 32, 10, mixv("var(--r3)", "var(--hz)", 72), 9, 1) + stand2(96, 168, 82, 14, 26, 9, mixv("var(--r2)", "var(--hz)", 74), 5, 1) + "</g>";
    s += '<rect x="0" y="48" width="160" height="40" fill="url(#' + id + 'm)" opacity=".5"/>';
    s += '<rect x="0" y="82" width="160" height="120" fill="url(#' + id + 'w)"/>';
    // the shore's reflection, long and soft, and the stillness of the water
    s += '<g opacity=".4" filter="url(#' + id + 'b2)" transform="translate(0 168) scale(1 -1.2)">' + stand2(-8, 100, 82, 16, 30, 10, mixv("var(--r3)", "var(--hz)", 72), 9, 1) + stand2(96, 168, 82, 12, 24, 9, mixv("var(--r2)", "var(--hz)", 74), 5, 1) + "</g>";
    s += '<ellipse cx="90" cy="96" rx="80" ry="8" style="fill:var(--hz)" opacity=".38" filter="url(#' + id + 'b2)"/>';
    // the near firs on the right bank, dark, one at the edge half in the frame
    s += '<g filter="url(#' + id + 'r)">' + stand2(132, 172, 112, 36, 62, 19, "var(--r5)", 2) + "</g>";
    s += '<path d="M126,114 Q144,108 160,110 L160,124 L126,124Z" style="fill:var(--r5)" filter="url(#' + id + 'b1)"/>';
    s += '<g opacity=".3" filter="url(#' + id + 'b2)" transform="translate(0 246) scale(1 -1)">' + stand2(132, 172, 112, 30, 52, 19, "var(--r5)", 2) + "</g>";
    for (i = 0; i < 10; i++) s += '<path d="M' + n(4 + r() * 90) + "," + n(100 + i * 7.4) + " h" + n(10 + r() * 22) + '" style="stroke:var(--hz)" stroke-opacity=".32" stroke-width=".8" stroke-linecap="round"/>';
    // the boat, mid-water: its reflection first, soft, then the oars in the water
    s += '<g opacity=".34" filter="url(#' + id + 'b1)" transform="translate(0 188) scale(1 -1)"><path d="M30,100 L120,100 L130,92 L132,94 Q126,108 100,112 L52,112 Q34,110 30,100Z" fill="#2a1c10"/></g>';
    s += '<ellipse cx="80" cy="115" rx="52" ry="3.6" fill="#0d1412" opacity=".35" filter="url(#' + id + 'b1)"/>';
    // oars: out over the water, blades dipped, a ring of ripple at each
    s += '<path d="M60,94 L36,112" stroke="#6e5436" stroke-width="1.2" stroke-linecap="round"/><path d="M104,94 L128,114" stroke="#6e5436" stroke-width="1.2" stroke-linecap="round"/>';
    s += '<ellipse cx="34" cy="113.4" rx="6" ry="1.5" fill="none" style="stroke:var(--hz)" stroke-opacity=".6" stroke-width=".6"/><ellipse cx="130" cy="115.4" rx="6" ry="1.5" fill="none" style="stroke:var(--hz)" stroke-opacity=".6" stroke-width=".6"/>';
    // the men: bow, oars, stern, in the mist the same grey-green
    s += figure(id, 45, 100, "rod", ink) + figure(id, 80, 101, "row", mixv(ink, "#000", 94)) + figure(id, 112, 100, "hat", ink);
    // the rod: a long arc from the bow man's hand, the line fine as a hair
    s += '<path d="M48,86 Q70,66 98,64" fill="none" stroke="#2c2519" stroke-opacity=".7" stroke-width=".8" stroke-linecap="round"/><path d="M98,64 Q100,80 99,108" fill="none" stroke="#f6e8c8" stroke-opacity=".5" stroke-width=".3"/>';
    // the hull over their hips: clinker planks, the low light on the gunwale
    s += '<path d="M24,100 L122,100 L134,88 L136,90 Q130,110 102,116 L54,116 Q30,114 24,100Z" fill="url(#' + id + 'h)"/>';
    for (i = 0; i < 3; i++) s += '<path d="M' + n(27 + i * 2.8) + "," + n(105 + i * 4) + " Q80," + n(107.4 + i * 4) + " " + n(128 - i * 5) + "," + n(98 + i * 4) + '" fill="none" stroke="#1d130a" stroke-opacity=".5" stroke-width=".6"/>';
    s += '<path d="M24,100 L122,100 L134,88" fill="none" stroke="#d3ae74" stroke-opacity=".8" stroke-width="1.5" stroke-linecap="round"/><path d="M26,101.6 L122,101.6" stroke="#2a1d10" stroke-opacity=".4" stroke-width=".8"/>';
    s += '<path d="M40,112 Q80,117 114,110" fill="none" stroke="#ffe3b0" stroke-opacity=".22" stroke-width=".8"/>';
    s += '<path d="M20,116 Q80,122 140,114" fill="none" style="stroke:var(--hz)" stroke-opacity=".55" stroke-width=".9" stroke-linecap="round"/>';
    s += mist(id, 100, 16, 0.18);
    s += "</g>";
    s += tooth(id);
    return svg(s, "crew");
  }

  RIG.homeart = { gear: gear, seasons: seasons, catches: catches, crew: crew };
})(typeof window !== "undefined" ? window : globalThis);
