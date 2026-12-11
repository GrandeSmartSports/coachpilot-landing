// The event volunteer page (go.blslittleleague.org/bls/event-volunteers/) in a headless phone-size browser, offline:
// outside requests are blocked and the gateway is faked, so nothing is ever sent. Checks: the two VPs and Someone else,
// tap a VP and see only that sport's events, Someone else sees all five, count chips (tap again to clear), roles with Other, notes, the Send checks, the payload shape (run
// through the gateway's own evCheck), the thank-you, coming back with answers kept, dark mode, no sideways scroll.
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
  ok(names.join("|") === "Jeremy Olsen|Luke Kress|Someone else", "3 name choices: Jeremy Olsen, Luke Kress, Someone else", names);
  ok((await page.locator("#who-pick .pchip small").allTextContents()).join("|") === "VP of Baseball|VP of Softball", "titles: VP of Baseball, VP of Softball");
  ok(!(await page.locator("#who-pick .grp").count()) && !s.scope, "no group headings, no whole event or one division step");

  await tap('label:has(input[name="who"][value="jeremy-olsen"])');
  s = await st();
  ok(s.chosen === "Jeremy Olsen | VP of Baseball" && !s.pick && s.rest, "Jeremy picked: list folds to 'Answering as'", s);
  ok(s.events.join() === "bb-warmup,bb-evals,bb-makeup" && s.count === "0 of 3 answered", "Jeremy sees only the three baseball events", s);
  const warmRoles = await page.locator("#ev-bb-warmup .roles .chip span").allTextContents();
  const evalRoles = await page.locator("#ev-bb-evals .roles .chip span").allTextContents();
  ok(warmRoles.join("|") === M.EV_ROLES.warmup.map((x) => x[1]).join("|") && evalRoles.join("|") === M.EV_ROLES.eval.map((x) => x[1]).join("|"), "warm up and evaluation cards show their own roles");
  ok((await page.locator("#ev-bb-warmup .counts .chip span").allTextContents()).join() === "None,1,2,3,4,5,6,8,10+", "count chips (10 or more shows as 10+)");
  ok((await page.locator('#ev-bb-warmup input[value="10+"]').getAttribute("aria-label")) === "10 or more", "10+ reads as '10 or more' to a screen reader");
  ok(s.q === "How many volunteers for this event?" && (await page.locator("#events fieldset:not([hidden]) .qn").allTextContents()).every((t) => t === "How many volunteers for this event?"), "every card asks 'How many volunteers for this event?'", s);
  ok(!(await page.locator("#note-bb-warmup").isVisible()) && await page.locator("#ev-bb-warmup .addnote").isVisible(), "event notes folded behind Add a note");

  await page.locator("#send").click();
  s = await st();
  ok(s.status === "Tap a number for at least one event first." && posts.length === 0, "Send with nothing answered asks for a number, sends nothing", s.status);

  const count = (ev, v) => tap(`#ev-${ev} label:has(input[value="${v}"][name="count-${ev}"])`);
  const role = (ev, v) => tap(`#ev-${ev} label:has(input[value="${v}"][name="roles-${ev}"])`);
  await count("bb-warmup", "4");
  ok((await st()).count === "1 of 3 answered", "a number marks the event answered");
  await count("bb-warmup", "4");
  ok((await st()).count === "0 of 3 answered" && !(await page.locator('input[name="count-bb-warmup"]:checked').count()), "tapping the same number again clears it");
  await count("bb-warmup", "4"); await count("bb-evals", "10+"); await count("bb-makeup", "0");
  ok((await st()).count === "3 of 3 answered", "three numbers, three answered");
  await role("bb-warmup", "station-coach"); await role("bb-warmup", "setup");
  ok(!(await page.locator("#other-bb-warmup").isVisible()), "Other box hidden until Other is picked");
  await role("bb-warmup", "other");
  ok(await page.locator("#other-bb-warmup").isVisible(), "picking Other shows 'Which other role?'");
  await page.locator("#other-bb-warmup").fill("Bucket carrier");
  await role("bb-evals", "evaluator"); await role("bb-evals", "timer");
  await tap("#ev-bb-evals .addnote");
  ok(await page.locator("#note-bb-evals").isVisible() && !(await page.locator("#ev-bb-evals .addnote").isVisible()), "Add a note opens the notes box");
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
  ok(JSON.stringify(p.data.events["bb-warmup"]) === JSON.stringify({ count: "4", roles: ["station-coach", "setup", "other"], other: "Bucket carrier", note: "" }), "payload: warm up answer", p.data.events["bb-warmup"]);
  const c = M.evCheck(p);
  ok(!c.error && c.name === "Jeremy Olsen" && c.data.events["bb-evals"].count === "10+" && c.data.events["bb-evals"].note === "Need 2 per station" && c.data.events["bb-makeup"].count === "0" && c.data.general === "Thanks Tawnie", "the gateway check accepts the page's payload as sent", c);

  await page.reload({ waitUntil: "load" });
  s = await st();
  ok(s.chosen.startsWith("Jeremy Olsen") && s.count === "3 of 3 answered" && s.send === "Send again", "coming back: name, answers kept, button says Send again", s);
  ok(await page.locator('#ev-bb-warmup input[value="other"]').isChecked() && (await page.locator("#other-bb-warmup").inputValue()) === "Bucket carrier", "coming back: roles and Other text kept");
  ok(await page.locator("#note-bb-evals").isVisible() && (await page.locator("#note-bb-evals").inputValue()) === "Need 2 per station" && !(await page.locator("#note-bb-warmup").isVisible()), "coming back: a saved note shows open, empty ones stay folded");
  ok(s.q === "How many volunteers for this event?", "coming back: same question");

  await tap("#who-change");
  ok((await st()).pick, "Change opens the name list again");
  await tap('label:has(input[name="who"][value="luke-kress"])');
  s = await st();
  ok(s.events.join() === "sb-warmup,sb-evals" && s.chosen === "Luke Kress | VP of Softball", "Luke sees only the two softball events", s);
  ok(await page.locator("#ev-sb-evals").textContent().then((t) => t.includes("Date still being set, likely Sun,\u00a0Feb\u00a07")), "softball evaluations card says the date is still being set ('Sun, Feb 7' kept together)");
  ok(s.count === "0 of 2 answered" && s.q === "How many volunteers for this event?", "Luke: 0 of 2 answered, same question", s);
  await tap("#who-change"); await tap('label:has(input[name="who"][value="other"])');
  s = await st();
  ok(s.events.join() === "bb-warmup,sb-warmup,bb-evals,sb-evals,bb-makeup" && s.other && s.chosen.startsWith("Someone else") && s.count.endsWith("of 5 answered"), "Someone else: name box and all five events", s);
  ok(!s.scope && s.q === "How many volunteers for this event?", "Someone else: no division step, same question", s);
  await page.locator("#other-name").fill("");
  await page.locator("#send").click();
  s = await st();
  ok(s.nameErr === "Add your name first." && s.status === "" && posts.length === 1, "Someone else without a name is stopped before sending; the message is under the name box", s);
  ok(await page.evaluate(() => { const r = document.getElementById("name-err").getBoundingClientRect(); return document.activeElement.id === "other-name" && r.top >= 0 && r.bottom <= innerHeight; }), "the name box has focus and its message is on screen");
  await page.locator("#other-name").fill("  jeremy   OLSEN ");
  ok((await st()).nameErr === "", "typing clears the name message");
  await page.locator("#send").click();
  ok((await st()).nameErr === "That name is in the list. Tap Change, then tap the name." && posts.length === 1, "Someone else typing a listed name is stopped (it would replace that person's answers)");
  await page.locator("#other-name").fill("  luke kress");
  await page.locator("#send").click();
  ok((await st()).nameErr === "That name is in the list. Tap Change, then tap the name." && posts.length === 1, "Someone else typing the other VP's name is stopped too");
  await page.locator("#other-name").fill("Ramey Harguess");
  await count("sb-warmup", "2");
  reply = { status: 400, body: { error: "Please enter your name first." } };
  await page.locator("#send").click();
  await page.waitForFunction(() => document.getElementById("status").textContent && !document.getElementById("send").disabled);
  s = await st();
  ok(s.status === "Please enter your name first." && !s.done, "a gateway refusal shows its message and keeps the answers", s);
  reply = { status: 200, body: { ok: true } };
  await page.locator("#send").click();
  await page.waitForSelector("#done:not([hidden])");
  const last = posts[posts.length - 1];
  ok((await st()).done === "Thank you, Ramey." && last.name === "Ramey Harguess" && last.data.who === "other" && !("scope" in last.data), "Someone else (Ramey) sends with the typed name", last);
  ok(M.evCheck(last).name === "Ramey Harguess" && !M.evCheck(last).error, "the gateway check accepts Ramey's payload");
  ok((await page.locator("#done-again").textContent()) === "To change them later, come back to this page, tap Someone else, type the same name and send again.", "thank-you for Someone else: type the same name");
  await tap("#again");
  ok((await st()).rest && !(await st()).done, "Change my answers opens the form again");

  // Small phone (360 x 640): a first-screen action, names on one line, cards about a screen tall, numbers in two rows.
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
  for (const who of ["jeremy-olsen", "other"]) {
    await sp.evaluate(() => { if (!document.getElementById("who-chosen").hidden) document.getElementById("who-change").click(); });
    await sp.locator(`label:has(input[name="who"][value="${who}"])`).click();
    const m = await sp.evaluate(() => { const fs = [...document.querySelectorAll("#events fieldset")].filter((f) => !f.hidden);
      return { h: fs.map((f) => Math.round(f.getBoundingClientRect().height)), rows: fs.map((f) => new Set([...f.querySelectorAll(".counts .chip")].map((c) => Math.round(c.getBoundingClientRect().top))).size),
        minChip: Math.min(...fs.flatMap((f) => [...f.querySelectorAll(".chip")].map((c) => c.getBoundingClientRect().height))), overflow: document.documentElement.scrollWidth > innerWidth }; });
    ok(Math.max(...m.h) <= 660 && m.rows.every((r) => r === 2) && m.minChip >= 44 && !m.overflow, `360: ${who} cards ${m.h.join(", ")} px, numbers in 2 rows, every chip 44 px or taller`, m);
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
