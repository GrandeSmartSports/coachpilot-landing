// The Washington spots (rigs/spots-wa.js): the data behind #/wa.
// Run: node tests/rigs-spots-wa.test.mjs
//
// What this guards: every listed spot has what its page needs (an id of its
// own, a name, a kind of water the page can paint, a region, a place in
// Washington, a line on what it is); no text has an em dash or an en dash;
// no spot takes the id of a hand-built spot; the file is plain ES5; the page
// loads it, routes #/wa, and says "Check current rules before you go"; and
// the offline shell keeps it. The pages themselves are opened one by one in
// tests/rigs-spots-app.smoke.mjs.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(resolve(ROOT, f), "utf8");
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log("FAIL", m, extra === undefined ? "" : JSON.stringify(extra).slice(0, 400)); } };

const src = read("rigs/spots-wa.js"), html = read("rigs/index.html"), sw = read("rigs/sw.js");
const box = { window: {} }; box.globalThis = box.window;
vm.runInNewContext(src + "\n;" + read("rigs/content.js"), box);
const WA = box.window.RIG.waSpots, hand = box.window.RIG.content.spots.map((s) => s.id);
const TYPES = ["lake", "pond", "reservoir", "river", "creek", "saltwater", "pier", "boat_ramp"];

ok(WA && Array.isArray(WA.spots) && WA.spots.length > 0, "the file lists spots");
ok(WA.total === 321, "the source has 321 spots", WA.total);
const seen = {};
for (const s of WA.spots) {
  const all = JSON.stringify(s);
  ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id) && !seen[s.id], s.id + ": an id of its own", s.id);
  seen[s.id] = 1;
  ok(hand.indexOf(s.id) < 0, s.id + ": not a hand-built spot's id");
  ok(typeof s.n === "string" && s.n.trim().length > 2, s.id + ": has a name");
  ok(TYPES.includes(s.t), s.id + ": a kind of water the page can paint", s.t);
  ok(typeof s.r === "string" && /County/.test(s.r), s.id + ": has a region", s.r);
  ok(s.la > 45.4 && s.la < 49.1 && s.lo > -124.9 && s.lo < -116.8, s.id + ": is in Washington", [s.la, s.lo]);
  ok(typeof s.mi === "number" && s.mi >= 0, s.id + ": has its distance");
  ok(typeof s.what === "string" && s.what.length > 20, s.id + ": says what it is");
  ok(!/[—–]/.test(all), s.id + ": no em dash or en dash");
  ok(!/daily limit|\blimit of\b|\bper day\b|must be released|catch.and.release only|selective gear|barbless|motors only|no boats/i.test(all), s.id + ": no rule said as fact", all.match(/daily limit|limit of|per day|must be released|selective gear|barbless|motors only|no boats/i));
  ok(!/wacky|texas|carolina|drop.?shot|slip bobber|bobber|snell|trolled/i.test(all), s.id + ": no rig the app may not teach");
  for (const k of ["fish", "bait"]) ok(s[k] === undefined || (Array.isArray(s[k]) && s[k].every((x) => typeof x === "string" && x)), s.id + ": " + k + " is a list of words");
}
for (let i = 1; i < WA.spots.length; i++) ok(WA.spots[i].mi >= WA.spots[i - 1].mi, WA.spots[i].id + ": nearest first");
ok(!/=>|\blet\s|\bconst\s|\?\.|`/.test(src), "spots-wa.js is plain ES5");
ok(html.includes('<script src="/rigs/spots-wa.js"></script>'), "the page loads spots-wa.js");
ok(html.indexOf("/rigs/spots-wa.js") > html.indexOf("/rigs/spots-scene.js"), "after spots-scene.js (it paints with plainLake)");
ok(/parts\[0\] === "wa"/.test(html), "the page routes #/wa");
ok(html.includes("Check current rules before you go."), "the spot page says to check current rules");
ok(!/wdfw\.wa\.gov/.test(src), "the data never points at wdfw.wa.gov");
ok(sw.includes('"/rigs/spots-wa.js"'), "the offline shell keeps spots-wa.js");

console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
