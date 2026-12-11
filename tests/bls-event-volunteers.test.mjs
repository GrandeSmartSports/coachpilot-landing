// Offline test of the event volunteer ask (review key "event-volunteers-2027"): the answer check and the notice email in
// supabase/functions/bls-gateway/event-volunteers.ts, the gateway wiring in index.ts, and the page at
// bls/event-volunteers/index.html (its lists must match the gateway's). Sends nothing, no network.
// Run: node tests/bls-event-volunteers.test.mjs
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const dir = new URL("../supabase/functions/bls-gateway/", import.meta.url);
const M = await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(fs.readFileSync(new URL("event-volunteers.ts", dir), "utf8"))).toString("base64"));
const gw = fs.readFileSync(new URL("index.ts", dir), "utf8");
const page = fs.readFileSync(new URL("../bls/event-volunteers/index.html", import.meta.url), "utf8");
const vercel = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) { pass++; console.log("ok  ", m); } else { fail++; console.log("FAIL", m, extra === undefined ? "" : JSON.stringify(extra).slice(0, 400)); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const DASH = /[‒–—―]|&mdash;|&ndash;|&#821[12];/;
const BANNED = /coachpilot|cueops|field\s*command|field\s*master/i;

// ---- the lists ----
ok(M.EV_REVIEW === "event-volunteers-2027", "review key");
ok(eq(M.EV_EVENTS.map((e) => e.key), ["bb-warmup", "sb-warmup", "bb-evals", "sb-evals", "bb-makeup"]), "five events, in date order");
const E = Object.fromEntries(M.EV_EVENTS.map((e) => [e.key, e]));
ok(E["bb-warmup"].date === "Sat, Jan 30, 2027" && /Allan Yorke Park Field 5 \(AY5\)/.test(E["bb-warmup"].place), "baseball warm up: Sat Jan 30 at AY5");
ok(E["sb-warmup"].date === "Sat, Jan 30, 2027" && /Donald Eismann Elementary turf \(DEE\)/.test(E["sb-warmup"].place), "softball warm up: Sat Jan 30 at DEE");
ok(E["bb-evals"].date === "Sat, Feb 6, 2027" && /Diamond Sports/.test(E["bb-evals"].place), "baseball evaluations: Sat Feb 6 at Diamond Sports");
ok(E["bb-makeup"].date === "Mon, Feb 8, 2027" && /AY5/.test(E["bb-makeup"].place), "baseball makeup: Mon Feb 8 at AY5");
ok(/still being set, likely Sun, Feb 7, 2027/.test(E["sb-evals"].date) && /DEE/.test(E["sb-evals"].place), "softball evaluations: date still being set, likely Sun Feb 7 at DEE");
ok(M.EV_EVENTS.every((e) => e.time === "Time to come"), "every time is 'Time to come'");
for (const [iso, d] of [["2027-01-30", "Sat"], ["2027-02-06", "Sat"], ["2027-02-07", "Sun"], ["2027-02-08", "Mon"]])
  ok(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(iso + "T12:00:00Z").getUTCDay()] === d, `${iso} is a ${d}`);
ok(eq(M.EV_COUNTS.map((c) => c[1]), ["None", "1", "2", "3", "4", "5", "6", "8", "10 or more"]), "count chips: None, 1 to 6, 8, 10 or more");
for (const k of ["warmup", "eval"]) {
  const r = M.EV_ROLES[k];
  ok(r.length - 1 >= 6 && r.length - 1 <= 8 && r[r.length - 1][0] === "other", `${k}: 6 to 8 roles plus Other last (${r.length - 1})`);
  ok(!r.some((x) => /welcome|check.?in|sign.?up/i.test(x[1])), `${k}: no welcome table or check-in role (Daneen runs it)`);
  ok(new Set(r.map((x) => x[0])).size === r.length, `${k}: role keys unique`);
}
ok(!eq(M.EV_ROLES.warmup.map((x) => x[0]), M.EV_ROLES.eval.map((x) => x[0])), "warm up and evaluation roles differ");
// Coach, Dec 11: only the VPs answer, each for their own sport; Someone else (Ramey or anyone helping) types a name.
ok(eq(M.EV_PEOPLE, [{ key: "jeremy-olsen", name: "Jeremy Olsen", title: "VP of Baseball", sports: ["baseball"] }, { key: "luke-kress", name: "Luke Kress", title: "VP of Softball", sports: ["softball"] }]), "only the two VPs: Jeremy Olsen (VP of Baseball), Luke Kress (VP of Softball)");
const OLD_PICKS = ["derrick-finnegan", "megan-seibert", "greg-potts", "matt-kriesel", "josh-naset", "jacob-thomas", "zach-thibodeau", "ramey-harguess", "jason-guertin"];
ok(OLD_PICKS.every((k) => M.evPerson(k) === null && M.evEventsFor(k).length === 0), "no player agent or League Player Agent picks left");
ok(eq(M.evEventsFor("jeremy-olsen").map((e) => e.key), ["bb-warmup", "bb-evals", "bb-makeup"]), "Jeremy sees only the three baseball events");
ok(eq(M.evEventsFor("luke-kress").map((e) => e.key), ["sb-warmup", "sb-evals"]), "Luke sees only the two softball events");
ok(eq(M.evSports("other"), ["baseball", "softball"]) && M.evEventsFor("other").length === 5 && M.evEventsFor("nobody").length === 0, "Someone else sees all five; an unknown pick sees none");
ok(M.evWhoLine("x", "jeremy-olsen") === "Jeremy Olsen (VP of Baseball)" && M.evWhoLine("x", "luke-kress") === "Luke Kress (VP of Softball)" && M.evWhoLine("Ramey Harguess", "other") === "Ramey Harguess", "who lines: a VP with the title, Someone else as typed");
ok(!("evAsksScope" in M) && !("evFor" in M) && !("evTitle" in M), "no whole event or one division step left in the module");

// ---- evCheck: the whole submit check ----
const bad = (b) => M.evCheck(b).error || "";
ok(/tap your name/i.test(bad({ name: "Pat Smith", data: { events: { "bb-warmup": { count: "2" } } } })), "no name picked is refused");
ok(/tap your name/i.test(bad({ name: "Pat Smith", data: { who: "president", events: { "bb-warmup": { count: "2" } } } })), "unknown person key is refused");
ok(OLD_PICKS.every((k) => bad({ data: { who: k, events: { "bb-warmup": { count: "2" }, "sb-warmup": { count: "2" } } } }) === "Please tap your name first."), "an old player agent or League Player Agent pick is refused as not on the list");
ok(/enter your name/i.test(bad({ name: " P ", data: { who: "other", events: { "bb-warmup": { count: "2" } } } })), "Someone else needs a name of two letters or more");
ok(/Nothing to send/.test(bad({ data: { who: "jeremy-olsen", events: {} } })), "nothing answered is refused");
ok(/Nothing to send/.test(bad({ data: { who: "luke-kress", events: { "bb-warmup": { count: "4" } } } })), "an answer for the other sport only counts as nothing");
ok(/tap your name/i.test(bad(null)) && /tap your name/i.test(bad({})), "empty body is refused politely");
ok(/Please tap your name first\./.test(bad({ review: "event-volunteers-2027", data: {} })), "send.js probe body gets 'Please tap your name first.' (fails before any save)");
for (const typed of ["Jeremy Olsen", "  JEREMY   olsen ", "luke kress", "LUKE KRESS"])
  ok(bad({ name: typed, data: { who: "other", events: { "bb-warmup": { count: "2" } } } }) === "That name is in the list. Tap Change, then tap the name.", `Someone else typing a listed name (${JSON.stringify(typed)}) is refused, so it cannot replace that person's answers`);
ok(!bad({ name: "Jeremy Olsen Jr", data: { who: "other", events: { "bb-warmup": { count: "2" } } } }) && !bad({ name: "Pat Olsen", data: { who: "other", events: { "bb-warmup": { count: "2" } } } }), "Someone else with a name not on the list is fine");
ok(M.evCheck({ name: "Ramey Harguess", data: { who: "other", events: { "sb-evals": { count: "4" } } } }).name === "Ramey Harguess", "Ramey can answer as Someone else with her own name");
ok(eq(Object.keys(M.evCheck({ data: { who: "jeremy-olsen", scope: "event", events: { "bb-warmup": { count: "4" } } } }).data).sort(), ["events", "general", "who"]) && !("scope" in M.evCheck({ name: "Pat Smith", data: { who: "other", scope: "division", events: { "bb-warmup": { count: "4" } } } }).data), "a scope sent by an earlier build is dropped (no whole event or one division step)");

const r1 = M.evCheck({ name: "Somebody Typed", junk: 1, data: { who: "jeremy-olsen", extra: "x", general: "  thanks  ", events: {
  "bb-warmup": { count: "4", roles: ["setup", "station-coach", "bogus", "station-coach", "evaluator"], other: "ignored, Other not picked", note: "  bring cones " },
  "bb-evals": { count: "7", roles: ["other", "timer"], other: "  Bucket   carrier  ", note: "" },
  "bb-makeup": { count: "", roles: "catcher", note: "x".repeat(1500) },
  "sb-warmup": { count: "3", roles: ["setup"] },
  "made-up": { count: "2" },
} } });
ok(r1.name === "Jeremy Olsen", "a picked name is saved as the list spells it, not as typed", r1.name);
const d1 = r1.data || {};
ok(eq(Object.keys(d1).sort(), ["events", "general", "who"]) && d1.who === "jeremy-olsen" && d1.general === "thanks", "only who, events and general kept; general trimmed");
ok(eq(Object.keys(d1.events), ["bb-warmup", "bb-evals", "bb-makeup"]), "other sport and made-up events dropped", Object.keys(d1.events));
ok(eq(d1.events["bb-warmup"], { count: "4", roles: ["station-coach", "setup"], note: "bring cones" }), "roles kept in list order, no repeats, unknown and other-kind roles dropped; Other text only with Other", d1.events["bb-warmup"]);
ok(eq(d1.events["bb-evals"], { count: "", roles: ["timer", "other"], other: "Bucket carrier" }), "count outside the list dropped; Other text tidied", d1.events["bb-evals"]);
ok(eq(d1.events["bb-makeup"].roles, []) && d1.events["bb-makeup"].note.length === 1000, "roles that are not a list ignored; notes clipped to 1000", d1.events["bb-makeup"].note.length);
const r2 = M.evCheck({ name: "  Pat   Smith ", data: { who: "other", general: "g".repeat(5000), events: { "sb-evals": { count: "10+", roles: ["evaluator", "fungo"] }, "bb-warmup": { count: "0" } } } });
ok(r2.name === "Pat Smith" && r2.data.general.length === 4000, "Someone else: typed name tidied; general clipped to 4000");
ok(eq(Object.keys(r2.data.events), ["bb-warmup", "sb-evals"]) && r2.data.events["sb-evals"].count === "10+" && r2.data.events["bb-warmup"].count === "0", "Someone else can answer both sports; None and 10 or more kept");
ok(M.evCheck({ data: { who: "luke-kress", events: { "sb-warmup": { note: "ask me" } } } }).data?.events?.["sb-warmup"]?.note === "ask me", "a note alone is an answer");
ok(M.evCheck({ data: { who: "luke-kress", general: "will call", events: "nope" } }).data?.general === "will call", "events that are not an object are ignored");

// ---- a new send merges into the saved answers, event by event ----
const jer1 = M.evCheck({ data: { who: "jeremy-olsen", general: "from the laptop", events: { "bb-warmup": { count: "3", roles: ["setup"] }, "bb-evals": { count: "4" }, "bb-makeup": { count: "2", note: "short day" } } } }).data;
const jer2 = M.evCheck({ data: { who: "jeremy-olsen", events: { "bb-evals": { count: "6", roles: ["evaluator"] } } } }).data; // the phone, blank form
const gm = M.evMerge(jer1, jer2);
ok(eq(gm.events["bb-evals"], { count: "6", roles: ["evaluator"] }), "merge: the event in the new send replaces the saved one", gm.events["bb-evals"]);
ok(eq(gm.events["bb-warmup"], jer1.events["bb-warmup"]) && eq(gm.events["bb-makeup"], jer1.events["bb-makeup"]), "merge: events left out keep what was saved (answering one event from another phone does not wipe the rest)");
ok(eq(Object.keys(gm.events), ["bb-warmup", "bb-evals", "bb-makeup"]) && gm.general === "from the laptop" && gm.who === "jeremy-olsen", "merge: event order kept; general note kept when the new send has none");
const gm2 = M.evMerge(gm, M.evCheck({ data: { who: "jeremy-olsen", general: "new note", events: { "bb-makeup": { count: "0" } } } }).data);
ok(gm2.events["bb-makeup"].count === "0" && gm2.general === "new note", "merge: None takes back a number; a new general note replaces the old");
ok(eq(M.evMerge(null, jer2), jer2) && eq(M.evMerge("junk", jer2), jer2) && eq(M.evMerge({ who: "other", events: { "bb-warmup": { count: "8" } } }, jer2), jer2), "merge: nothing saved, junk, or a different person's row is not merged in");
ok(eq(M.evMerge({ who: "greg-potts", events: { "bb-warmup": { count: "8" } } }, jer2), jer2), "merge: a row from an earlier build's player agent pick is not merged in");
const jm = M.evMerge({ who: "jeremy-olsen", scope: "event", general: "", events: { "sb-warmup": { count: "8" }, "bb-warmup": { count: "9", roles: ["bogus", "setup"] } } }, M.evCheck({ data: { who: "jeremy-olsen", events: { "bb-evals": { count: "2" } } } }).data);
ok(eq(Object.keys(jm.events), ["bb-warmup", "bb-evals"]) && eq(jm.events["bb-warmup"], { count: "", roles: ["setup"] }) && !("scope" in jm), "merge: saved answers are cleaned again (other sport, bad count, unknown role dropped); an earlier build's scope is dropped", jm);

// ---- the notice to website@ ----
const m1 = M.evEmail(r1.name, d1);
ok(m1.subject === "Event volunteers: Jeremy Olsen (VP of Baseball)", "notice subject", m1.subject);
ok(eq(m1.text.split("\n").slice(0, 3), ["Event volunteers from Jeremy Olsen (VP of Baseball)", "", "Baseball Winter Warm Up"]), "notice opens with who sent it, then the events", m1.text.split("\n").slice(0, 3));
const mL = M.evEmail("Luke Kress", M.evCheck({ data: { who: "luke-kress", events: { "sb-warmup": { count: "5", roles: ["station-coach"] } } } }).data);
ok(mL.subject === "Event volunteers: Luke Kress (VP of Softball)" && mL.text.includes("Softball Winter Warm Up") && mL.text.includes("Softball Evaluations") && !mL.text.includes("Baseball"), "notice from Luke: his two softball events only", mL.subject);
ok(!/division|whole event|player agent|Numbers are for/i.test(m1.text + m1.html + mL.text + mL.html), "notice: no division or whole event wording");
ok(m1.text.includes("Baseball Winter Warm Up") && m1.text.includes("4 volunteers") && m1.text.includes("Roles: Station coach, Setup and cleanup") && m1.text.includes("Notes: bring cones"), "text: warm up count, roles and note");
ok(m1.text.includes("No number given") && m1.text.includes("Roles: Base running timer, Other: Bucket carrier"), "text: evaluations without a number, Other role text");
ok(!m1.text.includes("Softball"), "text: only the person's sport");
ok(m1.text.includes("Sent from https://go.blslittleleague.org/bls/event-volunteers/"), "text: where it came from");
const m2 = M.evEmail("Pat Smith", M.evCheck({ name: "Pat Smith", data: { who: "other", events: { "bb-warmup": { count: "0" }, "sb-warmup": { count: "1" }, "bb-evals": { count: "10+" }, "sb-evals": { note: "<script>alert(1)</script>" } } } }).data);
ok(m2.subject === "Event volunteers: Pat Smith" && m2.text.includes("None needed") && m2.text.includes("1 volunteer\n") && m2.text.includes("10 or more volunteers") && m2.text.includes("Not answered"), "count lines: None needed, 1 volunteer, 10 or more, Not answered");
ok(m2.html.includes("&lt;script&gt;") && !m2.html.includes("<script>"), "notes are escaped in the html");
ok(!DASH.test(m1.subject + m1.text + m1.html + m2.html) && !BANNED.test(m1.text + m1.html + m2.html), "notice: no dashes, no banned words");
const imgs = [...m1.html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((x) => x[1]);
ok(imgs.length === 1 && imgs[0] === "https://go.blslittleleague.org/bls/assets/bls-logo.png", "notice logo from the league host", imgs);
ok(!/\bBLS\b(?! Little League)/.test(m1.text + m2.text), "notice text never says BLS alone");

// ---- totals for review_report ----
// Rows saved by an earlier build (none should exist; nothing was live): a VP row with a scope, a player agent pick.
const OLD_GREG = { who: "greg-potts", general: "from the laptop", events: { "bb-warmup": { count: "3", roles: ["setup"] }, "bb-evals": { count: "4" }, "bb-makeup": { count: "2", note: "short day" } } };
const T = M.evTotals([{ name: "Jeremy Olsen", data: { ...d1, scope: "event" } }, { name: "Pat Smith", data: r2.data }, { name: "c", data: null }, { name: "Greg Potts", data: OLD_GREG }]);
ok(T["bb-warmup"].answered === 3 && T["bb-warmup"].sum_of_answers === 7 && T["bb-warmup"].roles["Station coach"] === 1 && !("volunteers" in T["bb-warmup"]), "totals: the sum is named sum_of_answers (not a head count)", T["bb-warmup"]);
ok(eq(T["bb-warmup"].by, [{ name: "Jeremy Olsen", title: "VP of Baseball", count: "4", scope: "event" }, { name: "Pat Smith", title: "Someone else", count: "None" }, { name: "Greg Potts", title: "Earlier page (greg-potts)", count: "3" }]), "totals: who asked for how many; earlier-build rows still read (old pick named, old scope shown)", T["bb-warmup"].by);
const T2 = M.evTotals([{ name: "Jeremy Olsen", data: d1 }, { name: "Luke Kress", data: M.evCheck({ data: { who: "luke-kress", events: { "sb-warmup": { count: "5" } } } }).data }]);
ok(eq(T2["bb-warmup"].by, [{ name: "Jeremy Olsen", title: "VP of Baseball", count: "4" }]) && eq(T2["sb-warmup"].by, [{ name: "Luke Kress", title: "VP of Softball", count: "5" }]), "totals for current rows: name, VP title, count (no scope)", T2);
ok(T["sb-evals"].sum_of_answers === 10 && T["sb-evals"].plus === true && T["sb-evals"].by[0].count === "10 or more" && T["sb-evals"].roles["Hits to fielders"] === 1, "totals: 10 or more counts as 10 plus", T["sb-evals"]);
ok(T["bb-evals"].answered === 1 && T["bb-evals"].by.length === 1 && T["bb-evals"].by[0].name === "Greg Potts" && T["bb-evals"].roles["Other"] === 1, "totals: no number is not counted as answered; roles still tallied", T["bb-evals"]);

// ---- gateway wiring (index.ts) ----
ok(/import \{ EV_NOTICE_HOURLY, EV_REVIEW, evCheck, evEmail, evMerge, evTotals \} from "\.\/event-volunteers\.ts";/.test(gw), "index.ts imports the module");
ok(M.EV_NOTICE_HOURLY === 40, "notice cap: 40 saves an hour");
const sub = gw.slice(gw.indexOf('action === "review_submit"'), gw.indexOf('action === "review_report"'));
ok(sub.indexOf("review === EV_REVIEW") > 0 && sub.indexOf("review === EV_REVIEW") < sub.indexOf("if (!REVIEWS[review])"), "new key is handled before the website review lookup");
const evPart = sub.slice(sub.indexOf("review === EV_REVIEW"), sub.indexOf("if (!REVIEWS[review])"));
ok(/String\(body\.website \|\| ""\)\.trim\(\)\) return json\(\{ ok: true \}\)/.test(evPart), "honeypot: a filled website field gets a quiet ok");
ok(evPart.indexOf("body.website") < evPart.indexOf("evCheck(body)") && evPart.indexOf("evCheck(body)") < evPart.indexOf("upsert"), "honeypot, then the check, then the save");
ok(/const name_key = c\.name\.toLowerCase\(\)/.test(evPart) && /from\("bls_review_responses"\)\.upsert\(\{ review, name_key, reviewer_name: c\.name, data,/.test(evPart) && /onConflict: "review,name_key"/.test(evPart), "saved in bls_review_responses keyed by review and name");
ok(/select\("data"\)\.eq\("review", review\)\.eq\("name_key", name_key\)\.maybeSingle\(\)/.test(evPart) && /const data = evMerge\(prev\.data\?\.data, c\.data\);/.test(evPart), "the saved row is read and merged event by event before the save");
ok(/if \(prev\.error\) return json\(\{ error: "Could not send\. Please try again\." \}, 500\);/.test(evPart) && evPart.indexOf("prev.error") < evPart.indexOf(".upsert("), "if the saved row cannot be read, nothing is overwritten");
ok(/select\("name_key", \{ count: "exact", head: true \}\)\.eq\("review", review\)\.gte\("updated_at", since\)/.test(evPart) && /since = new Date\(Date\.now\(\) - 3600_000\)/.test(evPart), "counts this key's saves in the last hour");
ok(/if \(\(recent\.count \|\| 0\) >= EV_NOTICE_HOURLY \|\| evNoticeTimes\.length >= EV_NOTICE_HOURLY\) return json\(\{ ok: true, emailed: false \}\);/.test(evPart) && evPart.indexOf(".upsert(") < evPart.indexOf("EV_NOTICE_HOURLY") && evPart.indexOf("EV_NOTICE_HOURLY") < evPart.indexOf("leagueSend("), "over the cap (names saved, or notices sent, in the last hour): answers still saved, notice email skipped");
ok(/const evNoticeTimes: number\[\] = \[\];/.test(gw) && /evNoticeTimes\[0\] < now - 3600_000\) evNoticeTimes\.shift\(\)/.test(evPart) && evPart.indexOf("evNoticeTimes.push(now)") > evPart.indexOf("emailed: false") && evPart.indexOf("evNoticeTimes.push(now)") < evPart.indexOf("leagueSend("), "resending under one name is capped too (notices counted, not just rows)");
ok(/const m = evEmail\(c\.name, data\);/.test(evPart), "notice shows the merged answers");
ok(/leagueSend\(\{ to: \[NOTIFY_TO\]/.test(evPart) && /NOTIFY_TO = "website@blslittleleague\.org"/.test(gw), "notice goes to website@ through the league sender");
ok(/The event volunteers notice \(EV_REVIEW\) goes through leagueSend: league Gmail first/.test(gw), "sender comment says the event volunteers notice goes Gmail first");
const rep = gw.slice(gw.indexOf('action === "review_report"'), gw.indexOf('return json({ error: "Unknown action" }'));
ok(/adminCode\(\)/.test(rep) && /pin !== code\) return json\(\{ error: "Wrong PIN" \}, 401\)/.test(rep), "report still behind the admin code");
ok(/review === EV_REVIEW \? \{ totals: evTotals\(responses\) \}/.test(rep), "report adds totals for the new key");
ok(/"website-updates-2026": \{/.test(gw) && /"volunteer-process-2027": \{/.test(gw), "website review and volunteer questions keys still there");

// ---- the page ----
const cfg = JSON.parse(page.match(/<script id="ev-config" type="application\/json">([\s\S]*?)<\/script>/)[1]);
ok(cfg.review === M.EV_REVIEW, "page review key matches");
ok(eq(cfg.counts, M.EV_COUNTS) && eq(cfg.roles, M.EV_ROLES) && eq(cfg.events, M.EV_EVENTS) && eq(cfg.people, M.EV_PEOPLE), "page lists match the gateway lists exactly");
ok(page.includes("var API = 'https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway';") && page.includes("API + '?action=review_submit'"), "page posts to the gateway review_submit");
ok(/<input type="text" id="hp" name="website" tabindex="-1" autocomplete="off">/.test(page) && /website: \$\('hp'\)\.value/.test(page), "page has the spam trap field and sends it");
ok(/<meta name="robots" content="noindex,nofollow">/.test(page), "page stays out of search results");
ok(page.includes('src="/bls/assets/bls-logo.png"'), "league logo");
const body = page.slice(page.indexOf("<body"), page.indexOf('<script id="ev-config"'));
const text = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
ok(text.includes("Tawnie asked how many volunteers each sport needs for the winter warm ups and evaluations."), "why line at the top");
ok(text.includes("Volunteer sign ups are on paper plus a QR code. Daneen Galvez runs the welcome table."), "info card: paper plus QR code, Daneen runs the welcome table");
ok(text.includes("Who is answering?") && text.includes("Anything else") && /<button class="send" id="send" type="submit">Send<\/button>/.test(body), "who card, general notes, one Send");
ok(text.includes("Times to come.") && page.includes("'Someone else'"), "times to come; Someone else choice");
ok(page.includes("Thank you, ' + name.split(' ')[0]") && text.includes("To change them later, come back to this page, tap your name and send again.") && page.includes("'To change them later, come back to this page, tap Someone else, type the same name and send again.'"), "thank-you says how to come back: tap your name, or Someone else and the same typed name");
ok(/<a class="start" href="#who">Start /.test(body), "first screen: a Start button that jumps to the name list");
ok(!/division|whole event|player agent|scope/i.test(page), "page: no division step or wording, no player agents, no scope");
ok(!["Derrick Finnegan", "Megan Seibert", "Greg Potts", "Matt Kriesel", "Josh Naset", "Jacob Thomas", "Zach Thibodeau", "Ramey Harguess", "Jason Guertin"].some((n) => page.includes(n)), "page: no player agent names");
ok(eq(cfg.people.map((p) => p.name + " | " + p.title), ["Jeremy Olsen | VP of Baseball", "Luke Kress | VP of Softball"]), "page names: Jeremy Olsen, VP of Baseball; Luke Kress, VP of Softball");
ok(page.includes("'How many volunteers for this event?'") && page.includes("data: { who: S.who, events: evs,"), "the number question is for the whole event; the payload has no scope");
ok(page.includes("'Add a note'") && page.includes("nb.hidden = !a.note"), "event notes fold behind Add a note");
ok(page.includes("'$1,\\u00a0$2\\u00a0$3'"), "dates keep 'Sun, Feb 7' on one line");
ok(page.includes("'That name is in the list. Tap Change, then tap the name.'") && /<p class="ferr" id="name-err" role="alert"><\/p>/.test(body), "name problems show under the name box");
ok(!DASH.test(page), "page: no em or en dashes");
ok(!BANNED.test(page), "page: no banned words");
ok(!/\bBLS\b(?! Little League)/.test(text + JSON.stringify(cfg)), "page text never says BLS alone");
ok(!/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(page) && !/\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/.test(page), "page: no email addresses, no phone numbers");
const urls = [...page.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((x) => x[0]).filter((u) => !u.startsWith("http://www.w3.org/2000/svg"));
ok(eq([...new Set(urls)], ["https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway"]), "page: no outside requests except the gateway", urls);
ok(!/\p{Extended_Pictographic}/u.test(page), "page: no emoji");
ok(/prefers-color-scheme:dark/.test(page), "page: dark mode like the volunteer walkthrough");

// ---- routing ----
ok(vercel.redirects.some((r) => r.source === "/bls/event-volunteers" && r.destination === "/bls/event-volunteers/" && r.permanent === false), "no-slash link goes to the page");
const goCatch = vercel.redirects.find((r) => r.source.startsWith("/:path((?!fields|bls/"));
ok(goCatch && new RegExp("^/(" + goCatch.source.match(/^\/:path\((.*)\)$/)[1] + ")$").test("/bls/event-volunteers/") === false, "go.blslittleleague.org serves /bls/event-volunteers/ (not sent to the main site)");

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
