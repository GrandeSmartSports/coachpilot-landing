// The Winter Warm Up page (go.blslittleleague.org/bls/winter-warm-up/) in a headless phone browser at 360 and 390 px,
// light and dark, offline: outside requests are blocked and the gateway is faked, so nothing is ever sent. Checks: the
// top (name, date, free, open to all, the two places with Directions and "Time to come"), headline in the first 150 px,
// no sideways scroll, the RSVP steps and their messages, the payload (run through the gateway's own wwuCheck), the
// thank-you with Register for spring only for "Not registered yet", Change my RSVP, a failed send, the saved RSVP on
// return, and the Remove your RSVP step from the email link.
// Run: node tests/bls-winter-warm-up-page.smoke.mjs
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const M = await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(fs.readFileSync(new URL("../supabase/functions/bls-gateway/rsvp.ts", import.meta.url), "utf8"))).toString("base64"));
const html = fs.readFileSync(new URL("../bls/winter-warm-up/index.html", import.meta.url));
const logo = fs.readFileSync(new URL("../bls/assets/bls-logo.png", import.meta.url));
const PORT = 8798;
const GW = "https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway";
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) { pass++; console.log("ok  ", m); } else { fail++; console.log("FAIL", m, extra === undefined ? "" : JSON.stringify(extra).slice(0, 400)); } };
const watchdog = setTimeout(() => { console.log("FAIL watchdog\n\n0 passed, 1 failed"); process.exit(1); }, 120000);
watchdog.unref?.();

const server = createServer((req, res) => {
  if (req.url.startsWith("/bls/assets/bls-logo.png")) { res.writeHead(200, { "content-type": "image/png" }); return res.end(logo); }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); res.end(html);
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const URL_ = `http://127.0.0.1:${PORT}/bls/winter-warm-up/`;
let browser;

async function setup(width, height, scheme) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1 });
  const net = { posts: [], unsubs: [], blocked: [], reply: { status: 200, body: { ok: true, emailed: false } } };
  await ctx.route("**/*", (r) => {
    const u = r.request().url();
    if (u.startsWith(`http://127.0.0.1:${PORT}/`)) return r.continue();
    const hdr = { "access-control-allow-origin": "*" };
    if (u === `${GW}?action=wwu_rsvp`) { net.posts.push(JSON.parse(r.request().postData() || "{}")); return r.fulfill({ status: net.reply.status, contentType: "application/json", headers: hdr, body: JSON.stringify(net.reply.body) }); }
    if (u.startsWith(`${GW}?action=wwu_unsub`)) { net.unsubs.push({ url: u, body: JSON.parse(r.request().postData() || "{}") }); return r.fulfill({ status: 200, contentType: "application/json", headers: hdr, body: JSON.stringify({ ok: true, removed: true }) }); }
    net.blocked.push(u); return r.abort();
  });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  return { ctx, page, net, errors };
}
const state = (page) => page.evaluate(() => {
  const vis = (e) => !!e && !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
  const t = (id) => (document.getElementById(id) || {}).textContent || "";
  return {
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    kids: [...document.querySelectorAll("#kids fieldset")].map((f) => f.querySelectorAll("input").length),
    groups: [...document.querySelectorAll("#kids fieldset:first-child .grp")].map((g) => g.textContent),
    form: vis(document.getElementById("rsvp")), done: vis(document.getElementById("done")), reg: vis(document.getElementById("reg")), rm: vis(document.getElementById("rm")),
    status: t("status"), emailErr: t("email-err"), sportErr: t("sport-err"), countErr: t("count-err"), kid2Err: t("kid-err-2"),
    sum: t("sum"), send: t("send"), rmH: t("rm-h"), rmP: t("rm-p"), rmStatus: t("rm-status"),
    email: document.getElementById("email").value,
  };
});

try {
  browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: "chrome" }));

  for (const [w, h] of [[360, 640], [390, 844]]) {
    const { ctx, page, net, errors } = await setup(w, h, "light");
    const at = `${w} px`;
    await page.goto(URL_, { waitUntil: "load" });
    const top = await page.evaluate(() => ({
      h1: document.querySelector("h1").textContent, when: document.querySelector(".when").textContent,
      pills: [...document.querySelectorAll(".pills li")].map((x) => x.textContent),
      h1y: document.querySelector("h1").getBoundingClientRect().top,
      evs: [...document.querySelectorAll(".ev")].map((a) => ({ tag: a.querySelector(".tag").textContent, place: a.querySelector("h2").textContent, lines: [...a.querySelectorAll(".addr")].map((p) => p.textContent), tbd: a.querySelector(".tbd").textContent, dir: a.querySelector(".dir").textContent, href: a.querySelector(".dir").getAttribute("href"), target: a.querySelector(".dir").target })),
      checkin: document.querySelector(".checkin").textContent, priv: document.querySelector(".priv").textContent,
      logo: document.querySelector(".logo img").naturalWidth,
    }));
    ok(top.h1 === "Winter Warm Up" && top.when === "Sat, Jan 30, 2027" && top.pills.join("|") === "Free|Open to all ages|Registered or not", `${at}: top says Winter Warm Up, Sat, Jan 30, 2027, Free, Open to all ages`, top);
    ok(top.h1y < 150, `${at}: headline inside the first 150 px (${Math.round(top.h1y)})`);
    ok(top.logo > 0, `${at}: logo loads`);
    ok(top.evs.length === 2 && top.evs[0].tag === "Baseball" && top.evs[0].place === "Allan Yorke Park Field 5" && top.evs[0].lines.join("|") === "7203 West Tapps Hwy E, Bonney Lake, WA 98391|Field 5 has its own lot at 7405 West Tapps Hwy E.", `${at}: baseball card: place, address, Field 5 lot`, top.evs[0]);
    ok(top.evs[1].tag === "Softball" && top.evs[1].place === "Donald Eismann Elementary turf" && top.evs[1].lines.join("|") === "13802 Canyon View Blvd E, Bonney Lake, WA 98391", `${at}: softball card: place, address`, top.evs[1]);
    ok(top.evs.every((e) => e.tbd === "Time to come"), `${at}: both cards say Time to come`);
    ok(top.evs[0].href === "https://www.google.com/maps/dir/?api=1&destination=7405%20West%20Tapps%20Hwy%20E%2C%20Bonney%20Lake%2C%20WA%2098391" && top.evs[1].href === "https://www.google.com/maps/dir/?api=1&destination=13802%20Canyon%20View%20Blvd%20E%2C%20Bonney%20Lake%2C%20WA%2098391" && top.evs.every((e) => e.target === "_blank"), `${at}: Directions links (Google Maps directions, new tab)`, top.evs.map((e) => e.href));
    ok(top.checkin === "Check in at the welcome table." && top.priv === "We use your email only for Winter Warm Up updates.", `${at}: welcome table line and privacy line`);
    let s = await state(page);
    ok(!s.overflow && s.kids.length === 0 && s.form && !s.done && !s.rm, `${at}: no sideways scroll, RSVP form shown, no kid lists yet`, s);

    await page.locator("#send").click();
    s = await state(page);
    ok(s.emailErr === "Please enter a valid email address." && net.posts.length === 0, `${at}: Send with nothing: email message, nothing sent`, s);
    await page.locator("#email").fill("parent@example.com");
    await page.locator("#send").click();
    s = await state(page);
    ok(s.sportErr === "Please pick a sport." && s.emailErr === "" && net.posts.length === 0, `${at}: then asks for the sport`, s);
    await page.locator('label:has(input[name="sport"][value="baseball"])').click();
    await page.locator("#send").click();
    s = await state(page);
    ok(s.countErr === "Please pick how many kids are coming." && net.posts.length === 0, `${at}: then how many kids`, s);
    await page.locator('label:has(input[name="count"][value="2"])').click();
    s = await state(page);
    ok(s.kids.join() === "9,9" && s.groups.length === 0, `${at}: 2 kids, baseball: 9 choices each (7 divisions, Challenger, Not registered yet), no group headings`, s);
    const bbChips = await page.locator("#kid-1 .chip span").allInnerTexts();
    ok(bbChips.map((x) => x.replace(/\n+/g, " ")).join("|") === "Tee Ball|Coach Pitch|AA|AAA Minors|Majors|50/70 Intermediate|Juniors|Challenger|Not registered yet or not sure", `${at}: baseball division chips`, bbChips);
    await page.locator('label:has(input[name="sport"][value="both"])').click();
    s = await state(page);
    ok(s.kids.join() === "14,14" && s.groups.join("|") === "Baseball|Softball|Other", `${at}: Both: 14 choices per kid under Baseball, Softball and Other headings`, s);
    ok(await page.locator('#kid-1 input[value="sb-aa"]').getAttribute("aria-label") === "Softball AA", `${at}: Both: chips read with their sport to a screen reader`);
    await page.locator('#kid-1 label:has(input[value="bb-aa"])').click();
    await page.locator("#send").click();
    s = await state(page);
    ok(s.kid2Err === "Please pick a division for kid 2." && net.posts.length === 0, `${at}: kid 2 with no division is caught`, s);
    await page.locator('#kid-2 label:has(input[value="unsure"])').click();
    await page.locator("#note").fill("First time for our youngest.");
    ok(!(await state(page)).overflow, `${at}: filled form, no sideways scroll`);
    await page.locator("#send").click();
    await page.waitForSelector("#done:not([hidden])");
    s = await state(page);
    const p0 = net.posts[0];
    ok(net.posts.length === 1 && JSON.stringify(p0) === JSON.stringify({ email: "parent@example.com", sport: "both", kids: ["bb-aa", "unsure"], note: "First time for our youngest.", website: "" }), `${at}: one send with email, sport, kids' divisions, note, empty spam trap`, p0);
    const chk = M.wwuCheck(p0);
    ok(!chk.error && chk.kids.length === 2, `${at}: the gateway's own check accepts the page's payload`, chk);
    ok(s.done && !s.form && s.sum === "Your RSVP: Baseball and Softball, 2 kids: Baseball AA, Not registered yet or not sure", `${at}: thank-you with the RSVP summary`, s);
    ok(await page.locator("#done p").first().innerText() === "Thanks for your RSVP. We will email you the time once it is set.", `${at}: thank-you says we will email the time`);
    const reg = await page.evaluate(() => { const a = document.getElementById("regbtn"); return { text: a.textContent, href: a.getAttribute("href"), target: a.target }; });
    ok(s.reg && reg.text === "Register for spring" && reg.href === "https://registration.bluesombrero.com/50558/available-programs" && reg.target === "_blank", `${at}: Register for spring shown (a kid is not registered yet), goes to the program picker`, reg);
    ok(!s.overflow, `${at}: thank-you, no sideways scroll`);

    await page.locator("#again").click();
    s = await state(page);
    ok(s.form && !s.done && s.send === "Update my RSVP" && s.email === "parent@example.com" && (await page.locator('#kid-1 input[value="bb-aa"]').isChecked()), `${at}: Change my RSVP brings the form back filled in`, s);
    await page.locator('label:has(input[name="sport"][value="baseball"])').click();
    s = await state(page);
    ok(s.kids.join() === "9,9" && (await page.locator('#kid-1 input[value="bb-aa"]').isChecked()) && (await page.locator('#kid-2 input[value="unsure"]').isChecked()), `${at}: switching to Baseball keeps the picks that still fit`, s);
    await page.locator('#kid-2 label:has(input[value="bb-tee"])').click();
    await page.locator("#send").click();
    await page.waitForSelector("#done:not([hidden])");
    s = await state(page);
    ok(net.posts.length === 2 && net.posts[1].kids.join() === "bb-aa,bb-tee" && !s.reg && s.sum === "Your RSVP: Baseball, 2 kids: AA, Tee Ball", `${at}: update sent; no Register button when every kid has a division`, s);

    await page.locator("#again").click();
    net.reply = { status: 429, body: { error: "Too many RSVPs from here. Please try again in an hour." } };
    await page.locator("#send").click();
    await page.waitForFunction(() => document.getElementById("status").textContent !== "");
    s = await state(page);
    ok(s.form && !s.done && s.status === "Too many RSVPs from here. Please try again in an hour." && s.send === "Update my RSVP", `${at}: a refused send shows the gateway's message and keeps the form`, s);
    net.reply = { status: 200, body: { ok: true } };

    await page.reload({ waitUntil: "load" });
    s = await state(page);
    ok(s.email === "parent@example.com" && s.kids.join() === "9,9" && s.send === "Update my RSVP", `${at}: coming back, the last RSVP is filled in`, s);

    await page.goto(URL_ + "?remove=tok0000000000000001", { waitUntil: "load" });
    s = await state(page);
    ok(s.rm && !s.form && s.rmH === "Remove your RSVP?" && net.unsubs.length === 0, `${at}: email remove link opens "Remove your RSVP?" and removes nothing yet`, s);
    const rmBox = await page.evaluate(() => { const r = document.getElementById("rm-go").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
    ok(rmBox.top > 52 && rmBox.bottom < rmBox.h, `${at}: the Remove button is on the first screen`, rmBox);
    await page.locator("#rm-go").click();
    await page.waitForFunction(() => document.getElementById("rm-h").textContent !== "Remove your RSVP?");
    s = await state(page);
    ok(net.unsubs.length === 1 && net.unsubs[0].url === `${GW}?action=wwu_unsub&t=tok0000000000000001` && net.unsubs[0].body.t === "tok0000000000000001", `${at}: Remove my RSVP posts the token once`, net.unsubs);
    ok(s.rmP === "Your RSVP and email have been removed." && !(await page.evaluate(() => localStorage.getItem("bls-wwu-2027"))), `${at}: removed message, saved RSVP cleared on this phone`, s);
    ok(new URL(page.url()).search === "", `${at}: token taken out of the address bar`);

    ok(net.blocked.length === 0, `${at}: no outside requests (fonts, trackers)`, net.blocked);
    ok(errors.length === 0, `${at}: no page errors`, errors);
    await ctx.close();
  }

  // dark
  for (const w of [360, 390]) {
    const { ctx, page, errors } = await setup(w, 800, "dark");
    await page.goto(URL_, { waitUntil: "load" });
    const look = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, card: getComputedStyle(document.querySelector(".ev")).backgroundColor, ink: getComputedStyle(document.querySelector(".ev h2")).color, overflow: document.documentElement.scrollWidth > window.innerWidth }));
    ok(look.bg === "rgb(13, 19, 29)" && look.card === "rgb(24, 33, 47)" && look.ink === "rgb(232, 236, 243)" && !look.overflow, `dark ${w} px: dark page, dark cards, light text, no sideways scroll`, look);
    await page.locator('label:has(input[name="sport"][value="softball"])').click();
    await page.locator('label:has(input[name="count"][value="1"])').click();
    await page.locator('#kid-1 label:has(input[value="sb-majors"])').click();
    await page.waitForTimeout(300); // let the chip color change finish
    ok(await page.locator('#kid-1 input[value="sb-majors"]').isChecked(), `dark ${w} px: softball Majors picked`);
    const sel = await page.evaluate(() => { const s = document.querySelector('#kid-1 input[value="sb-majors"]+span'); return { bg: getComputedStyle(s).backgroundColor, fg: getComputedStyle(s).color }; });
    ok(sel.bg === "rgb(156, 188, 240)" && sel.fg === "rgb(13, 19, 29)", `dark ${w} px: a picked chip is clearly marked`, sel);
    ok(errors.length === 0, `dark ${w} px: no page errors`, errors);
    await ctx.close();
  }
} catch (e) {
  ok(false, "smoke run threw", e.message);
} finally {
  await browser?.close();
  server.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
