// The event volunteer page (go.blslittleleague.org/bls/event-volunteers/) in a headless phone-size browser, offline:
// outside requests are blocked and the gateway is faked, so nothing is ever sent. Checks: Jeremy, Luke, Ramey and Someone
// else; a VP sees only that sport's events, Ramey and Someone else see all five; each card's four questions (ask style, coaches,
// table and admin help, notes; tap again to clear), no roles; the Send checks, the payload shape (run through the gateway's
// own evCheck), the thank-you, coming back with answers kept, dark mode, no sideways scroll.
// Run: node tests/bls-event-volunteers-page.smoke.mjs
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const M = await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(fs.readFileSync(new URL("../supabase/functions/bls-gateway/event-volunteers.ts", import.meta.url), "utf8"))).toString("base64"));
const html = fs.readFileSync(new URL("../bls/event-volunteers/index.html", import.meta.url));
const logo = fs.readFileSync(new URL("../bls/assets/bls-logo.png", import.meta.url));
const PORT = 8797;
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) { pass++; console.log("ok  ", m); } else { fail++; console.log("FAIL", m, extra === undefined ? "" : JSON.stringify(extra).slice(0, 400)); } };
const watchdog = setTimeout(() => { console.log("FAIL watchdog\n\n0 passed, 1 failed"); process.exit(1); }, 90000);
watchdog.unref?.();

const server = createServer((req, res) => {
  if (req.url.startsWith("/bls/assets/bls-logo.png")) { res.writeHead(200, { "content-type": "image/png" }); return res.end(logo); }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); res.end(html);
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
let browser;
try {
  browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: "chrome" }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const posts = []; let reply = { status: 200, body: { ok: true, emailed: true } }; const blocked = [];
  await ctx.route("**/*", (r) => {
    const u = r.request().url();
    if (u.startsWith(`http://127.0.0.1:${PORT}/`)) return r.continue();
    if (u.startsWith("https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway?action=review_submit")) {
      posts.push(JSON.parse(r.request().postData() || "{}"));
      return r.fulfill({ status: reply.status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(reply.body) });
    }
    blocked.push(u); return r.abort();
  });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const URL_ = `http://127.0.0.1:${PORT}/bls/event-volunteers/`;
  await page.goto(URL_, { waitUntil: "load" });
  const st = () => page.evaluate(() => {
    const vis = (e) => !!e && !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
    return {
      events: [...document.querySelectorAll("#events fieldset")].filter(vis).map((f) => f.id.replace("ev-", "")),
      sched: document.querySelectorAll("#sched li").length, count: document.getElementById("count").textContent,
      pick: vis(document.getElementById("who-pick")), chosen: vis(document.getElementById("who-chosen")) ? document.getElementById("who-name").textContent + " | " + document.getElementById("who-title").textContent : "",
      rest: vis(document.getElementById("rest")), other: vis(document.getElementById("other-box")), status: document.getElementById("status").textContent,
      done: vis(document.getElementById("done")) ? document.getElementById("done-h").textContent : "", send: document.getElementById("send").textContent,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      scope: !!document.getElementById("scope-box") || !!document.querySelector('input[name="scope"]'), q: (document.querySelector("#events fieldset:not([hidden]) .qn") || {}).textContent || "",
      nameErr: document.getElementById("name-err").textContent,
    };
  });
  const tap = (sel) => page.locator(sel).click();

  let s = await st();
  ok(s.sched === 5 && s.events.length === 0 && s.pick && !s.rest && s.count === "", "first view: the five events listed, name picker, no event cards yet", s);
  ok(!s.overflow, "no sideways scroll at 390 px");
  const names = await page.locator("#who-pick .pchip b").allTextContents();
  ok(names.join("|") === "Jeremy Olsen|Luke Kress|Ramey Harguess|Someone else", "4 name choices: Jeremy Olsen, Luke Kress, Ramey Harguess, Someone else", names);
  ok((await page.locator("#who-pick .pchip small").allTextContents()).join("|") === "VP of Baseball|VP of Softball|President", "titles: VP of Baseball, VP of Softball, President");
  const grid = await page.evaluate(() => [...document.querySelectorAll("#who-pick .pchip")].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
  ok(grid[0][1] === grid[1][1] && grid[2][1] === grid[3][1] && grid[2][1] > grid[0][1] && grid[0][0] === grid[2][0], "names in two rows of two at 390 px", grid);
  ok(!(await page.locator("#who-pick .grp").count()) && !s.scope, "no group headings, no whole event or one division step");

  await tap('label:has(input[name="who"][value="jeremy-olsen"])');
  s = await st();
  ok(s.chosen === "Jeremy Olsen | VP of Baseball" && !s.pick && s.rest, "Jeremy picked: list folds to 'Answering as'", s);
  ok(s.events.join() === "bb-warmup,bb-evals,bb-makeup" && s.count === "0 of 3 answered", "Jeremy sees only the three baseball events", s);
  const qs = await page.locator("#ev-bb-warmup .q").evaluateAll((es) => es.map((e) => e.firstChild.textContent));
  ok(qs.join("|") === "How do you want to ask for help?|Coaches|Table and admin help|Anything the league should know?", "each card asks four things, in order", qs);
  ok((await page.locator("#ev-bb-warmup .q .hint").allTextContents()).join("|") === "How many do you think you need?|Running the table, paperwork, keeping groups moving. Check-in is Daneen's welcome table.", "coaches and table hints");
  ok((await page.locator("#ev-bb-warmup .asks .chip span").allTextContents()).join("|") === "Specific positions|General sign up", "ask style chips: Specific positions, General sign up");
  for (const q of ["coaches", "table"]) {
    ok((await page.locator(`#ev-bb-warmup input[name="${q}-bb-warmup"]`).evaluateAll((es) => es.map((e) => e.nextSibling.textContent))).join() === "None,1,2,3,4,5,6,8,10+", `${q} chips: None, 1 to 6, 8, 10+`);
    ok((await page.locator(`#ev-bb-warmup input[name="${q}-bb-warmup"][value="10+"]`).getAttribute("aria-label")) === "10 or more", `${q}: 10+ reads as '10 or more' to a screen reader`);
  }
  ok(await page.locator("#note-bb-warmup").isVisible() && (await page.locator('label[for="note-bb-warmup"]').textContent()) === "Anything the league should know?", "notes box open on every card, labeled");
  ok(!(await page.locator('#events input[type="checkbox"]').count()) && !(await page.locator("#events .roles, #events .addnote, #events .otherrole").count()), "no roles chips, no Other role box, no Add a note fold");
  ok(await page.evaluate(() => !/roles|not sure|suggest|guide/i.test(document.getElementById("events").textContent)), "cards: no roles, guide, not sure or suggested numbers");

  await page.locator("#send").click();
  s = await st();
  ok(s.status === "Tap an answer for at least one event first." && posts.length === 0, "Send with nothing answered asks for an answer, sends nothing", s.status);

  const pick = (ev, q, v) => tap(`#ev-${ev} label:has(input[value="${v}"][name="${q}-${ev}"])`);
  await pick("bb-warmup", "ask", "positions");
  ok((await st()).count === "0 of 3 answered", "one tap does not mark the event answered");
  await pick("bb-warmup", "coaches", "4"); await pick("bb-warmup", "table", "2");
  ok((await st()).count === "1 of 3 answered", "all three taps mark the event answered");
  await pick("bb-warmup", "coaches", "4");
  ok((await st()).count === "0 of 3 answered" && !(await page.locator('input[name="coaches-bb-warmup"]:checked').count()), "tapping the same number again clears it");
  await pick("bb-warmup", "ask", "positions");
  ok(!(await page.locator('input[name="ask-bb-warmup"]:checked').count()), "tapping the same ask style again clears it");
  await pick("bb-warmup", "ask", "general"); await pick("bb-warmup", "ask", "positions");
  ok(await page.locator('input[name="ask-bb-warmup"][value="positions"]').isChecked() && !(await page.locator('input[name="ask-bb-warmup"][value="general"]').isChecked()), "ask style is one or the other");
  await pick("bb-warmup", "coaches", "4");
  await pick("bb-evals", "ask", "general"); await pick("bb-evals", "coaches", "10+"); await pick("bb-evals", "table", "3");
  await pick("bb-makeup", "coaches", "0");
  ok((await st()).count === "2 of 3 answered", "two events fully answered, the makeup only partly", await st());
  await page.locator("#note-bb-evals").fill("Need 2 per station");
  await page.locator("#general").fill("Thanks Tawnie");
  await page.locator("#send").click();
  await page.waitForSelector("#done:not([hidden])");
  s = await st();
  ok(s.done === "Thank you, Jeremy." && posts.length === 1, "Send shows the thank-you", s);
  const p = posts[0];
  ok(p.review === "event-volunteers-2027" && p.name === "Jeremy Olsen" && p.website === "" && p.data.who === "jeremy-olsen" && !("scope" in p.data), "payload: review key, name, empty spam trap, who, no scope", p);
  ok((await page.locator("#done-again").textContent()) === "To change them later, come back to this page, tap your name and send again.", "thank-you: tap your name to change answers");
  ok(JSON.stringify(Object.keys(p.data.events)) === JSON.stringify(["bb-warmup", "bb-evals", "bb-makeup"]), "payload: only the baseball events", p.data.events);
  ok(JSON.stringify(p.data.events["bb-warmup"]) === JSON.stringify({ ask: "positions", coaches: "4", table: "2", note: "" }), "payload: warm up answer is ask style, coaches, table, note", p.data.events["bb-warmup"]);
  ok(JSON.stringify(p.data.events["bb-makeup"]) === JSON.stringify({ ask: "", coaches: "0", table: "", note: "" }), "payload: a partly answered event is still sent", p.data.events["bb-makeup"]);
  const c = M.evCheck(p);
  ok(!c.error && c.name === "Jeremy Olsen" && JSON.stringify(c.data.events["bb-evals"]) === JSON.stringify({ ask: "general", coaches: "10+", table: "3", note: "Need 2 per station" }) && c.data.events["bb-makeup"].coaches === "0" && c.data.general === "Thanks Tawnie", "the gateway check accepts the page's payload as sent", c);

  await page.reload({ waitUntil: "load" });
  s = await st();
  ok(s.chosen.startsWith("Jeremy Olsen") && s.count === "2 of 3 answered" && s.send === "Send again", "coming back: name, answers kept, button says Send again", s);
  ok(await page.locator('#ev-bb-warmup input[name="ask-bb-warmup"][value="positions"]').isChecked() && await page.locator('#ev-bb-evals input[name="table-bb-evals"][value="3"]').isChecked() && (await page.locator("#note-bb-evals").inputValue()) === "Need 2 per station", "coming back: taps and notes kept");
  await pick("bb-warmup", "table", "2");
  ok(!(await page.locator('input[name="table-bb-warmup"]:checked').count()), "coming back: a saved pick still clears on a second tap");
  await pick("bb-warmup", "table", "2");

  await tap("#who-change");
  ok((await st()).pick, "Change opens the name list again");
  await tap('label:has(input[name="who"][value="luke-kress"])');
  s = await st();
  ok(s.events.join() === "sb-warmup,sb-evals" && s.chosen === "Luke Kress | VP of Softball", "Luke sees only the two softball events", s);
  ok(await page.locator("#ev-sb-evals").textContent().then((t) => t.includes("Date still being set, likely Sun, Feb 7")), "softball evaluations card says the date is still being set ('Sun, Feb 7' kept together)");
  ok(s.count === "0 of 2 answered", "Luke: 0 of 2 answered", s);
  await tap("#who-change"); await tap('label:has(input[name="who"][value="ramey-harguess"])');
  s = await st();
  ok(s.events.join() === "bb-warmup,sb-warmup,bb-evals,sb-evals,bb-makeup" && s.chosen === "Ramey Harguess | President" && !s.other && s.count.endsWith("of 5 answered"), "Ramey: all five events, no name box", s);
  await tap("#who-change"); await tap('label:has(input[name="who"][value="other"])');
  s = await st();
  ok(s.events.join() === "bb-warmup,sb-warmup,bb-evals,sb-evals,bb-makeup" && s.other && s.chosen.startsWith("Someone else") && s.count.endsWith("of 5 answered"), "Someone else: name box and all five events", s);
  await page.locator("#other-name").fill("");
  await page.locator("#send").click();
  s = await st();
  ok(s.nameErr === "Add your name first." && s.status === "" && posts.length === 1, "Someone else without a name is stopped before sending; the message is under the name box", s);
  ok(await page.evaluate(() => { const r = document.getElementById("name-err").getBoundingClientRect(); return document.activeElement.id === "other-name" && r.top >= 0 && r.bottom <= innerHeight; }), "the name box has focus and its message is on screen");
  await page.locator("#other-name").fill("  jeremy   OLSEN ");
  ok((await st()).nameErr === "", "typing clears the name message");
  for (const typed of ["  jeremy   OLSEN ", "  luke kress", "Ramey Harguess"]) {
    await page.locator("#other-name").fill(typed);
    await page.locator("#send").click();
    ok((await st()).nameErr === "That name is in the list. Tap Change, then tap the name." && posts.length === 1, `Someone else typing a listed name (${typed.trim()}) is stopped (it would replace that person's answers)`);
  }
  await page.locator("#other-name").fill("Pat Smith");
  await pick("sb-warmup", "coaches", "2");
  reply = { status: 400, body: { error: "Please enter your name first." } };
  await page.locator("#send").click();
  await page.waitForFunction(() => document.getElementById("status").textContent && !document.getElementById("send").disabled);
  s = await st();
  ok(s.status === "Please enter your name first." && !s.done, "a gateway refusal shows its message and keeps the answers", s);
  reply = { status: 200, body: { ok: true } };
  await page.locator("#send").click();
  await page.waitForSelector("#done:not([hidden])");
  let last = posts[posts.length - 1];
  ok((await st()).done === "Thank you, Pat." && last.name === "Pat Smith" && last.data.who === "other" && JSON.stringify(last.data.events["sb-warmup"]) === JSON.stringify({ ask: "", coaches: "2", table: "", note: "" }), "Someone else (Pat) sends with the typed name", last);
  ok(M.evCheck(last).name === "Pat Smith" && !M.evCheck(last).error, "the gateway check accepts Someone else's payload");
  ok((await page.locator("#done-again").textContent()) === "To change them later, come back to this page, tap Someone else, type the same name and send again.", "thank-you for Someone else: type the same name");
  await tap("#again");
  ok((await st()).rest && !(await st()).done, "Change my answers opens the form again");
  await tap("#who-change"); await tap('label:has(input[name="who"][value="ramey-harguess"])');
  await pick("bb-makeup", "table", "1"); await page.locator("#note-sb-evals").fill("Ask Luke first");
  await page.locator("#send").click();
  await page.waitForSelector("#done:not([hidden])");
  last = posts[posts.length - 1];
  ok((await st()).done === "Thank you, Ramey." && last.name === "Ramey Harguess" && last.data.who === "ramey-harguess" && M.evCheck(last).name === "Ramey Harguess" && Object.keys(M.evCheck(last).data.events).length >= 3, "Ramey sends as herself, answers from both sports accepted by the gateway check", last);
  await tap("#again");

  // Small phone (360 x 640): a first-screen action, names on one line, cards a little over a screen tall, numbers in two rows.
  const small = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await small.route("**/*", (r) => r.request().url().startsWith(`http://127.0.0.1:${PORT}/`) ? r.continue() : r.abort());
  const sp = await small.newPage();
  await sp.goto(URL_, { waitUntil: "load" });
  const first = await sp.evaluate(() => { const b = document.querySelector(".start").getBoundingClientRect();
    return { start: b.bottom <= innerHeight && b.top >= 0, href: document.querySelector(".start").getAttribute("href"),
      tallNames: [...document.querySelectorAll("#who-pick .pchip b")].filter((e) => e.getBoundingClientRect().height > 24).map((e) => e.textContent),
      tbd: [...document.querySelectorAll(".sched .tbd")].map((e) => Math.round(e.getBoundingClientRect().height)) }; });
  ok(first.start && first.href === "#who", "360 x 640: Start button on the first screen, jumps to the names", first);
  ok(first.tallNames.length === 0, "360: every name fits on one line", first.tallNames);
  ok(first.tbd.length === 1 && first.tbd[0] <= 24, "360: 'Date still being set, likely Sun, Feb 7' on one line", first.tbd);
  for (const who of ["jeremy-olsen", "ramey-harguess", "other"]) {
    await sp.evaluate(() => { if (!document.getElementById("who-chosen").hidden) document.getElementById("who-change").click(); });
    await sp.locator(`label:has(input[name="who"][value="${who}"])`).click();
    const m = await sp.evaluate(() => { const fs = [...document.querySelectorAll("#events fieldset")].filter((f) => !f.hidden);
      return { h: fs.map((f) => Math.round(f.getBoundingClientRect().height)), rows: fs.flatMap((f) => [...f.querySelectorAll(".counts")].map((g) => new Set([...g.querySelectorAll(".chip")].map((c) => Math.round(c.getBoundingClientRect().top))).size)),
        asks: fs.map((f) => Math.round(f.querySelector(".asks").getBoundingClientRect().height)),
        minChip: Math.min(...fs.flatMap((f) => [...f.querySelectorAll(".chip")].map((c) => c.getBoundingClientRect().height))), overflow: document.documentElement.scrollWidth > innerWidth }; });
    ok(Math.max(...m.h) <= 720 && m.rows.length === m.h.length * 2 && m.rows.every((r) => r === 2) && m.asks.every((h) => h <= 50) && m.minChip >= 44 && !m.overflow, `360: ${who} cards ${m.h.join(", ")} px (four questions), each number row in 2 lines, ask chips on one line, every chip 44 px or taller`, m);
  }
  await small.close();

  const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  await dark.route("**/*", (r) => r.request().url().startsWith(`http://127.0.0.1:${PORT}/`) ? r.continue() : r.abort());
  const dp = await dark.newPage();
  await dp.goto(URL_, { waitUntil: "load" });
  const bg = await dp.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(bg === "rgb(13, 19, 29)", "dark mode uses the league dark ground", bg);
  await dark.close();

  ok(blocked.length === 0, "no outside requests", blocked);
  ok(errors.length === 0, "no page errors", errors);
} catch (e) {
  ok(false, "smoke run threw", String(e && e.message || e));
} finally {
  await browser?.close(); server.close();
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
