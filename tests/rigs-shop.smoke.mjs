// The shop: the first screen, in a real browser at phone width.
// Run: node tests/rigs-shop.smoke.mjs
//
// What this guards: the bare address opens in Coach's garage. The painting
// fills the whole screen (scaled to cover, at 390x844 and 430x932) and the
// page never scrolls. Four equal cards stand in the middle band (Gear,
// Seasons, Catches, Crew) with their ways in and one live line each. A sheet
// rides the foot: shut, the hot trip and a handle; pulled up (a tap, the
// keyboard, a mouse drag, a real touch swipe) it adds the next season, the
// gear for it and one thing to learn. A sky change swaps the picture and
// leaves the cards standing. The welcome note after joining covers neither
// the cards nor the sheet. It still stands when shop.js, homeart.js or the
// forecast is missing. (Offline is held by tests/rigs-offline.smoke.mjs.)
// Nothing here reaches a real server (the weather is faked, the crew is
// stubbed).
import { chromium } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./helpers/rigs-server.mjs";
import { SKIES, fake } from "./helpers/rigs-look-kit.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8881;
let pass = 0, fail = 0;
const ok = (c, m, extra) => {
  if (c) { pass++; console.log("ok  ", m); }
  else { fail++; console.log("FAIL", m, extra === undefined ? "" : String(typeof extra === "string" ? extra : JSON.stringify(extra)).slice(0, 700)); }
};
const watchdog = setTimeout(() => { console.log("FAIL watchdog\n\n" + pass + " passed, " + (fail + 1) + " failed"); process.exit(1); }, 300000);
watchdog.unref?.();

// 2026-11-27, noon: steelhead opens Dec 1, so the Seasons and Gear lines have words.
const NOW = new Date("2026-11-27T12:00:00-08:00");
const PICS = { night: "shop-night", firstLight: "shop-night", dusk: "shop-night", dawn: "shop-golden", golden: "shop-golden", bright: "shop-bright", overcast: "shop-rain", rain: "shop-rain" };
const WANT = [["gear", "Gear", "#/gear"], ["seasons", "Seasons", "#/learn/guides/year"], ["catches", "Catches", "#/catches"], ["crew", "Crew", "#/crew"]];

const server = await startServer(ROOT, PORT);
const base = `http://127.0.0.1:${PORT}/rigs/`;
let browser;
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 390, height: 844 }, timezoneId: "America/Los_Angeles", serviceWorkers: "block", hasTouch: !!o.touch });
  if (!o.noFake) await fake(ctx, { now: NOW });
  if (o.init) await ctx.addInitScript(o.init);
  for (const re of o.abort || []) await ctx.route(re, (r) => r.abort());
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + (o.hash || "#/"), { waitUntil: "load" });
  if (!o.elsewhere) await page.waitForSelector('[data-view="shop"] [data-home-card]');
  return { ctx, page, errors };
}
// one sky at a time: the engine answers with the sky we name, and a change of address redraws under it
async function sky(page, id) {
  await page.evaluate((i) => {
    const p = RIG.sky.palettes[i];
    RIG.sky.resolve = () => ({ id: i, forced: false, p, skyName: p.name });
    location.hash = "#/learn"; location.hash = "#/";
  }, id);
  await page.waitForFunction((i) => document.documentElement.getAttribute("data-sky") === i, id);
  await page.waitForSelector('[data-view="shop"] [data-home-card]');
}
const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; }, sel);
const cardRects = (page) => page.evaluate(() => [...document.querySelectorAll("[data-home-card]")].map((e) => { const b = e.getBoundingClientRect(); return { id: e.dataset.homeCard, href: e.getAttribute("href"), x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; }));
const shown = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((e) => getComputedStyle(e).visibility !== "hidden" && e.getBoundingClientRect().height > 0), sel);
const hit = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
const wait = (page, ms) => page.waitForTimeout(ms);
const isOpen = (page) => page.evaluate(() => document.querySelector("[data-sheet]").getAttribute("data-open"));

try {
  browser = await chromium.launch();

  // ---- the picture, the cards, the page that never scrolls, at two phone sizes ----
  for (const [vw, vh] of [[390, 844], [430, 932]]) {
    const { ctx, page, errors } = await open({ viewport: { width: vw, height: vh } });
    const tag = vw + "x" + vh;
    await wait(page, 400);
    const pic = await page.evaluate(() => { const e = document.querySelector(".shop-pic"), b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: b.left, y: b.top, r: b.right, b: b.bottom, size: cs.backgroundSize, img: cs.backgroundImage }; });
    ok(pic.x <= 0 && pic.y <= 0 && pic.r >= vw && pic.b >= vh && pic.size === "cover" && /shop-[a-z]+\.webp/.test(pic.img), tag + ": the garage picture covers the whole screen, scaled to cover", pic);
    const loaded = await page.evaluate((u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(0); i.src = u.replace(/^url\("?|"?\)$/g, ""); }), pic.img);
    ok(loaded > 0, tag + ": the picture file loads", pic.img);
    ok(await page.locator("svg.shop-art, [data-spot-label], [data-spot], .shop-tag, [data-shop-ready]").count() === 0, tag + ": no plates, tags or tap spots on the picture");

    const cs = await cardRects(page);
    ok(cs.length === 4 && WANT.every(([id, , href], i) => cs[i].id === id && cs[i].href === href), tag + ": four cards, Gear, Seasons, Catches, Crew, each with its way in", cs.map((c) => c.id + " " + c.href));
    ok(cs.every((c) => Math.abs(c.w - cs[0].w) < 0.5 && Math.abs(c.h - cs[0].h) < 0.5 && c.w >= 140 && c.w <= 150), tag + ": equal cards, 140 to 150 px wide", cs.map((c) => [c.w, c.h]));
    const gx = cs[1].x - cs[0].r, gy = cs[2].y - cs[0].b;
    ok(Math.abs(cs[2].x - cs[0].x) < 0.5 && Math.abs(cs[3].x - cs[1].x) < 0.5 && Math.abs(cs[1].y - cs[0].y) < 0.5 && gx >= 20 && gx <= 28 && gy >= 20 && gy <= 28, tag + ": a 2 by 2 grid with about 24 px gaps, the garage showing between", { gx, gy });
    const dock = await rect(page, ".dock"), sheet = await rect(page, "[data-sheet]");
    ok(cs[0].y >= dock.b + 4 && cs[2].b <= sheet.y - 4, tag + ": the cards stand in the middle band, under the dock and over the sheet", { dock: dock.b, top: cs[0].y, foot: cs[2].b, sheet: sheet.y });
    ok(Math.abs(sheet.h - vh * 0.3) <= vh * 0.04 && Math.abs(sheet.b - vh) < 1, tag + ": the sheet is shut at about 30% of the screen, on its foot", { h: sheet.h, want: vh * 0.3 });

    // the page does not scroll in portrait, however it is pushed
    await page.mouse.move(vw / 2, vh / 2);
    await page.mouse.wheel(0, 600);
    await wait(page, 150);
    const sc = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth, y: scrollY }));
    ok(sc.sh <= sc.ih && sc.sw <= sc.iw && sc.y === 0, tag + ": the page does not scroll", sc);

    // the card's look: Barlow name in capitals, art that fills, the live line under it
    const look = await page.evaluate(() => { const c = document.querySelector('[data-home-card="gear"]'), b = c.querySelector(".hc-band b"), a = c.querySelector("svg"), cb = c.getBoundingClientRect(), ab = a.getBoundingClientRect();
      return { font: getComputedStyle(b).fontFamily, up: getComputedStyle(b).textTransform, radius: getComputedStyle(c).borderRadius, shadow: getComputedStyle(c).boxShadow !== "none", fills: Math.abs(ab.width - cb.width) < 1 && Math.abs(ab.height - cb.height) < 1 }; });
    ok(/Barlow Condensed/.test(look.font) && look.up === "uppercase" && look.radius === "22px" && look.shadow && look.fills, tag + ": card title in Barlow Condensed capitals, the app's 22 px radius and shadow, the art fills the card", look);
    ok(errors.length === 0, tag + ": no page errors", errors);
    await ctx.close();
  }

  // ---- live lines, the hot trip, the sheet ----
  {
    // signed in on this phone with one saved catch: the crew's name, the newest catch
    const init = () => {
      localStorage.setItem("rig.session.v1", JSON.stringify({ token: "t", userId: "u1" }));
      localStorage.setItem("rig.crew.v1", JSON.stringify({ me: { id: "u1", name: "Coach" }, crew: { id: "c1", name: "ZZTEST crew" }, members: [], trips: [{ id: "t1", date: "2026-11-26", title: "Squid" }] }));
      localStorage.setItem("rig.crewtrip.v1", JSON.stringify({ t1: { trip: { id: "t1", date: "2026-11-26", title: "Squid" }, comments: [], list: [], at: 1,
        catches: [{ id: "k1", species: "squid", at: "2026-11-26T20:00:00-08:00", by: { id: "u1", name: "Coach" } }] } }));
    };
    const { ctx, page, errors } = await open({ init });
    await ctx.route(/supabase\.co/, (r) => r.abort());
    await page.goto(base + "#/learn"); await page.goto(base + "#/");
    await page.waitForSelector("[data-home-card]");
    await wait(page, 700);
    const live = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-home-card]")].map((e) => [e.dataset.homeCard, (e.querySelector("[data-live]") || {}).textContent || ""])));
    ok(/^\d+ to get$/.test(live.gear), "Gear's line counts the things to get", live);
    ok(live.seasons === "Steelhead Dec 1", "Seasons names the next season", live);
    ok(live.catches === "Squid, Nov 26", "Catches names the newest catch", live);
    ok(live.crew === "ZZTEST crew", "Crew names the crew", live);
    ok(errors.length === 0, "no page errors with a saved crew", errors);
    await ctx.close();
  }
  {
    // signed out: Crew says Your crew, Catches says nothing
    const { ctx, page } = await open({});
    await wait(page, 500);
    const live = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-home-card]")].map((e) => [e.dataset.homeCard, e.querySelector("[data-live]") ? e.querySelector("[data-live]").textContent : null])));
    ok(live.crew === "Your crew" && live.catches === null, "signed out: Crew says Your crew, Catches has no line", live);
    await ctx.close();
  }
  {
    // nothing to get for the next season: Gear adds nothing
    const { ctx, page } = await open({});
    await page.evaluate(() => { RIG.trips.runs["steelhead-tokul"].gear = []; });
    await page.goto(base + "#/learn"); await page.goto(base + "#/");
    await page.waitForSelector("[data-home-card]");
    ok(await page.locator('[data-home-card="gear"] [data-live]').count() === 0, "Gear: nothing extra when there is nothing to get");
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await open({ touch: true });
    await page.waitForFunction(() => { const t = document.querySelector('[data-shop-line="today"] [data-line-text]'); return t && !/Checking/.test(t.textContent); }, null, { timeout: 8000 });
    const hot = await page.evaluate(() => { const a = document.querySelector('[data-shop-line="today"]'); return { href: a.getAttribute("href"), name: a.querySelector("b").textContent, when: (a.querySelector("small") || {}).textContent || "", go: a.querySelector(".hot-go").textContent, bg: getComputedStyle(a.querySelector(".hot-go")).backgroundColor, eb: a.querySelector(".hot-e").textContent }; });
    ok(/^#\/trips(\/|$)/.test(hot.href) && hot.name && hot.go === "Go" && hot.eb === "Hot this week" && hot.bg !== "rgba(0, 0, 0, 0)", "shut: the hot trip, its name, a gold Go, its link", hot);
    ok(/\d/.test(hot.when) && hot.when.length <= 28, "the hot trip's when is short", hot.when);
    const gold = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--gold").trim().toLowerCase());
    ok(hot.bg.replace(/\D+/g, " ").trim() === [1, 3, 5].map((i) => parseInt(gold.slice(i, i + 2), 16)).join(" "), "Go is the app's gold", [hot.bg, gold]);
    ok(!(await shown(page, "[data-sheet-row]")) && (await isOpen(page)) === "false" && await page.locator("[data-sheet-handle]").getAttribute("aria-expanded") === "false", "shut: the three rows are not shown, the handle says it is shut");

    // a tap on the handle opens it, another shuts it
    await page.click("[data-sheet-handle]");
    await wait(page, 450);
    const open1 = await page.evaluate(() => ({ open: document.querySelector("[data-sheet]").getAttribute("data-open"), exp: document.querySelector("[data-sheet-handle]").getAttribute("aria-expanded"),
      rows: [...document.querySelectorAll("[data-sheet-row]")].map((r) => [r.dataset.sheetRow, r.getAttribute("href"), r.textContent.replace(/\s+/g, " ").trim()]) }));
    ok(open1.open === "true" && open1.exp === "true" && open1.rows.length === 3 && await shown(page, "[data-sheet-row]"), "a tap on the handle pulls it up: Next season, Gear for it, Learn for it", open1);
    ok(/Steelhead opens Dec 1/.test(open1.rows[0][2]) && /\d+ things? to get/.test(open1.rows[1][2]) && open1.rows[1][1] === "#/trips/~steelhead-tokul/gear" && /^#\/learn/.test(open1.rows[2][1]), "the rows say the next season, its gear (the plan's own gear card) and what to learn", open1.rows);
    const big = await rect(page, "[data-sheet]"), cs = await cardRects(page);
    ok(big.h > 240 && big.b <= 844 + 1 && !hit(big, cs[2]) && !hit(big, cs[3]), "pulled up, it stays clear of the cards", { big, c: cs[2].b });
    await page.click("[data-sheet-handle]");
    await wait(page, 450);
    ok((await isOpen(page)) === "false" && !(await shown(page, "[data-sheet-row]")), "another tap shuts it");

    // the keyboard: the handle is a button; Up opens, Down and Escape shut
    await page.focus("[data-sheet-handle]");
    ok(await page.evaluate(() => document.activeElement.tagName === "BUTTON" && !!document.activeElement.getAttribute("aria-label")), "the handle is a button with a name");
    await page.keyboard.press("Enter"); await wait(page, 400);
    ok((await isOpen(page)) === "true", "Enter on the handle opens it");
    await page.keyboard.press("Escape"); await wait(page, 400);
    ok((await isOpen(page)) === "false", "Escape shuts it");
    await page.keyboard.press("ArrowUp"); await wait(page, 400);
    ok((await isOpen(page)) === "true", "Arrow up opens it");
    await page.keyboard.press("ArrowDown"); await wait(page, 400);
    ok((await isOpen(page)) === "false", "Arrow down shuts it");
    await page.keyboard.press("Space"); await wait(page, 400);
    ok((await isOpen(page)) === "true", "Space on the handle opens it");
    await page.keyboard.press("Space"); await wait(page, 400);

    // a mouse drag on the hot trip: up opens, down shuts, and it opens nothing
    const h0 = await page.evaluate(() => location.hash);
    const hb = await rect(page, ".hotcard");
    const drag = async (from, to) => { await page.mouse.move(hb.x + hb.w / 2, from); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(hb.x + hb.w / 2, from + ((to - from) * i) / 8); await page.mouse.up(); await wait(page, 450); };
    await drag(hb.y + 30, hb.y - 190);
    ok((await isOpen(page)) === "true" && await page.evaluate(() => location.hash) === h0, "dragging it up with a mouse opens it and does not follow the trip link", await page.evaluate(() => location.hash));
    const hb2 = await rect(page, ".hotcard");
    await page.mouse.move(hb2.x + 40, hb2.y + 20); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(hb2.x + 40, hb2.y + 20 + i * 22); await page.mouse.up(); await wait(page, 450);
    ok((await isOpen(page)) === "false" && await page.evaluate(() => location.hash) === h0, "dragging it down shuts it");
    await page.mouse.move(hb.x + hb.w / 2, hb.y + 20); await page.mouse.down(); await page.mouse.move(hb.x + hb.w / 2, hb.y - 8); await page.mouse.up(); await wait(page, 450);

    // a real touch swipe (the touch events a finger makes)
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (x, y0, y1) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
      for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 8 }] }); await wait(page, 16); }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await wait(page, 500);
    };
    await page.evaluate(() => { const s = document.querySelector("[data-sheet]"); s.setAttribute("data-open", "false"); s.style.height = ""; });
    await swipe(200, 790, 560);
    ok((await isOpen(page)) === "true", "a finger's swipe up pulls it up");
    await swipe(200, 560, 760);
    ok((await isOpen(page)) === "false", "a finger's swipe down shuts it");
    ok(errors.length === 0, "no page errors on the sheet", errors);
    await ctx.close();
  }

  // ---- a sky change swaps the picture and leaves the cards standing ----
  {
    const { ctx, page, errors } = await open({});
    const picOf = () => page.evaluate(() => (/img\/(shop-[a-z]+)\.webp/.exec(getComputedStyle(document.querySelector(".shop-pic")).backgroundImage) || [])[1] || null);
    const bad = [];
    for (const id of SKIES) {
      await sky(page, id);
      await wait(page, 60);
      const got = await picOf();
      if (got !== PICS[id]) bad.push([id, got]);
    }
    ok(!bad.length, "all eight skies show their own garage picture", bad);
    // the sky button changes the sky with the cards left as they were (nothing drawn again)
    await sky(page, "golden");
    await page.evaluate(() => { document.querySelector("[data-home-card]").__kept = 1; document.querySelector("[data-sheet]").__kept = 1; });
    const before = await page.evaluate(() => document.documentElement.getAttribute("data-sky"));
    await page.evaluate(() => { const p = RIG.sky.palettes.night; RIG.sky.resolve = () => ({ id: "night", forced: false, p, skyName: p.name }); document.querySelector("[data-skymode]").click(); });
    await page.waitForFunction((b) => document.documentElement.getAttribute("data-sky") !== b, before);
    ok(await page.evaluate(() => document.querySelector("[data-home-card]").__kept === 1 && document.querySelector("[data-sheet]").__kept === 1) && await picOf() === "shop-night", "a new sky swaps the picture and does not draw the cards or the sheet again");
    ok(errors.length === 0, "no page errors across the skies", errors);
    await ctx.close();
  }

  // ---- the shop still stands when a piece is missing ----
  for (const [what, pat] of [["shop.js", /\/rigs\/shop\.js/], ["homeart.js", /\/rigs\/homeart\.js/], ["the forecast", /open-meteo|tidesandcurrents|api\.water\.noaa\.gov/]]) {
    const { ctx, page, errors } = await open({ abort: [pat] });
    await wait(page, 700);
    const s = await page.evaluate(() => ({ cards: document.querySelectorAll("[data-home-card]").length, art: document.querySelectorAll("[data-home-card] svg").length, hot: (document.querySelector('[data-shop-line="today"]') || {}).textContent || "", rows: document.querySelectorAll("[data-sheet-row]").length }));
    ok(s.cards === 4 && s.hot && s.rows >= 2 && (what === "homeart.js" ? s.art === 0 : s.art === 4), what + " missing: four cards and a hot trip line still stand", s);
    ok(errors.length === 0, what + " missing: no page errors", errors);
    await ctx.close();
  }

  // ---- the welcome note after joining covers neither the cards nor the sheet ----
  for (const [vw, vh] of [[390, 844], [375, 667]]) {
    const { ctx, page } = await open({ viewport: { width: vw, height: vh }, noFake: true, hash: "#/learn", elsewhere: true });
    await ctx.route(/open-meteo|tidesandcurrents|api\.water\.noaa\.gov|castai-rules|castai-waters/, (r) => r.abort());
    const CORS = { "access-control-allow-origin": "*" };
    await ctx.route(/functions\/v1\/castai-crew/, (r) => {
      const b = JSON.parse(r.request().postData() || "{}");
      if (b.action !== "join") return r.fulfill({ status: 500, headers: CORS, contentType: "application/json", body: "{}" });
      return r.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify(Object.assign({ ok: true, name: "Russell Grande", crew: "Bonney Lake Cougars Fishing Crew And Friends Of The Dock", by: "Coach", nameOpen: false }, b.peek ? {} : { token_hash: "h1" })) });
    });
    await ctx.route(/\/auth\/v1\/verify/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify({ access_token: "tok-123", refresh_token: "ref-123", expires_in: 3600, user: { id: "u-russ" } }) }));
    await page.goto(base + "#/join/Ab3_dEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd", { waitUntil: "load" });
    await page.waitForSelector("[data-join-go]");
    await page.click("[data-join-go]");
    await page.waitForSelector('[data-view="shop"] [data-home-card]');
    await page.waitForSelector("[data-welcome]");
    await wait(page, 600);
    const w = await rect(page, "[data-welcome]"), d = await rect(page, ".dock"), sh = await rect(page, "[data-sheet]"), cs = await cardRects(page);
    ok(w && w.y >= d.b - 1 && !cs.some((c) => hit(w, c)) && !hit(w, sh), vw + "x" + vh + ": the welcome note sits under the dock and covers no card and not the sheet", { w, dock: d.b, sheet: sh.y, cards: cs.map((c) => [c.y, c.b]) });
    await page.click("[data-welcome]");
    ok(await page.locator("[data-welcome]").count() === 0, vw + "x" + vh + ": a tap puts the note away");
    await ctx.close();
  }

  // ---- held sideways the four stand in a row, the page still does not scroll ----
  {
    const { ctx, page } = await open({ viewport: { width: 844, height: 390 } });
    const cs = await cardRects(page), sh = await rect(page, "[data-sheet]");
    ok(cs.length === 4 && cs.every((c) => Math.abs(c.y - cs[0].y) < 1) && cs.every((c) => c.b <= sh.y + 1), "sideways: the four stand in one row above the sheet", { y: cs.map((c) => c.y), sheet: sh.y });
    await ctx.close();
  }
} catch (e) {
  fail++;
  console.log("FAIL crashed", e && e.stack ? e.stack : e);
} finally {
  if (browser) await browser.close();
  server.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
