// The app's name lives in rigs/brand.js. Everything a person reads must match
// it, and `node scripts/brand-check.mjs` must carry a rename everywhere.
// This test never writes the real tree: brand-check runs on a temp copy.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { spawnSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log("ok   " + m); } else { fail++; console.log("FAIL " + m + (d ? "\n     " + d : "")); } };
const read = (p, root) => readFileSync(resolve(root || ROOT, p), "utf8");

// Comments out, strings kept. Real comments only: /* */ and // outside string,
// template and attribute quotes, and HTML <!-- -->. A quote that does not close
// on its line (an apostrophe in prose) is just a character.
function strip(src) {
  let out = "", i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "<" && src.startsWith("<!--", i)) { const e = src.indexOf("-->", i + 4); i = e < 0 ? n : e + 3; continue; }
    if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === "/" && d === "/" && src[i - 1] !== ":") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "`") { const e = src.indexOf("`", i + 1); if (e > -1) { out += src.slice(i, e + 1); i = e + 1; continue; } }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      if (src[j] === c) { out += src.slice(i, j + 1); i = j + 1; continue; }
    }
    out += c; i++;
  }
  return out;
}
// Self-test, on temp strings: image/* in an attribute is not a comment.
{
  const planted = '<input accept="image/*"> <p>Rig Card</p> <!-- x --> /* y */ var a = "z";\n';
  ok(strip(planted).indexOf("Rig Card") > -1, "strip: a name after accept=\"image/*\" and a later */ is still seen");
  ok(strip('<input accept="image/*">\n<p>Rig Card</p>\n<i>*/</i>').indexOf("Rig Card") > -1, "strip: accept=\"image/*\" does not open a comment over later lines");
  ok(strip("a /* Rig Card */ b // Rig Card\nc <!-- Rig Card --> d").indexOf("Rig Card") === -1, "strip: real comments are removed");
  ok(strip("var u = \"http://x.y\"; // Rig Card").indexOf("Rig Card") === -1, "strip: // inside a string is kept, the real comment after it goes");
}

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

  // The Log a fish form must be inside what the guard reads.
  ok(strip(html).indexOf('accept="image/*"') > -1, "the guard reads the Log a fish form (accept=\"image/*\" kept)");

  // No literal name in visible text anywhere a person can read it.
  const names = new Set([brand.name, brand.short]);
  for (const f of ["rigs/index.html", "rigs/content.js", "rigs/guides.js", "rigs/crew.js"]) {
    let src = strip(read(f));
    if (f === "rigs/index.html") src = src.replace(/<title>[^<]*<\/title>/, "").replace(/apple-mobile-web-app-title"\s+content="[^"]*"/, "");
    for (const n of names) {
      const hits = src.split("\n").filter((l) => l.indexOf(n) > -1).map((l) => l.trim().slice(0, 120));
      ok(hits.length === 0, f + ": no literal \"" + n + "\" in visible text", hits.join(" | "));
    }
  }

  // A guarded read, once: a stale cache can serve a new page before brand.js.
  for (const f of ["rigs/index.html", "rigs/crew.js"]) {
    const lines = strip(read(f)).split("\n").filter((l) => l.indexOf("RIG.brand.name") > -1);
    ok(lines.length === 1 && /function appName\(\)/.test(lines[0]) && /RIG\.brand\s*&&/.test(lines[0]), f + ": RIG.brand.name is read only inside the guarded appName() helper", lines.map((l) => l.trim().slice(0, 100)).join(" | "));
  }

  // sw.js and crew-core.mjs cannot read brand.js: brand-check writes their names.
  const sw = strip(read("rigs/sw.js"));
  ok((sw.match(/<title>([^<]*)<\/title>/) || [])[1] === brand.name, "sw.js offline page title matches brand");
  const swNotif = [...sw.matchAll(/let d = \{ title: "([^"]*)"|d\.title \|\| "([^"]*)"/g)].map((m) => m[1] || m[2]);
  ok(swNotif.length === 2 && swNotif.every((t) => t === brand.name), "sw.js notification default titles match brand", swNotif.join(" | "));
  const core = read("supabase/functions/castai-crew/crew-core.mjs");
  ok(core.indexOf('kind === "test") return { title: ' + JSON.stringify(brand.name + " test") + ",") > -1, "crew-core test alert title matches brand");
  ok(core.indexOf('kind === "test") return ' + JSON.stringify(brand.name + " test. It works.")) > -1, "crew-core test text matches brand");
  ok(core.indexOf("const lead = " + JSON.stringify(brand.name + ": ")) > -1, "crew-core text lead matches brand");

  // brand-check on a temp copy: the real tree is never written here.
  const FILES = ["rigs/brand.js", "rigs/manifest.webmanifest", "rigs/index.html", "rigs/sw.js", "supabase/functions/castai-crew/crew-core.mjs"];
  const tmp = mkdtempSync(resolve(tmpdir(), "brand-"));
  try {
    for (const f of FILES) { mkdirSync(dirname(resolve(tmp, f)), { recursive: true }); cpSync(resolve(ROOT, f), resolve(tmp, f)); }
    const run = () => spawnSync(process.execPath, [resolve(ROOT, "scripts/brand-check.mjs"), tmp], { encoding: "utf8" });
    const snap = () => FILES.map((f) => read(f, tmp));
    const s0 = snap(); const r0 = run();
    ok(r0.status === 0 && snap().every((x, i) => x === s0[i]), "brand-check: the real tree is already in step (no change)", r0.stdout + r0.stderr);
    // Rename drill with a sentinel.
    const SENT = "Zz Sentinel $& Card", SHORT = "Zz Short";
    writeFileSync(resolve(tmp, "rigs/brand.js"), read("rigs/brand.js", tmp).replace(/RIG\.brand = \{[^}]*\}/, () => "RIG.brand = " + JSON.stringify({ name: SENT, short: SHORT })));
    const r1 = run();
    const m = JSON.parse(read("rigs/manifest.webmanifest", tmp));
    const h = read("rigs/index.html", tmp), w = read("rigs/sw.js", tmp), c = read("supabase/functions/castai-crew/crew-core.mjs", tmp);
    ok(m.name === SENT && m.short_name === SHORT, "drill: manifest carries the new name");
    ok(h.indexOf("<title>Zz Sentinel $&amp; Card</title>") > -1 && h.indexOf('apple-mobile-web-app-title" content="Zz Short"') > -1, "drill: page title and Home Screen label carry it");
    ok(w.indexOf("<title>Zz Sentinel $&amp; Card</title>") > -1 && w.split(JSON.stringify(SENT)).length === 3, "drill: sw.js title and both notification titles carry it");
    ok(c.indexOf(JSON.stringify(SENT + " test")) > -1 && c.indexOf(JSON.stringify(SENT + " test. It works.")) > -1 && c.indexOf("const lead = " + JSON.stringify(SENT + ": ")) > -1, "drill: crew-core alert, text and lead carry it");
    ok(/needs a deploy/.test(r1.stdout), "drill: it says the castai-crew function needs a deploy", r1.stdout);
    const s1 = snap(); const r2 = run();
    ok(r2.status === 0 && snap().every((x, i) => x === s1[i]) && !/needs a deploy/.test(r2.stdout), "drill: a second run changes nothing", r2.stdout + r2.stderr);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
