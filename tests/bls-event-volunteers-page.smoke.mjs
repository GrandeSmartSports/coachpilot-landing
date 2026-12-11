// The event volunteer page (go.blslittleleague.org/bls/event-volunteers/) in a headless phone-size browser, offline:
// outside requests are blocked and the gateway is faked, so nothing is ever sent. Checks: tap a name and see only that
// sport's events, count chips (tap again to clear), roles with Other, notes, the Send checks, the payload shape (run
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
    };
  });
  const tap = (sel) => page.locator(sel).click();

  let s = await st();
  ok(s.sched === 5 && s.events.length === 0 && s.pick && !s.rest && s.count === "", "first view: the five events listed, name picker, no event cards yet", s);
  ok(!s.overflow, "no sideways scroll at 390 px");
  const names = await page.locator("#who-pick .pchip b").allTextContents();
  ok(names.length === 12 && names[0] === "Jeremy Olsen" && names[11] === "Someone else", "12 name choices: 11 people plus Someone else", names);
  ok((await page.locator("#who-pick .grp").allTextContents()).join() === "Baseball,Softball,League", "grouped Baseball, Softball, League");

  await tap('label:has(input[name="who"][value="jeremy-olsen"])');
  s = await st();
  ok(s.chosen === "Jeremy Olsen | VP of Baseball" && !s.pick && s.rest, "Jeremy picked: list folds to 'Answering as'", s);
  ok(s.events.join() === "bb-warmup,bb-evals,bb-makeup" && s.count === "0 of 3 answered", "Jeremy sees only the three baseball events", s);
  const warmRoles = await page.locator("#ev-bb-warmup .roles .chip span").allTextContents();
  const evalRoles = await page.locator("#ev-bb-evals .roles .chip span").allTextContents();
  ok(warmRoles.join("|") === M.EV_ROLES.warmup.map((x) => x[1]).join("|") && evalRoles.join("|") === M.EV_ROLES.eval.map((x) => x[1]).join("|"), "warm up and evaluation cards show their own roles");
  ok((await page.locator("#ev-bb-warmup .counts .chip span").allTextContents()).join() === "None,1,2,3,4,5,6,8,10 or more", "count chips");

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
  await page.locator("#note-bb-evals").fill("Need 2 per station");
  await page.locator("#general").fill("Thanks Tawnie");
  await page.locator("#send").click();
  await page.waitForSelector("#done:not([hidden])");
  s = await st();
  ok(s.done === "Thank you, Jeremy." && posts.length === 1, "Send shows the thank-you", s);
  const p = posts[0];
  ok(p.review === "event-volunteers-2027" && p.name === "Jeremy Olsen" && p.website === "" && p.data.who === "jeremy-olsen", "payload: review key, name, empty spam trap, who", p);
  ok(JSON.stringify(Object.keys(p.data.events)) === JSON.stringify(["bb-warmup", "bb-evals", "bb-makeup"]), "payload: only the baseball events", p.data.events);
  ok(JSON.stringify(p.data.events["bb-warmup"]) === JSON.stringify({ count: "4", roles: ["station-coach", "setup", "other"], other: "Bucket carrier", note: "" }), "payload: warm up answer", p.data.events["bb-warmup"]);
  const c = M.evCheck(p);
  ok(!c.error && c.name === "Jeremy Olsen" && c.data.events["bb-evals"].count === "10+" && c.data.events["bb-evals"].note === "Need 2 per station" && c.data.events["bb-makeup"].count === "0" && c.data.general === "Thanks Tawnie", "the gateway check accepts the page's payload as sent", c);

  await page.reload({ waitUntil: "load" });
  s = await st();
  ok(s.chosen.startsWith("Jeremy Olsen") && s.count === "3 of 3 answered" && s.send === "Send again", "coming back: name, answers kept, button says Send again", s);
  ok(await page.locator('#ev-bb-warmup input[value="other"]').isChecked() && (await page.locator("#other-bb-warmup").inputValue()) === "Bucket carrier", "coming back: roles and Other text kept");

  await tap("#who-change");
  ok((await st()).pick, "Change opens the name list again");
  await tap('label:has(input[name="who"][value="luke-kress"])');
  s = await st();
  ok(s.events.join() === "sb-warmup,sb-evals" && s.chosen === "Luke Kress | VP of Softball", "Luke sees only the two softball events", s);
  ok(await page.locator("#ev-sb-evals").innerText().then((t) => /Date still being set, likely Sun, Feb 7/.test(t)), "softball evaluations card says the date is still being set");
  await tap("#who-change"); await tap('label:has(input[name="who"][value="jason-guertin"])');
  ok((await st()).events.length === 5, "League Player Agent sees all five events");
  await tap("#who-change"); await tap('label:has(input[name="who"][value="other"])');
  s = await st();
  ok(s.events.length === 5 && s.other && s.chosen.startsWith("Someone else"), "Someone else: name box and all five events", s);
  await page.locator("#other-name").fill("");
  await page.locator("#send").click();
  ok((await st()).status === "Add your name first." && posts.length === 1, "Someone else without a name is stopped before sending");
  await page.locator("#other-name").fill("Pat Smith");
  await count("sb-warmup", "2");
  reply = { status: 400, body: { error: "Please enter your name first." } };
  await page.locator("#send").click();
  await page.waitForFunction(() => document.getElementById("status").textContent && !document.getElementById("send").disabled);
  s = await st();
  ok(s.status === "Please enter your name first." && !s.done, "a gateway refusal shows its message and keeps the answers", s);
  reply = { status: 200, body: { ok: true } };
  await page.locator("#send").click();
  await page.waitForSelector("#done:not([hidden])");
  ok((await st()).done === "Thank you, Pat." && posts[posts.length - 1].name === "Pat Smith" && posts[posts.length - 1].data.who === "other", "Someone else sends with the typed name");
  await tap("#again");
  ok((await st()).rest && !(await st()).done, "Change my answers opens the form again");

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
