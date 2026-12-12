// Winter Warm Up RSVP: the gateway module (supabase/functions/bls-gateway/rsvp.ts) run in Node with a fake store, so
// nothing touches the database or sends mail. Checks: what an RSVP may hold, one RSVP per email, the spam trap, the
// hourly caps, the confirmation email switch (OFF unless the setting says "on"), the remove link, the admin count, the
// confirmation email gates (no dashes, never "BLS" alone, no banned names, league addresses only), the page's own copy
// of the lists, the page text gates, the /warmup short link, and the three lines that route "wwu_" in index.ts.
// Run: node tests/bls-winter-warm-up.test.mjs
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const src = fs.readFileSync(new URL("../supabase/functions/bls-gateway/rsvp.ts", import.meta.url), "utf8");
const M = await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(src)).toString("base64"));
const page = fs.readFileSync(new URL("../bls/winter-warm-up/index.html", import.meta.url), "utf8");
const indexTs = fs.readFileSync(new URL("../supabase/functions/bls-gateway/index.ts", import.meta.url), "utf8");
const vercel = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) { pass++; console.log("ok  ", m); } else { fail++; console.log("FAIL", m, extra === undefined ? "" : JSON.stringify(extra).slice(0, 400)); } };

// ---------- house gates for family-facing words ----------
const visible = (html) => String(html).replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'");
function gates(label, ...parts) {
  const all = parts.join("\n");
  ok(!/[–—]/.test(all), `${label}: no em or en dash`);
  ok(!/\s-\s/.test(all), `${label}: no spaced hyphen used as a dash`);
  ok(!/\bBLS\b(?! Little League)/.test(all), `${label}: never "BLS" alone`, (all.match(/.{0,30}\bBLS\b(?! Little League).{0,30}/) || [])[0]);
  ok(!/coach\s*pilot|cue\s*ops|field\s*command|field\s*master/i.test(all), `${label}: no CoachPilot, CueOps, Field Command or Field Master`);
  ok(!/\bt-?ball\b|co-?ed/i.test(all), `${label}: Tee Ball spelled right`);
  ok(!/\p{Extended_Pictographic}/u.test(all), `${label}: no emoji`);
  ok(!/\{\{|undefined|NaN/.test(all), `${label}: no unfilled placeholder`);
}

// ---------- wwuCheck ----------
const good = { email: " Parent@Example.com ", sport: "baseball", kids: ["bb-aa", "unsure"], note: " see you there " };
let c = M.wwuCheck(good);
ok(!c.error && c.email === "parent@example.com" && c.sport === "baseball" && c.kids.join() === "bb-aa,unsure" && c.note === "see you there", "a good RSVP passes, email lower case, note trimmed", c);
ok(M.wwuCheck({ ...good, email: "nope" }).error === "Please enter a valid email address.", "bad email refused");
ok(M.wwuCheck({ ...good, sport: "hockey" }).error === "Please pick a sport.", "unknown sport refused");
ok(M.wwuCheck({ ...good, kids: [] }).error === "Please pick how many kids are coming.", "zero kids refused");
ok(M.wwuCheck({ ...good, kids: Array(6).fill("bb-aa") }).error === "Please pick how many kids are coming.", "six kids refused (1 to 5)");
ok(M.wwuCheck({ ...good, kids: ["bb-aa", "sb-aa"] }).error === "Please pick a division for kid 2.", "a softball division on a baseball RSVP is refused, naming the kid");
ok(M.wwuCheck({ ...good, kids: ["bb-aa", ""] }).error === "Please pick a division for kid 2.", "a kid with no division is refused");
ok(!M.wwuCheck({ ...good, sport: "both", kids: ["bb-aa", "sb-majors", "challenger"] }).error, "both: baseball, softball and Challenger divisions allowed");
ok(!M.wwuCheck({ ...good, sport: "softball", kids: ["sb-cp", "unsure"] }).error, "softball: softball divisions and Not registered yet allowed");
ok(M.wwuCheck({ ...good, note: "x".repeat(900) }).note.length === M.NOTE_MAX, "note capped at 500 characters");
const stored = Object.keys(M.wwuCheck({ ...good, name: "Kid Name", phone: "555", kidNames: ["A"] })).sort().join();
ok(stored === "email,kids,note,sport", "only email, sport, kids (divisions) and note are kept; names or anything extra are dropped", stored);

// ---------- divisions ----------
const lab = (s) => M.divisionsFor(s).map((d) => d[2]).join("|");
ok(lab("baseball") === "Tee Ball|Coach Pitch|AA|AAA (Minors)|Majors|50/70 (Intermediate)|Juniors|Challenger|Not registered yet or not sure", "baseball list", lab("baseball"));
ok(lab("softball") === "Coach Pitch|AA|AAA (Minors)|Majors|Juniors|Challenger|Not registered yet or not sure", "softball list", lab("softball"));
ok(M.divisionsFor("both").length === 14, "both: all 14 choices");
ok(M.divLabel("bb-aa") === "Baseball AA" && M.kidLabel("bb-aa", "baseball") === "AA" && M.kidLabel("bb-aa", "both") === "Baseball AA" && M.kidLabel("unsure", "both") === "Not registered yet or not sure", "kid labels: short in a one-sport RSVP, sport named in a both RSVP");

// ---------- the handler, with a fake store ----------
function fakeStore() {
  const rows = new Map(); const puts = [];
  return {
    rows, puts,
    async get(k) { const r = rows.get(k); return r ? JSON.parse(JSON.stringify(r)) : null; },
    async put(k, data) { const prev = rows.get(k); rows.set(k, { email: k, data: JSON.parse(JSON.stringify(data)), created_at: prev?.created_at || new Date(T).toISOString(), updated_at: new Date(T).toISOString() }); puts.push(k); return true; },
    async byToken(t) { for (const [k, r] of rows) if (r.data.t === t) return k; return null; },
    async remove(k) { rows.delete(k); return true; },
    async ipCount(h, since) { return [...rows.values()].filter((r) => r.data.ip === h && r.updated_at >= since).length; },
    async confirmCount(since) { return [...rows.values()].filter((r) => (r.data.confirm_at || "") >= since).length; },
    async all() { return [...rows.values()]; },
  };
}
let T = Date.parse("2026-12-12T18:00:00Z");
let tokN = 0;
function deps(over = {}) {
  const sent = [];
  const d = { store: fakeStore(), ipHash: async (req) => req.headers.get("x-test-ip") || "ip-a", adminCode: async () => "4321", setting: async () => "",
    send: async (m) => { sent.push(m); return { ok: true, id: "g1" }; }, now: () => T, token: () => "tok" + String(++tokN).padStart(16, "0"), log: () => {}, ...over };
  d.sent = sent; return d;
}
const GW = "https://example.test/bls-gateway";
const call = async (d, action, { method = "POST", body, headers = {}, query = "" } = {}) => {
  const url = new URL(`${GW}?action=${action}${query}`);
  const req = new Request(url, { method, headers: { "content-type": "application/json", ...headers }, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body || {})) : undefined });
  const res = await M.wwuHandle(action, req, url, d);
  if (!res) return null;
  const txt = await res.text();
  return { status: res.status, loc: res.headers.get("location"), cors: res.headers.get("access-control-allow-origin"), j: txt ? JSON.parse(txt) : null };
};

let d = deps();
ok((await call(d, "review_submit")) === null && (await call(d, "remind_signup")) === null, "non-wwu actions are left to index.ts (null)");
let r = await call(d, "wwu_rsvp", { body: { ...good, website: "http://spam" } });
ok(r.status === 200 && r.j.ok && d.store.rows.size === 0 && d.sent.length === 0, "spam trap filled: says ok, saves nothing, sends nothing", r);
r = await call(d, "wwu_rsvp", { body: { ...good, email: "bad" } });
ok(r.status === 400 && r.j.error === "Please enter a valid email address." && r.cors === "*", "bad input: 400 with the message, CORS header on");
r = await call(d, "wwu_rsvp", { body: good });
const row1 = d.store.rows.get("parent@example.com");
ok(r.status === 200 && r.j.ok && r.j.emailed === false && d.store.rows.size === 1, "RSVP saved", r);
ok(d.sent.length === 0, "confirmation setting missing: OFF, no email sent");
ok(Object.keys(row1.data).sort().join() === "ip,kids,note,sport,t" && row1.email === "parent@example.com", "stored: sport, kids, note, removal token, IP hash; nothing else", row1.data);
r = await call(d, "wwu_rsvp", { body: { ...good, email: "PARENT@example.com", sport: "both", kids: ["sb-aa"] } });
const row2 = d.store.rows.get("parent@example.com");
ok(d.store.rows.size === 1 && row2.data.sport === "both" && row2.data.kids.join() === "sb-aa" && row2.data.t === row1.data.t, "same email again: one RSVP, updated, same removal token");

d = deps({ setting: async () => "off" });
await call(d, "wwu_rsvp", { body: good });
ok(d.sent.length === 0, 'setting "off": no email');
d = deps({ setting: async () => " ON " });
r = await call(d, "wwu_rsvp", { body: good });
const m = d.sent[0];
ok(r.j.emailed === true && d.sent.length === 1 && m.to.join() === "parent@example.com", 'setting "on": one confirmation to the family', r.j);
ok(!!d.store.rows.get("parent@example.com").data.confirm_at, "confirm_at kept on the row");
await call(d, "wwu_rsvp", { body: { ...good, kids: ["bb-tee"] } });
ok(d.sent.length === 1, "updating the RSVP does not send a second confirmation");
d = deps({ setting: async () => "on", send: async () => ({ ok: false, status: 401 }) });
r = await call(d, "wwu_rsvp", { body: good });
ok(r.j.ok && r.j.emailed === false && !d.store.rows.get("parent@example.com").data.confirm_at, "Gmail did not take it: RSVP still saved, no confirm_at (no other sender is tried)");
d = deps({ setting: async () => "on" });
for (let i = 0; i < M.WWU_CONFIRM_HOURLY; i++) d.store.rows.set("x" + i + "@ex.com", { email: "x" + i + "@ex.com", data: { sport: "baseball", kids: ["bb-aa"], note: "", t: "t" + i, ip: "ip-z" + i, confirm_at: new Date(T - 60_000).toISOString() }, updated_at: new Date(T - 60_000).toISOString() });
await call(d, "wwu_rsvp", { body: good });
ok(d.sent.length === 0 && d.store.rows.has("parent@example.com"), `confirmation hourly cap (${M.WWU_CONFIRM_HOURLY}): saved, not emailed`);

d = deps();
for (let i = 0; i < M.WWU_IP_HOURLY; i++) await call(d, "wwu_rsvp", { body: { ...good, email: `fam${i}@ex.com` } });
r = await call(d, "wwu_rsvp", { body: { ...good, email: "one.more@ex.com" } });
ok(r.status === 429 && r.j.error === "Too many RSVPs from here. Please try again in an hour." && !d.store.rows.has("one.more@ex.com"), `IP cap: RSVP ${M.WWU_IP_HOURLY + 1} from one IP in an hour is refused politely`, r);
r = await call(d, "wwu_rsvp", { body: { ...good, email: "fam0@ex.com", kids: ["bb-tee"] } });
ok(r.status === 200 && d.store.rows.get("fam0@ex.com").data.kids.join() === "bb-tee", "a family already on the list can still update from that IP");
r = await call(d, "wwu_rsvp", { body: { ...good, email: "other.ip@ex.com" }, headers: { "x-test-ip": "ip-b" } });
ok(r.status === 200, "another IP is not affected");
T += 3600_001;
r = await call(d, "wwu_rsvp", { body: { ...good, email: "next.hour@ex.com" } });
ok(r.status === 200, "an hour later the same IP can RSVP again");

// remove link
d = deps({ setting: async () => "on" });
await call(d, "wwu_rsvp", { body: good });
const tok = d.store.rows.get("parent@example.com").data.t;
r = await call(d, "wwu_unsub", { method: "GET", query: `&t=${tok}` });
ok(r.status === 303 && r.loc === `${M.WWU_PAGE}?remove=${tok}` && d.store.rows.size === 1, "email link (GET) only opens the page's Remove step; nothing removed (mail scanners are safe)", r);
r = await call(d, "wwu_unsub", { body: { t: "short" } });
ok(r.status === 400 && d.store.rows.size === 1, "bad token refused");
r = await call(d, "wwu_unsub", { body: { t: "zzzzzzzzzzzzzzzzzzzz" } });
ok(r.status === 200 && r.j.removed === false && d.store.rows.size === 1, "unknown token: ok, nothing removed");
r = await call(d, "wwu_unsub", { body: { t: tok } });
ok(r.status === 200 && r.j.removed === true && d.store.rows.size === 0, "Remove button (POST): the RSVP and email are deleted");
await call(d, "wwu_rsvp", { body: good });
const tok2 = d.store.rows.get("parent@example.com").data.t;
r = await call(d, "wwu_unsub", { body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" }, query: `&t=${tok2}` });
ok(r.status === 200 && r.j.removed === true && d.store.rows.size === 0 && tok2 !== tok, "mail app one-click unsubscribe (POST, token in the link) removes it; a new RSVP gets a new token");

// admin
d = deps();
const fams = [
  { email: "a@ex.com", sport: "baseball", kids: ["bb-aa", "unsure"] },
  { email: "b@ex.com", sport: "softball", kids: ["sb-majors"], note: "Two sisters, one is new." },
  { email: "c@ex.com", sport: "both", kids: ["bb-tee", "sb-cp", "unsure"] },
  { email: "d@ex.com", sport: "baseball", kids: ["challenger"] },
];
for (const f of fams) await call(d, "wwu_rsvp", { body: f, headers: { "x-test-ip": f.email } });
r = await call(d, "wwu_report", { method: "GET" });
ok(r.status === 401, "report without the admin code: 401");
r = await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "nope" } });
ok(r.status === 401, "report with a wrong code: 401");
r = await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "4321" } });
const t = r.j, by = Object.fromEntries(t.kids_by_division.map((x) => [x.key, x.kids]));
ok(t.families === 4 && t.kids === 7, "report: 4 families, 7 kids", t);
ok(JSON.stringify(t.families_by_sport) === '{"baseball":2,"softball":1,"both":1}', "families by sport", t.families_by_sport);
ok(JSON.stringify(t.kids_by_sport) === '{"baseball":4,"softball":2,"either":1}', "kids by sport (Challenger and not sure count under the family's sport, or either for both)", t.kids_by_sport);
ok(by["bb-aa"] === 1 && by["sb-majors"] === 1 && by["bb-tee"] === 1 && by["sb-cp"] === 1 && by.challenger === 1 && by.unsure === 2 && t.kids_by_division.length === 14, "kids by division, all 14 listed", by);
ok(t.not_registered.kids === 2 && t.not_registered.families === 2, "not registered: 2 kids in 2 families", t.not_registered);
ok(t.notes.length === 1 && t.notes[0].note === "Two sisters, one is new.", "notes listed for the admin");
r = await call(d, "wwu_delete", { body: { email: "a@ex.com" } });
ok(r.status === 401 && d.store.rows.size === 4, "admin delete needs the code");
r = await call(d, "wwu_delete", { body: { email: "A@ex.com" }, headers: { "x-admin-pin": "4321" } });
ok(r.j.ok && !d.store.rows.has("a@ex.com") && d.store.rows.size === 3, "admin delete by email (clears a test row or honors a removal request)");
r = await call(d, "wwu_nope");
ok(r.status === 400 && r.j.error === "Unknown action", "unknown wwu_ action: 400");

// ---------- the confirmation email ----------
const variants = [
  ["baseball", ["bb-aa"]], ["softball", ["sb-majors", "sb-cp"]], ["both", ["bb-tee", "sb-aa", "unsure"]], ["baseball", ["unsure"]], ["softball", ["challenger"]],
];
for (const [sport, kids] of variants) {
  const mail = M.wwuConfirmMsg("family@example.com", "tok0000000000000001", { sport, kids });
  const tag = `email ${sport} ${kids.join("+")}`;
  gates(tag, mail.subject, mail.text, visible(mail.html));
  const addrs = (mail.text + mail.html).match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
  ok(addrs.every((a) => /@blslittleleague\.org$/i.test(a)), `${tag}: only league addresses in the body (the family's own address is not printed)`, addrs);
  ok(/BLS Little League\nblslittleleague\.org\n/.test(mail.text) && /BLS Little League<br>/.test(mail.html), `${tag}: signed BLS Little League`);
  ok(mail.text.startsWith("Thanks for your RSVP\n\nYou sent an RSVP for Winter Warm Up on the BLS Little League website."), `${tag}: a line of context up front`);
  ok(mail.text.includes("Time: To come. We will email you once it is set.") && mail.text.includes("When: Saturday, January 30, 2027") && mail.text.includes("Cost: Free"), `${tag}: date, time to come, free`);
  ok(mail.text.includes("Check in at the welcome table."), `${tag}: welcome table`);
  const bb = /Allan Yorke Park Field 5/.test(mail.text), sb = /Donald Eismann Elementary turf/.test(mail.text);
  ok(bb === (sport !== "softball") && sb === (sport !== "baseball"), `${tag}: shows only the place(s) for the sport picked`);
  ok(mail.headers["List-Unsubscribe"] === `<${M.WWU_GW}?action=wwu_unsub&t=tok0000000000000001>` && mail.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click", `${tag}: one-click unsubscribe headers`);
  ok(/Plans changed, or didn't sign up for this\? Remove your RSVP: https:\/\/\S+wwu_unsub&t=tok0000000000000001$/.test(mail.text) && mail.html.includes("Remove your RSVP</a>"), `${tag}: remove line last`);
  const reg = mail.html.includes(`href="${M.PICKER_URL}"`) && mail.text.includes(M.PICKER_URL);
  ok(reg === kids.includes("unsure"), `${tag}: Register for spring (program picker) only when a kid is not registered yet`);
  ok(/^[\x20-\x7e]+$/.test(mail.subject) && !/BLS/.test(mail.subject), `${tag}: subject plain text`);
  ok(!/Open to all|ages/i.test(mail.text), `${tag}: says nothing about ages (still to confirm)`);
}
ok(M.WWU_FROM === "BLS Little League <website@blslittleleague.org>", "From: BLS Little League <website@blslittleleague.org>");
ok(/send: gmailSend \}/.test(indexTs) && !/send: (leagueSend|resendSend|cpSend)/.test(indexTs), "index.ts sends the confirmation through league Gmail only (website@), never the backup sender");
const both = M.wwuConfirmMsg("f@example.com", "tok0000000000000001", { sport: "both", kids: ["bb-aa", "unsure"] });
ok(both.text.includes("Your RSVP: Baseball and Softball, 2 kids: Baseball AA, Not registered yet or not sure"), "both RSVP line names the sport per kid");
ok(both.text.includes("Directions to the Field 5 lot: https://www.google.com/maps/dir/?api=1&destination=7405%20West%20Tapps%20Hwy%20E%2C%20Bonney%20Lake%2C%20WA%2098391"), "baseball directions go to the Field 5 lot");
ok(both.text.includes("Directions: https://www.google.com/maps/dir/?api=1&destination=13802%20Canyon%20View%20Blvd%20E%2C%20Bonney%20Lake%2C%20WA%2098391"), "softball directions go to Donald Eismann Elementary");

// ---------- the page ----------
const cfg = JSON.parse(page.match(/<script id="wwu-config" type="application\/json">([\s\S]*?)<\/script>/)[1]);
ok(JSON.stringify(cfg.divisions) === JSON.stringify(M.DIVISIONS), "page division list matches the gateway's");
ok(JSON.stringify(cfg.sports) === JSON.stringify(M.SPORTS) && cfg.maxKids === M.MAX_KIDS, "page sports and 1 to 5 kids match the gateway's");
ok(JSON.stringify(cfg.events) === JSON.stringify(M.WWU_EVENTS), "page places match the gateway's (and the email's)");
ok(page.includes(`'https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway'`) && M.WWU_GW === "https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway", "page and email point at the same gateway");
ok(page.includes(`href="${M.PICKER_URL}"`) && M.PICKER_URL === "https://registration.bluesombrero.com/50558/available-programs", "Register for spring goes to the Sports Connect program picker");
const pageText = visible(page) + "\n" + cfg.events.map((e) => [e.label, e.place, e.address, e.extra, e.dirText].join("\n")).join("\n") + "\n" + cfg.divisions.map((x) => x[2]).join("\n");
gates("page", pageText, page.match(/<title>(.*?)<\/title>/)[1], (page.match(/content="([^"]*)"/g) || []).join("\n"));
ok(/We use your email only for Winter Warm Up updates\./.test(pageText), "privacy line");
ok(/Winter Warm Up/.test(pageText) && /Sat, Jan 30, 2027/.test(pageText) && /Free/.test(pageText) && /Open to all ages/.test(pageText), "top: Winter Warm Up, Sat, Jan 30, 2027, Free, Open to all ages");
ok(!/name="(kid_?name|child|first|last|phone)/i.test(page) && !/autocomplete="(name|tel)"/.test(page), "no fields for kids' names, parent name or phone");
ok(/id="hp" name="website"/.test(page), "spam trap field present");

// ---------- short link and routing ----------
const toRe = (s) => new RegExp("^" + s.replace(/\/:(\w+)\((.*)\)$/, (_, n, re) => "/(" + re + ")").replace(/\/:(\w+)\*?$/, "/(.*)") + "$");
const first = (path) => vercel.redirects.find((x) => (!x.has || x.has.every((h) => h.type === "host" && h.value === "go.blslittleleague.org")) && (() => { try { return toRe(x.source).test(path); } catch { return false; } })());
ok(first("/warmup")?.destination === "/bls/winter-warm-up/" && first("/warmup").permanent === false, "go.blslittleleague.org/warmup goes to the page (temporary, can be repointed)");
ok(first("/bls/winter-warm-up")?.destination === "/bls/winter-warm-up/", "no trailing slash still lands on the page");
ok(first("/register")?.source === "/register" && first("/challenger")?.source === "/challenger", "existing flyer short links unchanged");
const added = indexTs.split("\n").filter((l) => /wwu/i.test(l));
ok(added.length === 3 && /import \{ wwuHandle, wwuStore \} from "\.\/rsvp\.ts"/.test(indexTs), "index.ts: one import and two routing lines", added);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
