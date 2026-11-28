// The app's name lives in rigs/brand.js. The manifest and the page title
// must match it, and no other visible text may spell the name out.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { spawnSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log("ok   " + m); } else { fail++; console.log("FAIL " + m + (d ? "\n     " + d : "")); } };
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");

let brand = null;
try {
  const ctx = { window: {} }; ctx.self = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(read("rigs/brand.js"), ctx);
  brand = ctx.window.RIG && ctx.window.RIG.brand;
} catch (e) { ok(false, "rigs/brand.js loads", String(e.message)); }
ok(brand && typeof brand.name === "string" && brand.name && typeof brand.short === "string" && brand.short, "RIG.brand has name and short");

if (brand) {
  const man = JSON.parse(read("rigs/manifest.webmanifest"));
  ok(man.name === brand.name, "manifest name matches brand", man.name);
  ok(man.short_name === brand.short, "manifest short_name matches brand", man.short_name);

  const html = read("rigs/index.html");
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1];
  ok(title === brand.name, "index.html title matches brand", title);
  const meta = (html.match(/apple-mobile-web-app-title"\s+content="([^"]*)"/) || [])[1];
  ok(meta === brand.short, "apple app title matches brand short", meta);
  ok(html.indexOf('src="/rigs/brand.js"') > -1 && html.indexOf('src="/rigs/brand.js"') < html.indexOf('src="/rigs/sky.js"'), "brand.js loads first");

  // Literal name anywhere else a person could read it. Strip comments first.
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/(^|[^:"'\\])\/\/[^\n]*/g, "$1");
  const names = new Set([brand.name, brand.short]);
  for (const f of ["rigs/index.html", "rigs/content.js", "rigs/guides.js", "rigs/crew.js"]) {
    let src = strip(read(f));
    if (f === "rigs/index.html") src = src.replace(/<title>[^<]*<\/title>/, "").replace(/apple-mobile-web-app-title"\s+content="[^"]*"/, "");
    for (const n of names) {
      const hits = src.split("\n").filter((l) => l.indexOf(n) > -1).map((l) => l.trim().slice(0, 120));
      ok(hits.length === 0, f + ": no literal \"" + n + "\" in visible text", hits.join(" | "));
    }
  }

  // sw.js cannot read brand.js (no importScripts), so brand-check.mjs writes its names.
  // Every visible name in a string must equal the brand; comments are fine.
  const sw = strip(read("rigs/sw.js"));
  const swTitle = (sw.match(/<title>([^<]*)<\/title>/) || [])[1];
  ok(swTitle === brand.name, "sw.js offline page title matches brand", swTitle);
  const swNotif = [...sw.matchAll(/title:\s*"([^"]*)"|d\.title \|\| "([^"]*)"/g)].map((m) => m[1] || m[2]);
  ok(swNotif.length === 2 && swNotif.every((t) => t === brand.name), "sw.js notification default titles match brand", swNotif.join(" | "));

  // brand-check is idempotent: a second run changes nothing.
  const files = ["rigs/manifest.webmanifest", "rigs/sw.js"];
  const run = () => spawnSync(process.execPath, [resolve(ROOT, "scripts/brand-check.mjs")], { encoding: "utf8" });
  run();
  const a = files.map(read);
  const r2 = run();
  const b = files.map(read);
  ok(r2.status === 0 && a.every((x, i) => x === b[i]), "brand-check.mjs is idempotent", r2.stdout + r2.stderr);
}
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
