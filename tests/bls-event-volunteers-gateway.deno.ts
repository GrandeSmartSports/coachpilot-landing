// The event volunteer ask through the real bls-gateway index.ts, with every outside call faked: a tiny in-memory
// bls_review_responses table (the PostgREST calls supabase-js makes), a fake Google token and Gmail send. Checks the
// send.js probes save and send nothing, an old player agent pick is refused, the merge (another device does not wipe saved
// events; an earlier build's scope is dropped), a failed read never overwrites, and both notice caps. Nothing leaves this machine.
// Run: deno run --no-lock --node-modules-dir=none --allow-env --allow-read --allow-net tests/bls-event-volunteers-gateway.deno.ts
const realFetch = globalThis.fetch;
const rows = new Map<string, any>(); // key review|name_key
const mails: any[] = [];
let failRead = false;
const resp = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const method = (init.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (url.hostname === "127.0.0.1") return realFetch(input, init);
  if (url.hostname === "oauth2.googleapis.com") return resp(200, { access_token: "fake", expires_in: 3600 });
  if (url.hostname === "gmail.googleapis.com") { const raw = JSON.parse(init.body).raw; const mime = atob(raw.replace(/-/g, "+").replace(/_/g, "/")); mails.push(mime); return resp(200, { id: "m" + mails.length }); }
  if (url.hostname === "fake.supabase.test" && url.pathname === "/rest/v1/bls_review_responses") {
    const p = url.searchParams;
    const eq = (k: string) => (p.get(k) || "").replace(/^eq\./, "");
    if (method === "GET") {
      if (failRead) return resp(500, { message: "boom" });
      const r = rows.get(eq("review") + "|" + eq("name_key"));
      return resp(200, r ? [{ data: r.data }] : []);
    }
    if (method === "HEAD") {
      const since = (p.get("updated_at") || "").replace(/^gte\./, "");
      const n = [...rows.values()].filter((r) => r.review === eq("review") && r.updated_at >= since).length;
      return new Response(null, { status: 200, headers: { "content-range": `*/${n}` } });
    }
    if (method === "POST") {
      const b = JSON.parse(init.body); const r = Array.isArray(b) ? b[0] : b;
      rows.set(r.review + "|" + r.name_key, r); return resp(201, null);
    }
  }
  throw new Error("unexpected outside call " + method + " " + url);
}) as typeof fetch;
Deno.env.set("SUPABASE_URL", "http://fake.supabase.test"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "x");
Deno.env.set("BLS_GMAIL_CLIENT_ID", "x"); Deno.env.set("BLS_GMAIL_CLIENT_SECRET", "x"); Deno.env.set("BLS_GMAIL_REFRESH_TOKEN", "x");
const realServe = Deno.serve;
let handler: (req: Request) => Promise<Response>;
(Deno as any).serve = (h: any) => { handler = h; return { finished: Promise.resolve(), shutdown() {} }; };
await import("../supabase/functions/bls-gateway/index.ts");
(Deno as any).serve = realServe;

let pass = 0, fail = 0;
const ok = (c: boolean, m: string, x?: unknown) => { if (c) { pass++; console.log("ok  ", m); } else { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 500)); } };
const post = async (body: unknown) => { const r = await handler(new Request("http://x/bls-gateway?action=review_submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })); return { status: r.status, j: await r.json() }; };
const R = "event-volunteers-2027";

let r = await post({ review: R, data: {} });
ok(r.status === 400 && r.j.error === "Please tap your name first." && rows.size === 0 && mails.length === 0, "send.js probe A: refused, nothing saved, nothing sent", r);
r = await post({ review: R, name: "Jeremy Olsen", data: { who: "other" } });
ok(r.status === 400 && r.j.error === "That name is in the list. Tap Change, then tap the name." && rows.size === 0 && mails.length === 0, "send.js probe B: refused, nothing saved, nothing sent", r);
r = await post({ review: R, data: { who: "greg-potts", events: { "bb-warmup": { count: "3" } } } });
ok(r.status === 400 && r.j.error === "Please tap your name first." && rows.size === 0 && mails.length === 0, "send.js probe C: a player agent pick from the earlier page is refused, nothing saved or sent", r);
r = await post({ review: R, name: "x", website: "http://spam", data: { who: "jeremy-olsen", events: { "bb-warmup": { count: "3" } } } });
ok(r.status === 200 && rows.size === 0 && mails.length === 0, "honeypot: quiet ok, nothing saved or sent");

// Jeremy answers all three from the laptop (a row saved by the earlier build, with its scope), then only the evaluations from his phone
rows.set(R + "|jeremy olsen", { review: R, name_key: "jeremy olsen", data: { who: "jeremy-olsen", scope: "event", general: "laptop", events: { "bb-warmup": { count: "1" } } }, updated_at: "2026-12-01T00:00:00Z" });
r = await post({ review: R, name: "Jeremy Olsen", data: { who: "jeremy-olsen", general: "laptop", events: { "bb-warmup": { count: "3", roles: ["setup"] }, "bb-evals": { count: "4" }, "bb-makeup": { count: "2" } } } });
ok(r.status === 200 && r.j.ok && r.j.emailed === true && mails.length === 1 && !("scope" in rows.get(R + "|jeremy olsen").data), "Jeremy's first send saved and emailed; the earlier build's scope is dropped", r);
r = await post({ review: R, name: "Jeremy Olsen", data: { who: "jeremy-olsen", scope: "division", events: { "bb-evals": { count: "6", roles: ["evaluator"] } } } });
const g = rows.get(R + "|jeremy olsen").data;
ok(g.events["bb-warmup"].count === "3" && g.events["bb-makeup"].count === "2" && g.events["bb-evals"].count === "6" && g.general === "laptop" && !("scope" in g), "second device: evaluations replaced, warm up and makeup kept, no scope saved", g);
const m2 = decodeURIComponent(escape(atob(mails[1].split("Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n")[1].split("\r\n--")[0].replace(/\r\n/g, ""))));
ok(m2.startsWith("Event volunteers from Jeremy Olsen (VP of Baseball)\n\nBaseball Winter Warm Up") && /Baseball Winter Warm Up[\s\S]*3 volunteers/.test(m2) && /Baseball Evaluations\n[\s\S]*6 volunteers/.test(m2) && !/division|whole event|Numbers are for|Softball/.test(m2) && mails[1].includes("To: website@blslittleleague.org"), "notice shows the merged answers, baseball only, no division wording, to website@", m2);
r = await post({ review: R, name: "Jeremy Olsen", data: { who: "jeremy-olsen", events: { "bb-makeup": { count: "0" } } } });
ok(rows.get(R + "|jeremy olsen").data.events["bb-makeup"].count === "0", "None takes back a number");
r = await post({ review: R, name: "Ramey Harguess", data: { who: "other", events: { "sb-evals": { count: "4" } } } });
ok(r.status === 200 && rows.get(R + "|ramey harguess").data.who === "other", "Ramey answers as Someone else with her own name", r);

// a read failure never overwrites
failRead = true;
r = await post({ review: R, name: "Jeremy Olsen", data: { who: "jeremy-olsen", events: { "bb-warmup": { count: "8" } } } });
failRead = false;
ok(r.status === 500 && rows.get(R + "|jeremy olsen").data.events["bb-warmup"].count === "3", "saved row cannot be read: 500, nothing overwritten", r);

// cap by rows: 40 names already saved this hour, a new one is saved but not emailed
const nowIso = new Date().toISOString();
for (let i = 0; i < 40; i++) rows.set(R + "|filler " + i, { review: R, name_key: "filler " + i, data: { who: "other", events: {} }, updated_at: nowIso });
let before = mails.length;
r = await post({ review: R, name: "Late Person", data: { who: "other", events: { "bb-warmup": { count: "1" } } } });
ok(r.status === 200 && r.j.ok && r.j.emailed === false && rows.has(R + "|late person") && mails.length === before, "row cap: 40 names this hour, the next is saved, no notice", r);
// cap by notices from this worker: 4 sent so far (Jeremy 3, Ramey 1), so 36 more then stop
rows.clear(); before = mails.length;
for (let i = 0; i < 45; i++) await post({ review: R, name: "Bot Name " + i, data: { who: "other", events: { "bb-warmup": { count: "1" } } } });
ok(rows.size === 45 && mails.length - before === 36, `new names: all 45 saved, notices stop at 40 for this worker (${mails.length - before} more)`, { rows: rows.size, mails: mails.length - before });
// cap 2: one name resent over and over (one row), fresh table
rows.clear();
const sentBefore = mails.length;
for (let i = 0; i < 10; i++) await post({ review: R, name: "Jeremy Olsen", data: { who: "jeremy-olsen", events: { "bb-warmup": { count: "1" } } } });
ok(rows.size === 1 && mails.length === sentBefore, "same name resent: saved, no notices while this worker is over its hourly count", { rows: rows.size, mails: mails.length - sentBefore });
// review_report still behind the admin code (no code in this fake db: refused)
const rep = await handler(new Request("http://x/bls-gateway?action=review_report&review=" + R, { headers: { "x-admin-pin": "" } }));
ok(rep.status === 401, "review_report refuses without the admin code", rep.status);
console.log(`\n${pass} passed, ${fail} failed`);
Deno.exit(fail ? 1 : 0);
