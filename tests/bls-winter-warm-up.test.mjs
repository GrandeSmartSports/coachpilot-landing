// Winter Warm Up RSVP: the gateway module (supabase/functions/bls-gateway/rsvp.ts) run in Node with a fake store, so
// nothing touches the database or sends mail. Checks: what an RSVP may hold, one RSVP per email, the spam trap, the
// hourly caps, the confirmation email switch (OFF unless the setting says "on"), one confirmation per email even when
// posts arrive in parallel, the remove link, the admin count (counts only, wrong-code cap), review_report kept off the
// RSVP rows, the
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
const good = { email: " Parent@Example.com ", sport: "baseball", kids: ["bb-aa", "bb-unsure"], note: " see you there " };
let c = M.wwuCheck(good);
ok(!c.error && c.email === "parent@example.com" && c.sport === "baseball" && c.kids.join() === "bb-aa,bb-unsure" && c.note === "see you there", "a good RSVP passes, email lower case, note trimmed", c);
ok(M.wwuCheck({ ...good, email: "nope" }).error === "Please enter a valid email address.", "bad email refused");
ok(M.wwuCheck({ ...good, sport: "hockey" }).error === "Please pick a sport.", "unknown sport refused");
ok(M.wwuCheck({ ...good, kids: [] }).error === "Please pick how many kids are coming.", "zero kids refused");
ok(M.wwuCheck({ ...good, kids: Array(6).fill("bb-aa") }).error === "Please pick how many kids are coming.", "six kids refused (1 to 5)");
ok(M.wwuCheck({ ...good, kids: ["bb-aa", "sb-aa"] }).error === "Please pick a division for kid 2.", "a softball division on a baseball RSVP is refused, naming the kid");
ok(M.wwuCheck({ ...good, kids: ["bb-aa", ""] }).error === "Please pick a division for kid 2.", "a kid with no division is refused");
ok(!M.wwuCheck({ ...good, sport: "both", kids: ["bb-aa", "sb-majors", "challenger"] }).error, "both: baseball, softball and Challenger divisions allowed");
ok(!M.wwuCheck({ ...good, sport: "softball", kids: ["sb-cp", "sb-unsure"] }).error, "softball: softball divisions and Not registered yet allowed");
ok(M.wwuCheck({ ...good, kids: ["sb-unsure"] }).error === "Please pick a division for kid 1.", "baseball RSVP: the softball Not registered yet is refused");
ok(!M.wwuCheck({ ...good, sport: "both", kids: ["bb-aa", "sb-unsure", "bb-unsure"] }).error, "both: Not registered yet for either sport allowed");
ok(M.wwuCheck({ ...good, kids: ["unsure"] }).error === "Please pick a division for kid 1.", "the old sportless 'unsure' key is gone");
ok(M.wwuCheck({ ...good, note: "x".repeat(900) }).note.length === M.NOTE_MAX, "note capped at 500 characters");
const stored = Object.keys(M.wwuCheck({ ...good, name: "Kid Name", phone: "555", kidNames: ["A"] })).sort().join();
ok(stored === "email,kids,note,sport", "only email, sport, kids (divisions) and note are kept; names or anything extra are dropped", stored);

// ---------- divisions ----------
const lab = (s) => M.divisionsFor(s).map((d) => d[2]).join("|");
ok(lab("baseball") === "Tee Ball|Coach Pitch|AA|AAA (Minors)|Majors|50/70 (Intermediate)|Juniors|Challenger|Not registered yet or not sure", "baseball list", lab("baseball"));
ok(lab("softball") === "Coach Pitch|AA|AAA (Minors)|Majors|Juniors|Challenger|Not registered yet or not sure", "softball list", lab("softball"));
ok(M.divisionsFor("both").length === 15, "both: all 15 choices (each sport has its own Not registered yet)");
ok(M.divLabel("bb-aa") === "Baseball AA" && M.kidLabel("bb-aa", "baseball") === "AA" && M.kidLabel("bb-aa", "both") === "Baseball AA" && M.kidLabel("challenger", "both") === "Challenger", "kid labels: short in a one-sport RSVP, sport named in a both RSVP");
ok(M.kidLabel("sb-unsure", "both") === "Softball (not registered yet or not sure)" && M.kidLabel("bb-unsure", "baseball") === "Not registered yet or not sure", "Not registered yet names its sport in a both RSVP");

// ---------- the handler, with a fake store ----------
// lag: milliseconds each call waits before it runs (as a database would), so parallel posts really interleave.
// claimConfirm acts like the table's primary key: the first insert for an email wins, later ones fail.
function fakeStore(lag = 0) {
  const rows = new Map(); const sent = new Map(); const puts = [];
  const wait = () => (lag ? new Promise((r) => setTimeout(r, lag)) : Promise.resolve());
  return {
    rows, sent, puts,
    async get(k) { await wait(); const r = rows.get(k); return r ? JSON.parse(JSON.stringify(r)) : null; },
    async put(k, data) { await wait(); const prev = rows.get(k); rows.set(k, { email: k, data: JSON.parse(JSON.stringify(data)), created_at: prev?.created_at || new Date(T).toISOString(), updated_at: new Date(T).toISOString() }); puts.push(k); return true; },
    async byToken(t) { await wait(); for (const [k, r] of rows) if (r.data.t === t) return k; return null; },
    async remove(k) { await wait(); rows.delete(k); sent.delete(k); return true; },
    async ipCount(h, since) { await wait(); return [...rows.values()].filter((r) => r.data.ip === h && r.updated_at >= since).length; },
    async claimConfirm(k) { await wait(); if (sent.has(k)) return false; sent.set(k, new Date(T).toISOString()); return true; },
    async unclaimConfirm(k) { await wait(); sent.delete(k); return true; },
    async confirmCount(since) { await wait(); return [...sent.values()].filter((at) => at >= since).length; },
    async all() { await wait(); return [...rows.values()]; },
  };
}
let T = Date.parse("2026-12-12T18:00:00Z");
let tokN = 0;
function deps(over = {}) {
  const sent = [];
  const d = { store: fakeStore(), ipHash: async (req) => req.headers.get("x-test-ip") || "ip-a", adminCode: async () => "4321", setting: async () => "",
    send: async (m) => { sent.push(m); return { ok: true, id: "g1" }; }, now: () => T, token: () => "tok" + String(++tokN).padStart(16, "0"), log: () => {}, mem: M.wwuMem(), ...over };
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
ok(d.store.sent.has("parent@example.com") && !("confirm_at" in d.store.rows.get("parent@example.com").data), "the send is recorded as its own claim row (one per email)");
await call(d, "wwu_rsvp", { body: { ...good, kids: ["bb-tee"] } });
ok(d.sent.length === 1, "updating the RSVP does not send a second confirmation");
d = deps({ setting: async () => "on", send: async () => ({ ok: false, status: 401 }) });
r = await call(d, "wwu_rsvp", { body: good });
ok(r.j.ok && r.j.emailed === false && !d.store.sent.has("parent@example.com") && d.sent.length === 0, "Gmail did not take it: RSVP still saved, claim taken back (no other sender is tried)");
d.send = async (m) => { d.sent.push(m); return { ok: true, id: "g2" }; };
r = await call(d, "wwu_rsvp", { body: good });
ok(r.j.emailed === true && d.sent.length === 1, "after a Gmail miss, the next send from that family gets its confirmation");
d = deps({ setting: async () => "on" });
for (let i = 0; i < M.WWU_CONFIRM_HOURLY; i++) d.store.sent.set("x" + i + "@ex.com", new Date(T - 60_000).toISOString());
await call(d, "wwu_rsvp", { body: good });
ok(d.sent.length === 0 && d.store.rows.has("parent@example.com") && !d.store.sent.has("parent@example.com"), `confirmation hourly cap (${M.WWU_CONFIRM_HOURLY}): saved, not emailed, no claim left behind`);

// parallel posts (a script hammering the form) with the email switched on
d = deps({ setting: async () => "on", store: fakeStore(5) });
let rs = await Promise.all(Array.from({ length: 20 }, () => call(d, "wwu_rsvp", { body: { ...good, email: "victim@x.org" } })));
ok(d.sent.length === 1 && d.store.rows.size === 1 && d.store.sent.size === 1 && rs.every((x) => x.status === 200 || x.status === 429), "20 parallel posts for one new email: one row, exactly one confirmation (the burst past the IP cap gets 429)", { sent: d.sent.length, rows: d.store.rows.size, claims: d.store.sent.size, st: rs.map((x) => x.status) });
ok(d.sent[0].text.includes(`?remove=${d.store.rows.get("victim@x.org").data.t}`), "that one email carries the removal token the row kept");
d = deps({ setting: async () => "on", store: fakeStore(5) });
rs = await Promise.all(Array.from({ length: 20 }, (_, i) => call(d, "wwu_rsvp", { body: { ...good, email: `p${i}@x.org` } })));
ok(d.store.rows.size === M.WWU_IP_HOURLY && d.sent.length === M.WWU_IP_HOURLY && rs.filter((x) => x.status === 429).length === 20 - M.WWU_IP_HOURLY, `20 parallel new emails from one IP: only ${M.WWU_IP_HOURLY} saved and emailed`, { rows: d.store.rows.size, sent: d.sent.length });
d = deps({ setting: async () => "on", store: fakeStore(5) });
rs = await Promise.all(Array.from({ length: M.WWU_CONFIRM_HOURLY + 20 }, (_, i) => call(d, "wwu_rsvp", { body: { ...good, email: `q${i}@x.org` }, headers: { "x-test-ip": "ip" + i } })));
ok(d.sent.length === M.WWU_CONFIRM_HOURLY && d.store.rows.size === M.WWU_CONFIRM_HOURLY + 20, `${M.WWU_CONFIRM_HOURLY + 20} parallel families from different IPs: all saved, only ${M.WWU_CONFIRM_HOURLY} confirmations this hour`, { sent: d.sent.length });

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
ok(r.status === 200 && r.j.removed === true && d.store.rows.size === 0 && d.store.sent.size === 0, "Remove button (POST): the RSVP, its email and its sent row are deleted");
await call(d, "wwu_rsvp", { body: good });
const tok2 = d.store.rows.get("parent@example.com").data.t;
r = await call(d, "wwu_unsub", { body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" }, query: `&t=${tok2}` });
ok(r.status === 200 && r.j.removed === true && d.store.rows.size === 0 && tok2 !== tok, "mail app one-click unsubscribe (POST, token in the link) removes it; a new RSVP gets a new token");

// admin
d = deps();
const fams = [
  { email: "a@ex.com", sport: "baseball", kids: ["bb-aa", "bb-unsure"] },
  { email: "b@ex.com", sport: "softball", kids: ["sb-majors"], note: "Two sisters, one is new." },
  { email: "c@ex.com", sport: "both", kids: ["bb-tee", "sb-cp", "sb-unsure"] },
  { email: "d@ex.com", sport: "baseball", kids: ["challenger"] },
  { email: "e@ex.com", sport: "both", kids: ["challenger"] },
];
for (const f of fams) await call(d, "wwu_rsvp", { body: f, headers: { "x-test-ip": f.email } });
r = await call(d, "wwu_report", { method: "GET" });
ok(r.status === 401, "report without the admin code: 401");
r = await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "nope" } });
ok(r.status === 401, "report with a wrong code: 401");
r = await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "4321" } });
const t = r.j, by = Object.fromEntries(t.kids_by_division.map((x) => [x.key, x.kids]));
ok(t.families === 5 && t.kids === 8, "report: 5 families, 8 kids", t);
ok(JSON.stringify(t.families_by_sport) === '{"baseball":2,"softball":1,"both":2}', "families by sport", t.families_by_sport);
ok(JSON.stringify(t.kids_by_sport) === '{"baseball":4,"softball":3,"either":1}', "kids by sport: Not registered yet counts under its own sport (a both family's softball kid is softball); only a both family's Challenger kid is either", t.kids_by_sport);
ok(by["bb-aa"] === 1 && by["sb-majors"] === 1 && by["bb-tee"] === 1 && by["sb-cp"] === 1 && by.challenger === 2 && by["bb-unsure"] === 1 && by["sb-unsure"] === 1 && t.kids_by_division.length === 15, "kids by division, all 15 listed", by);
ok(t.kids_by_division.find((x) => x.key === "sb-unsure").label === "Softball (not registered yet or not sure)", "report label names the sport for Not registered yet");
ok(t.not_registered.kids === 2 && t.not_registered.families === 2, "not registered: 2 kids in 2 families", t.not_registered);
const rep = JSON.stringify(t);
ok(!rep.includes("@") && !rep.includes("Two sisters") && !("notes" in t) && t.families_with_note === 1 && t.confirmations_sent === 0, "report is counts only: no emails, no note text (just how many families left a note)", t);
r = await call(d, "wwu_delete", { body: { email: "a@ex.com" } });
ok(r.status === 401 && d.store.rows.size === 5, "admin delete needs the code");
r = await call(d, "wwu_delete", { body: { email: "A@ex.com" }, headers: { "x-admin-pin": "4321" } });
ok(r.j.ok && !d.store.rows.has("a@ex.com") && d.store.rows.size === 4, "admin delete by email (clears a test row or honors a removal request)");

// wrong admin codes: capped per IP
d = deps();
for (let i = 0; i < M.WWU_ADMIN_TRIES; i++) await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "00000" + i, "x-test-ip": "guesser" } });
r = await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "4321", "x-test-ip": "guesser" } });
ok(r.status === 429 && r.j.error === "Too many tries. Please try again in an hour.", `after ${M.WWU_ADMIN_TRIES} wrong codes from one IP, even the right code gets no answer for an hour`, r);
r = await call(d, "wwu_delete", { body: { email: "x@ex.com" }, headers: { "x-admin-pin": "4321", "x-test-ip": "guesser" } });
ok(r.status === 429, "the cap covers wwu_delete too");
r = await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "4321", "x-test-ip": "board" } });
ok(r.status === 200 && r.j.families === 0, "another IP with the right code still gets the count");
T += 3600_001;
r = await call(d, "wwu_report", { method: "GET", headers: { "x-admin-pin": "4321", "x-test-ip": "guesser" } });
ok(r.status === 200, "an hour later that IP can try again");

// the older review_report never shows RSVP rows (emails, removal tokens, IP hashes)
for (const rv of [M.WWU_REVIEW, M.WWU_SENT]) {
  r = await call(d, "review_report", { method: "GET", query: `&review=${rv}`, headers: { "x-admin-pin": "4321" } });
  ok(r && r.status === 400 && r.j.error === "Use wwu_report for Winter Warm Up.", `review_report refuses ${rv}`, r);
}
ok((await call(d, "review_report", { method: "GET", query: "&review=website-updates-2026", headers: { "x-admin-pin": "4321" } })) === null && (await call(d, "review_report", { method: "GET" })) === null, "review_report for other reviews is left to index.ts");
r = await call(d, "wwu_nope");
ok(r.status === 400 && r.j.error === "Unknown action", "unknown wwu_ action: 400");

// ---------- the confirmation email ----------
const variants = [
  ["baseball", ["bb-aa"]], ["softball", ["sb-majors", "sb-cp"]], ["both", ["bb-tee", "sb-aa", "sb-unsure"]], ["baseball", ["bb-unsure"]], ["softball", ["challenger"]],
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
  ok(mail.text.endsWith("Plans changed, or didn't sign up for this? Remove your RSVP: https://go.blslittleleague.org/bls/winter-warm-up/?remove=tok0000000000000001") && mail.html.includes('href="https://go.blslittleleague.org/bls/winter-warm-up/?remove=tok0000000000000001"') && mail.html.includes("Remove your RSVP</a>"), `${tag}: remove line last, a league page link (go.blslittleleague.org)`);
  ok(!/supabase/i.test(mail.text + mail.html), `${tag}: no gateway address in what families see (it stays in the List-Unsubscribe header)`);
  const reg = mail.html.includes(`href="${M.PICKER_URL}"`) && mail.text.includes(M.PICKER_URL);
  ok(reg === kids.some(M.isUnsure), `${tag}: Register for spring (program picker) only when a kid is not registered yet`);
  ok(!reg || (mail.text.includes("Not registered for spring yet? Spring 2027 registration is open. Register for spring: ") && visible(mail.html).includes("Not registered for spring yet? Spring 2027 registration is open.")), `${tag}: the register line is a question, so a registered family is not pushed to register again`);
  ok(/^[\x20-\x7e]+$/.test(mail.subject) && !/BLS/.test(mail.subject), `${tag}: subject plain text`);
  ok(!/Open to all|ages/i.test(mail.text), `${tag}: says nothing about ages (still to confirm)`);
}
ok(M.WWU_FROM === "BLS Little League <website@blslittleleague.org>", "From: BLS Little League <website@blslittleleague.org>");
ok(/send: gmailSend \}/.test(indexTs) && !/send: (leagueSend|resendSend|cpSend)/.test(indexTs), "index.ts sends the confirmation through league Gmail only (website@), never the backup sender");
const both = M.wwuConfirmMsg("f@example.com", "tok0000000000000001", { sport: "both", kids: ["bb-aa", "sb-unsure"] });
ok(both.text.includes("Your RSVP: Baseball and Softball, 2 kids: Baseball AA, Softball (not registered yet or not sure)"), "both RSVP line names the sport per kid, Not registered yet included");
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
