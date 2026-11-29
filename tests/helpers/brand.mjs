// The app's name for tests, read from rigs/brand.js so a rename never breaks a
// test that checks visible words. BRAND.name / BRAND.short.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ctx = { window: {} }; ctx.self = ctx.window;
vm.createContext(ctx);
vm.runInContext(readFileSync(resolve(ROOT, "rigs/brand.js"), "utf8"), ctx);
export const BRAND = ctx.window.RIG.brand;
