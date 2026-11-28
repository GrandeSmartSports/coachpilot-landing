// The app's name, in one place. Change it here, then run
// `node scripts/brand-check.mjs` to carry it into the manifest.
// Loads before every other script; page text reads RIG.brand.name.
(function (root) {
  "use strict";
  var RIG = (root.RIG = root.RIG || {});
  RIG.brand = { name: "Rig Card", short: "Rig Card" };
})(typeof window !== "undefined" ? window : globalThis);
