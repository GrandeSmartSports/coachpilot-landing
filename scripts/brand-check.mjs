// Carries the app's name from rigs/brand.js into every place that cannot read
// it at run time. A rename is one edit in brand.js plus this command.
// Rewrites:
//   rigs/manifest.webmanifest   name, short_name
//   rigs/index.html             <title> (name), apple-mobile-web-app-title (short)
//   rigs/sw.js                  offline page title, two default notification titles
//   supabase/functions/castai-crew/crew-core.mjs   test alert title, test text,
//                                                    the lead of every crew text
// Usage: node scripts/brand-check.mjs [rootDir]   (BRAND_ROOT works too; the
// default is this repo). Prints what changed. Never deploys anything.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(process.argv[2] || process.env.BRAND_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const ctx = { window: {} }; ctx.self = ctx.window;
vm.createContext(ctx);
vm.runInContext(readFileSync(resolve(ROOT, "rigs/brand.js"), "utf8"), ctx);
const b = ctx.window.RIG.brand;
const js = (x) => JSON.stringify(x);
const html = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const changed = [];
function rewrite(file, fn) {
  const p = resolve(ROOT, file);
  const before = readFileSync(p, "utf8");
  const after = fn(before);
  if (after !== before) { writeFileSync(p, after); changed.push(file); }
}
rewrite("rigs/manifest.webmanifest", (s) =>
  s.replace(/("name"\s*:\s*)"[^"]*"/, (m, a) => a + js(b.name))
   .replace(/("short_name"\s*:\s*)"[^"]*"/, (m, a) => a + js(b.short)));
// The title and the label under the Home Screen icon.
rewrite("rigs/index.html", (s) =>
  s.replace(/(<title>)[^<]*(<\/title>)/, (m, a, c) => a + html(b.name) + c)
   .replace(/(apple-mobile-web-app-title"\s+content=")[^"]*"/, (m, a) => a + html(b.short) + '"'));
// sw.js cannot read brand.js, so its visible names are written here.
rewrite("rigs/sw.js", (s) =>
  s.replace(/(<title>)[^<]*(<\/title>)/, (m, a, c) => a + html(b.name) + c)
   .replace(/(let d = \{ title: )"[^"]*"/, (m, a) => a + js(b.name))
   .replace(/(d\.title \|\| )"[^"]*"/, (m, a) => a + js(b.name)));
// The server builds the name into alerts and texts.
rewrite("supabase/functions/castai-crew/crew-core.mjs", (s) =>
  s.replace(/(kind === "test"\) return \{ title: )"[^"]*"/, (m, a) => a + js(b.name + " test"))
   .replace(/(kind === "test"\) return )"[^"]*( It works\.)"/, (m, a, c) => a + js(b.name + " test." + c))
   .replace(/(const lead = )"[^"]*"/, (m, a) => a + js(b.name + ": ")));
console.log(changed.length ? "updated " + changed.join(", ") + " to " + b.name + " / " + b.short : "already match " + b.name + " / " + b.short);
if (changed.some((f) => f.indexOf("castai-crew") > -1)) console.log("NOTE: the castai-crew function changed and needs a deploy (not done here).");
