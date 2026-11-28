// Rewrites the manifest's name and short_name from rigs/brand.js, so a rename
// is one edit in brand.js plus this command. Prints what it changed.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ctx = { window: {} }; ctx.self = ctx.window;
vm.createContext(ctx);
vm.runInContext(readFileSync(resolve(ROOT, "rigs/brand.js"), "utf8"), ctx);
const b = ctx.window.RIG.brand;
const changed = [];
function rewrite(file, fn) {
  const p = resolve(ROOT, file);
  const before = readFileSync(p, "utf8");
  const after = fn(before);
  if (after !== before) { writeFileSync(p, after); changed.push(file); }
}
rewrite("rigs/manifest.webmanifest", (s) =>
  s.replace(/("name"\s*:\s*)"[^"]*"/, "$1" + JSON.stringify(b.name))
   .replace(/("short_name"\s*:\s*)"[^"]*"/, "$1" + JSON.stringify(b.short)));
// sw.js cannot read brand.js, so its visible names are written here:
// the offline page title and the two default notification titles.
rewrite("rigs/sw.js", (s) =>
  s.replace(/(<title>)[^<]*(<\/title>)/, (m, a, c) => a + b.name + c)
   .replace(/(let d = \{ title: )"[^"]*"/, (m, a) => a + JSON.stringify(b.name))
   .replace(/(d\.title \|\| )"[^"]*"/, (m, a) => a + JSON.stringify(b.name)));
console.log(changed.length ? "updated " + changed.join(", ") + " to " + b.name + " / " + b.short : "already match " + b.name + " / " + b.short);
