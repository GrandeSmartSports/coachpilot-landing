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
ok(M.EV_PEOPLE.length === 11 && eq(M.EV_PEOPLE.map((p) => p.name), ["Jeremy Olsen", "Derrick Finnegan", "Megan Seibert", "Greg Potts", "Matt Kriesel", "Josh Naset", "Jacob Thomas", "Luke Kress", "Zach Thibodeau", "Ramey Harguess", "Jason Guertin"]), "the 11 people from the Board page");
ok(M.EV_PEOPLE.filter((p) => p.group === "Baseball").every((p) => eq(p.sports, ["baseball"])) && M.EV_PEOPLE.filter((p) => p.group === "Softball").every((p) => eq(p.sports, ["softball"])), "baseball people see baseball, softball people see softball");
ok(eq(M.evPerson("jason-guertin").sports, ["baseball", "softball"]) && eq(M.evSports("other"), ["baseball", "softball"]), "League Player Agent and Someone else see both sports");
ok(eq(M.evEventsFor("jeremy-olsen").map((e) => e.key), ["bb-warmup", "bb-evals", "bb-makeup"]) && eq(M.evEventsFor("luke-kress").map((e) => e.key), ["sb-warmup", "sb-evals"]) && M.evEventsFor("jason-guertin").length === 5 && M.evEventsFor("nobody").length === 0, "events per person");
ok(M.evTitle(M.evPerson("jeremy-olsen")) === "VP of Baseball" && M.evTitle(M.evPerson("ramey-harguess")) === "Softball Majors player agent" && M.evTitle(M.evPerson("jason-guertin")) === "League Player Agent", "title lines");
ok(M.evTitle(M.evPerson("derrick-finnegan")) === "Tee Ball player agent" && M.evTitle(M.evPerson("greg-potts")) === "Baseball AA player agent", "Tee Ball title has no Baseball in front (its own division)");
ok(eq(M.EV_PEOPLE.map((p) => p.div || ""), ["", "Tee Ball", "Coach Pitch", "AA", "Minors (AAA)", "Majors", "Juniors and Seniors", "", "AA and Coach Pitch", "Majors", ""]), "each player agent carries the division their number is for");
ok(M.evPerson("derrick-finnegan").title === "Tee Ball player agent" && M.EV_PEOPLE.every((p) => !p.div || p.title === p.div + " player agent"), "division matches the title on the Board page");
ok(["jeremy-olsen", "luke-kress", "jason-guertin", "other"].every(M.evAsksScope) && !["greg-potts", "derrick-finnegan", "ramey-harguess", "nobody", ""].some(M.evAsksScope), "VPs, League Player Agent and Someone else are asked whole event or one division; player agents are not");
ok(M.evFor("greg-potts", "event") === "AA" && M.evFor("jeremy-olsen", "event") === "the whole event" && M.evFor("other", "division") === "one division" && M.evFor("luke-kress", "") === "" && M.evFor("luke-kress", "bogus") === "", "what a number is for");

// ---- evCheck: the whole submit check ----
const bad = (b) => M.evCheck(b).error || "";
ok(/tap your name/i.test(bad({ name: "Pat Smith", data: { events: { "bb-warmup": { count: "2" } } } })), "no name picked is refused");
ok(/tap your name/i.test(bad({ name: "Pat Smith", data: { who: "president", events: { "bb-warmup": { count: "2" } } } })), "unknown person key is refused");
ok(/enter your name/i.test(bad({ name: " P ", data: { who: "other", events: { "bb-warmup": { count: "2" } } } })), "Someone else needs a name of two letters or more");
ok(/Nothing to send/.test(bad({ data: { who: "jeremy-olsen", events: {} } })), "nothing answered is refused");
ok(/Nothing to send/.test(bad({ data: { who: "luke-kress", events: { "bb-warmup": { count: "4" } } } })), "an answer for the other sport only counts as nothing");
ok(/tap your name/i.test(bad(null)) && /tap your name/i.test(bad({})), "empty body is refused politely");
ok(/Please tap your name first\./.test(bad({ review: "event-volunteers-2027", data: {} })), "send.js probe body gets 'Please tap your name first.' (fails before any save)");
for (const typed of ["Jeremy Olsen", "  JEREMY   olsen ", "jason guertin", "Ramey Harguess"])
  ok(bad({ name: typed, data: { who: "other", events: { "bb-warmup": { count: "2" } } } }) === "That name is in the list. Tap Change, then tap the name.", `Someone else typing a listed name (${JSON.stringify(typed)}) is refused, so it cannot replace that person's answers`);
ok(!bad({ name: "Jeremy Olsen Jr", data: { who: "other", events: { "bb-warmup": { count: "2" } } } }) && !bad({ name: "Pat Olsen", data: { who: "other", events: { "bb-warmup": { count: "2" } } } }), "Someone else with a name not on the list is fine");
ok(M.evCheck({ data: { who: "jeremy-olsen", scope: "event", events: { "bb-warmup": { count: "4" } } } }).data.scope === "event" && M.evCheck({ name: "Pat Smith", data: { who: "other", scope: "division", events: { "bb-warmup": { count: "4" } } } }).data.scope === "division", "VP and Someone else: whole event or one division kept");
ok(!("scope" in M.evCheck({ data: { who: "greg-potts", scope: "event", events: { "bb-warmup": { count: "4" } } } }).data) && !("scope" in M.evCheck({ data: { who: "luke-kress", scope: "everything", events: { "sb-warmup": { count: "4" } } } }).data), "scope dropped for a player agent and when not one of the two choices");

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
ok(M.evCheck({ data: { who: "jason-guertin", events: { "sb-warmup": { note: "ask me" } } } }).data?.events?.["sb-warmup"]?.note === "ask me", "a note alone is an answer");
ok(M.evCheck({ data: { who: "jason-guertin", general: "will call", events: "nope" } }).data?.general === "will call", "events that are not an object are ignored");

// ---- a new send merges into the saved answers, event by event ----
const greg1 = M.evCheck({ data: { who: "greg-potts", general: "from the laptop", events: { "bb-warmup": { count: "3", roles: ["setup"] }, "bb-evals": { count: "4" }, "bb-makeup": { count: "2", note: "short day" } } } }).data;
const greg2 = M.evCheck({ data: { who: "greg-potts", events: { "bb-evals": { count: "6", roles: ["evaluator"] } } } }).data; // the phone, blank form
const gm = M.evMerge(greg1, greg2);
ok(eq(gm.events["bb-evals"], { count: "6", roles: ["evaluator"] }), "merge: the event in the new send replaces the saved one", gm.events["bb-evals"]);
ok(eq(gm.events["bb-warmup"], greg1.events["bb-warmup"]) && eq(gm.events["bb-makeup"], greg1.events["bb-makeup"]), "merge: events left out keep what was saved (answering one event from another phone does not wipe the rest)");
ok(eq(Object.keys(gm.events), ["bb-warmup", "bb-evals", "bb-makeup"]) && gm.general === "from the laptop" && gm.who === "greg-potts", "merge: event order kept; general note kept when the new send has none");
const gm2 = M.evMerge(gm, M.evCheck({ data: { who: "greg-potts", general: "new note", events: { "bb-makeup": { count: "0" } } } }).data);
ok(gm2.events["bb-makeup"].count === "0" && gm2.general === "new note", "merge: None takes back a number; a new general note replaces the old");
ok(eq(M.evMerge(null, greg2), greg2) && eq(M.evMerge("junk", greg2), greg2) && eq(M.evMerge({ who: "other", events: { "bb-warmup": { count: "8" } } }, greg2), greg2), "merge: nothing saved, junk, or a different person's row is not merged in");
const jm = M.evMerge({ who: "jeremy-olsen", scope: "event", general: "", events: { "sb-warmup": { count: "8" }, "bb-warmup": { count: "9", roles: ["bogus", "setup"] } } }, M.evCheck({ data: { who: "jeremy-olsen", events: { "bb-evals": { count: "2" } } } }).data);
ok(eq(Object.keys(jm.events), ["bb-warmup", "bb-evals"]) && eq(jm.events["bb-warmup"], { count: "", roles: ["setup"] }) && jm.scope === "event", "merge: saved answers are cleaned again (other sport, bad count, unknown role dropped); scope kept", jm);
ok(M.evMerge({ who: "jeremy-olsen", scope: "event", events: {} }, M.evCheck({ data: { who: "jeremy-olsen", scope: "division", events: { "bb-evals": { count: "2" } } } }).data).scope === "division", "merge: a new scope replaces the old");

// ---- the notice to website@ ----
const m1 = M.evEmail(r1.name, d1);
ok(m1.subject === "Event volunteers: Jeremy Olsen (VP of Baseball)", "notice subject", m1.subject);
ok(m1.text.split("\n")[1] === "Did not say whole event or one division", "notice: a VP who did not pick says so", m1.text.split("\n")[1]);
ok(M.evEmail("Jeremy Olsen", { ...d1, scope: "event" }).text.split("\n")[1] === "Numbers are for the whole event" && M.evEmail("Greg Potts", greg1).text.split("\n")[1] === "Numbers are for AA", "notice: what the numbers are for (whole event, or the player agent's division)");
ok(M.evEmail("Derrick Finnegan", M.evCheck({ data: { who: "derrick-finnegan", events: { "bb-warmup": { count: "2" } } } }).data).subject === "Event volunteers: Derrick Finnegan (Tee Ball player agent)", "notice: Tee Ball player agent, no Baseball in front");
ok(M.evEmail("Jeremy Olsen", { ...d1, scope: "event" }).html.includes("Numbers are for the whole event"), "notice html: what the numbers are for");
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
const T = M.evTotals([{ name: "Jeremy Olsen", data: { ...d1, scope: "event" } }, { name: "Pat Smith", data: r2.data }, { name: "c", data: null }, { name: "Greg Potts", data: greg1 }]);
ok(T["bb-warmup"].answered === 3 && T["bb-warmup"].sum_of_answers === 7 && T["bb-warmup"].roles["Station coach"] === 1 && !("volunteers" in T["bb-warmup"]), "totals: the sum is named sum_of_answers (not a head count)", T["bb-warmup"]);
ok(eq(T["bb-warmup"].by, [{ name: "Jeremy Olsen", title: "VP of Baseball", for: "the whole event", count: "4" }, { name: "Pat Smith", title: "Someone else", for: "not said", count: "None" }, { name: "Greg Potts", title: "Baseball AA player agent", for: "AA", count: "3" }]), "totals: who asked for how many, and for what", T["bb-warmup"].by);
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
ok(text.includes("Tawnie asked us to find out how many volunteers each division needs for winter warm ups and evaluations."), "why line at the top");
ok(text.includes("Volunteer sign ups are on paper plus a QR code. Daneen Galvez runs the welcome table."), "info card: paper plus QR code, Daneen runs the welcome table");
ok(text.includes("Who is answering?") && text.includes("Anything else") && /<button class="send" id="send" type="submit">Send<\/button>/.test(body), "who card, general notes, one Send");
ok(text.includes("Times to come.") && page.includes("'Someone else'"), "times to come; Someone else choice");
ok(page.includes("Thank you, ' + name.split(' ')[0]") && text.includes("To change them later, come back to this page, tap your name and send again.") && page.includes("'To change them later, come back to this page, tap Someone else, type the same name and send again.'"), "thank-you says how to come back: tap your name, or Someone else and the same typed name");
ok(/<a class="start" href="#who">Start /.test(body), "first screen: a Start button that jumps to the name list");
ok(text.includes("Your numbers are for") && text.includes("The whole event") && text.includes("One division"), "whole event or one division choice");
ok(page.includes("'How many volunteers for ' + pp.div + '?'") && page.includes("'How many volunteers for the whole event?'") && page.includes("'How many volunteers for your division?'"), "the number question says who it is for");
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
