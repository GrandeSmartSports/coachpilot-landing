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
const p = resolve(ROOT, "rigs/manifest.webmanifest");
let s = readFileSync(p, "utf8");
const out = s.replace(/("name"\s*:\s*)"[^"]*"/, "$1" + JSON.stringify(b.name))
  .replace(/("short_name"\s*:\s*)"[^"]*"/, "$1" + JSON.stringify(b.short));
if (out !== s) { writeFileSync(p, out); console.log("manifest updated to " + b.name + " / " + b.short); }
else console.log("manifest already matches " + b.name + " / " + b.short);
