// The app's name, in one place. Change it here, then run
// `node scripts/brand-check.mjs`. That one command rewrites: the manifest's
// name and short_name, index.html's <title> and Home Screen label, sw.js's
// offline title and notification titles, and the castai-crew function's alert
// and text names (that function then needs a deploy; the command says so).
// Loads before every other script; page text reads it through appName().
(function (root) {
  "use strict";
  var RIG = (root.RIG = root.RIG || {});
  RIG.brand = { name: "Rig Card", short: "Rig Card" };
})(typeof window !== "undefined" ? window : globalThis);
