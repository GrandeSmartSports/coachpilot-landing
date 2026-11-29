// Crew naming is optional: nothing remembers "Later" any more, because the
// member line is driven only by crewUi.pickOpen. No dead code, no comment
// that describes the old behaviour.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log("ok   " + m); } else { fail++; console.log("FAIL " + m + (d ? "\n     " + d : "")); } };
const src = readFileSync(resolve(ROOT, "rigs/index.html"), "utf8");
ok(!/saidLater/.test(src), "saidLater is gone (no callers)");
ok(!/LATER_KEY|rig\.crewname\.later/.test(src), "nothing writes or reads the Later key");
ok(!/function nameLater/.test(src), "nameLater is gone");
ok(!/who said Later is not met by the whole picker/.test(src), "no comment claims Later hides the picker");
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
