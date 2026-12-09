// Lights out for the fall field tool (2026-12-09). Static checks, no network,
// no database. Run: node tests/fields-lightsout.test.mjs
// Not wired into npm test on purpose: the new coach shell replaces
// fields/index.html later this winter, and that crew retires this file then.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log("ok  " + name); };

const NOTE = "The field scheduler opens for spring in February.";
const EMAIL = "scheduler@blslittleleague.org";
const PAGES = ["fields/index.html", "fields/app/index.html", "fields/umpire.html", "fields/admin.html", "fields/map.html"];
const html = Object.fromEntries(PAGES.map((p) => [p, read(p)]));
const text = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<\/?a\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

t("the five old pages are one identical holding page", () => {
  for (const p of PAGES) assert.equal(html[p], html["fields/index.html"], p);
});

t("holding page shows exactly the approved wording", () => {
  const body = text(html["fields/index.html"].split("<body>")[1]);
  assert.equal(body, `BLS Little League ${NOTE} Questions: ${EMAIL}.`);
  assert.ok(html["fields/index.html"].includes(`href="mailto:${EMAIL}"`));
});

t("holding page is noindex, phone first, light and dark", () => {
  const h = html["fields/index.html"];
  assert.match(h, /<meta name="robots" content="noindex,nofollow">/);
  assert.match(h, /name="viewport" content="width=device-width,initial-scale=1/);
  assert.match(h, /@media \(prefers-color-scheme:dark\)/);
});

t("holding page text rules: no dashes, no BLS alone, no old names, no gateway", () => {
  const h = html["fields/index.html"];
  const words = text(h);
  assert.ok(!/[–—]/.test(h), "em or en dash");
  assert.ok(!/Field Command|CoachPilot/i.test(h), "old product names");
  assert.ok(!/\bBLS\b(?! Little League)/.test(words), "BLS alone");
  assert.ok(!h.includes("flm-gateway") && !/<script/i.test(h), "no script, no gateway call");
});

t("old gateway answers closed before any action runs", () => {
  const g = read("supabase/functions/flm-gateway/index.ts");
  assert.match(g, /const LIGHTS_OUT = true;/);
  assert.match(g, /if \(req\.method === "OPTIONS"\) return new Response\(null, \{ headers: CORS \}\);\n  if \(LIGHTS_OUT\) return json\(\{ ok: false, error: "closed" \}, 410\);\n  const url = new URL\(req\.url\);/);
});

t("vercel.json sends old addresses to go.blslittleleague.org/fields/ and leaves the new board alone", () => {
  const cfg = JSON.parse(read("vercel.json"));
  const DEST = "https://go.blslittleleague.org/fields/";
  const other = cfg.redirects.find((r) => r.missing?.some((m) => m.type === "host" && m.value === "go.blslittleleague.org") && r.destination === DEST);
  const league = cfg.redirects.find((r) => r.has?.some((m) => m.type === "host" && m.value === "go.blslittleleague.org") && r.destination === DEST);
  assert.ok(other && league, "both lights-out redirects present");
  // Same shape Vercel compiles: "/:path(<re>)" and "/fields/:old(<re>)".
  const reOther = new RegExp("^/(" + other.source.match(/^\/:path\((.*)\)$/)[1] + ")$");
  const reLeague = new RegExp("^/fields/(" + league.source.match(/^\/fields\/:old\((.*)\)$/)[1] + ")$");
  for (const p of ["/fields", "/fields/", "/fields/app/", "/fields/umpire.html", "/fields/admin.html", "/fields/map.html", "/fields/setup.html", "/fields/emails/gc-org-invite.html", "/fields/templates/README.txt", "/fields/ics/league.ics"]) {
    assert.ok(reOther.test(p), "coachpilot.org redirects " + p);
  }
  for (const p of ["/fields/coach-invite.html", "/fields/setup.html", "/fields/league-setup.html", "/fields/gc-rollout.html", "/fields/kress-fall-2026.html", "/fields/schedule-cleanup-sept2026.html", "/fields/emails/", "/fields/emails/second-half-rollout.html", "/fields/templates/bls-board.csv", "/fields/ics/league.ics"]) {
    assert.ok(reLeague.test(p), "go.blslittleleague.org redirects " + p);
  }
  for (const p of ["/fields/league/", "/fields/league", "/fields/league/x.js", "/fields/f/a", "/fields/s/b", "/fields/fs-x.js"]) {
    assert.ok(!reOther.test(p) && !reLeague.test(p), "new board path left alone " + p);
  }
  for (const p of ["/fields/", "/fields/app/", "/fields/umpire.html", "/fields/admin.html", "/fields/map.html", "/fields/sw.js"]) {
    assert.ok(!reLeague.test(p), "league domain serves the holding page at " + p);
  }
});

console.log(`fields lights-out: ${passed} passed`);
