// bls-gateway: BLS Little League board tools. Website review form: no sign-in, reviewer types a name and clicks Send.
// Table: bls_review_responses (CoachPilot project, bls_ prefix). Admin report behind the BLS board admin code (stored in the database).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { BATCH_MS, BATCH_SIZE, confirmMsg, LEAGUE_ADDR, LEAGUE_FROM, reminderMsg, SEND_TIMEOUT_MS, sendInBatches, sendLeagueFirst } from "./remind.ts";
import { EV_NOTICE_HOURLY, EV_REVIEW, evCheck, evEmail, evMerge, evTotals } from "./event-volunteers.ts";

const REVIEWS: Record<string, { title: string; items: number; url: string; names: string[] }> = {
  "website-updates-2026": {
    title: "BLS Website Updates", items: 16, url: "https://coachpilot.org/bls/website-updates",
    names: ["Home page news", "Calendar", "Fan Store slide", "Sudden Cardiac Arrest menu", "Safety Plan menu link", "Sponsor logo links", "Social media icons", "Fall Ball page",
      "Between-season pages", "Cleared volunteer list", "Coaches Corner", "Health & Safety heading", "All-Stars page", "Forms", "Corporate Match page", "FAQ question"],
  },
  // Questions box on the volunteer walkthrough: a name and one note, nothing to mark (items 0).
  "volunteer-process-2027": { title: "Volunteer process changes", items: 0, url: "https://go.blslittleleague.org/bls/volunteers/", names: [] },
};
// The event volunteer ask (EV_REVIEW, "event-volunteers-2027") is not in this list: its answers have their own shape (event-volunteers.ts).
// Its notice emails sent by this worker in the last hour: resending under one name updates one row, so the row count alone would not cap it.
const evNoticeTimes: number[] = [];
const ACCT_KEYS = ["instagram", "youtube", "twitter", "flickr"];
const DECISIONS = ["", "approve", "discuss"];
const NOTIFY_TO = "website@blslittleleague.org";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-admin-pin",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// The admin code lives in the database (bls_board_settings.admin_pin, shared with the BLS build board), never in this public repo.
async function adminCode(): Promise<string> {
  const { data } = await db.from("bls_board_settings").select("value").eq("key", "admin_pin").maybeSingle();
  return String(data?.value ?? "");
}
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

function clean(raw: any, count: number) {
  const out: any = { items: {}, accounts: {}, general: clip(raw?.general, 4000).trim() };
  for (let i = 1; i <= count; i++) {
    const k = String(i); const it = raw?.items?.[k] || {};
    const d = DECISIONS.includes(it.d) ? it.d : "";
    const note = clip(it.note, 4000).trim();
    if (d || note) out.items[k] = { d, note };
  }
  for (const a of ACCT_KEYS) { const u = clip(raw?.accounts?.[a], 500).trim(); if (u) out.accounts[a] = u; }
  return out;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function emailCoach(review: string, name: string, data: any): Promise<boolean> {
  const meta = REVIEWS[review];
  if (!meta.items) { // a note box with nothing to mark: one line and the note, no approved or discuss counts
    const line = `${name} sent a note on ${meta.title}.`;
    const noteHtml = `<!doctype html><html><body style="margin:0;padding:0;background:#eef2f6"><div style="max-width:600px;margin:0 auto;padding:16px">
<div style="background:#fff;border-radius:14px 14px 0 0;border-top:5px solid #cd163f;padding:18px 22px 14px">
  <img src="https://coachpilot.org/bls/assets/bls-logo.png" width="72" height="72" border="0" alt="BLS Little League" style="display:block;width:72px;height:72px;margin:0 0 10px">
  <div style="font:700 11px/1.3 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#cd163f">Bonney Lake Sumner Little League</div>
  <div style="margin-top:4px;font:800 22px/1.15 -apple-system,Helvetica,Arial,sans-serif;color:#00013a">${esc(meta.title)}</div>
</div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:16px 22px 22px;border-top:1px solid #dde3ea">
  <p style="margin:0;font:600 16px/1.4 -apple-system,Helvetica,Arial,sans-serif;color:#1f2326">${esc(line)}</p>
  <p style="margin:12px 0 0;font:400 15px/1.5 -apple-system,Helvetica,Arial,sans-serif;color:#1f2326;white-space:pre-wrap">${esc(data.general || "")}</p>
  <p style="margin:22px 0 0;font:400 13px/1.4 -apple-system,Helvetica,Arial,sans-serif;color:#6b7279">Sent from <a href="${meta.url}" style="color:#1452a0">${meta.url.replace("https://", "")}</a></p>
</div></div></body></html>`;
    return (await resendSend({ to: [NOTIFY_TO], subject: line.slice(0, -1), text: [line, "", data.general || "", "", `Sent from ${meta.url}`].join("\n"), html: noteHtml })).ok;
  }
  const vals = Object.values(data.items) as any[];
  const approved = vals.filter((x) => x.d === "approve").length;
  const discuss = vals.filter((x) => x.d === "discuss").length;
  const unmarked = meta.items - approved - discuss;
  const summary = `${approved} approved, ${discuss} to discuss, ${unmarked} not marked`;
  const text: string[] = [`${name} reviewed ${meta.title}.`, summary, ""];
  const rows: string[] = [];
  const tag = (d: string) => d === "approve"
    ? `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#1452a0;color:#fff;font:700 12px/1.2 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.04em">APPROVED</span>`
    : d === "discuss"
    ? `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#cd163f;color:#fff;font:700 12px/1.2 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.04em">DISCUSS</span>`
    : `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#e2e5e8;color:#555;font:700 12px/1.2 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.04em">NOT MARKED</span>`;
  for (let i = 1; i <= meta.items; i++) {
    const it = data.items[String(i)] || { d: "", note: "" };
    const label = it.d === "approve" ? "Approved" : it.d === "discuss" ? "Discuss" : "Not marked";
    text.push(`${i}. ${meta.names[i - 1]}: ${label}${it.note ? ". " + it.note : ""}`);
    rows.push(`<tr><td style="padding:12px 0;border-top:1px solid #e2e5e8;vertical-align:top;width:28px;font:700 16px/1.3 -apple-system,Helvetica,Arial,sans-serif;color:#cd163f">${i}</td>
      <td style="padding:12px 0;border-top:1px solid #e2e5e8;vertical-align:top;font:600 16px/1.3 -apple-system,Helvetica,Arial,sans-serif;color:#1f2326">${esc(meta.names[i - 1])}
      ${it.note ? `<div style="margin-top:4px;font:400 15px/1.45 -apple-system,Helvetica,Arial,sans-serif;color:#555">${esc(it.note)}</div>` : ""}</td>
      <td style="padding:12px 0 12px 8px;border-top:1px solid #e2e5e8;vertical-align:top;text-align:right;white-space:nowrap">${tag(it.d)}</td></tr>`);
  }
  const acc = Object.entries(data.accounts || {}) as [string, string][];
  const extra: string[] = [];
  if (acc.length) { text.push("", "BLS accounts: " + acc.map(([a, u]) => `${a} ${u}`).join(", ")); extra.push(`<p style="margin:18px 0 0;font:600 13px/1.3 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#6b7279">BLS accounts</p>` + acc.map(([a, u]) => `<p style="margin:6px 0 0;font:400 15px/1.45 -apple-system,Helvetica,Arial,sans-serif;color:#1f2326">${esc(a)}: ${esc(u)}</p>`).join("")); }
  if (data.general) { text.push("", "General notes: " + data.general); extra.push(`<p style="margin:18px 0 0;font:600 13px/1.3 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#6b7279">General notes</p><p style="margin:6px 0 0;font:400 15px/1.45 -apple-system,Helvetica,Arial,sans-serif;color:#1f2326">${esc(data.general)}</p>`); }
  text.push("", `Sent from ${meta.url}`);
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#eef2f6"><div style="max-width:600px;margin:0 auto;padding:16px">
<div style="background:#fff;border-radius:14px 14px 0 0;border-top:5px solid #cd163f;padding:18px 22px 14px">
  <img src="https://coachpilot.org/bls/assets/bls-logo.png" width="72" height="72" border="0" alt="BLS Little League" style="display:block;width:72px;height:72px;margin:0 0 10px">
  <div style="font:700 11px/1.3 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#cd163f">Bonney Lake Sumner Little League</div>
  <div style="margin-top:4px;font:800 22px/1.15 -apple-system,Helvetica,Arial,sans-serif;color:#00013a">${esc(meta.title)}</div>
  <div style="margin-top:4px;font:400 15px/1.4 -apple-system,Helvetica,Arial,sans-serif;color:#5f6b7a">Review from <strong style="color:#1a1f26">${esc(name)}</strong></div>
</div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:6px 22px 22px;border-top:1px solid #dde3ea">
  <p style="margin:0 0 6px;font:600 16px/1.4 -apple-system,Helvetica,Arial,sans-serif;color:#1f2326">${summary}</p>
  <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${rows.join("")}</table>
  ${extra.join("")}
  <p style="margin:22px 0 0;font:400 13px/1.4 -apple-system,Helvetica,Arial,sans-serif;color:#6b7279">Sent from <a href="${meta.url}" style="color:#1452a0">${meta.url.replace("https://", "")}</a></p>
</div></div></body></html>`;
  return (await resendSend({ to: [NOTIFY_TO], subject: `BLS website review from ${name}: ${summary}`, text: text.join("\n"), html })).ok;
}

// ---------- Registration reminders (table bls_reg_reminders) ----------
// A family leaves an email on the Registration page (or go.blslittleleague.org/bls/remind/) and gets a confirmation
// now. pg_cron calls remind_send on Nov 27 with x-cron-key. Copy, date switches and send order live in remind.ts.
const REMIND_PAGE = "https://go.blslittleleague.org/bls/remind/";
const BLS_REPLY_TO = LEAGUE_ADDR;
const SIGNUP_IP_HOURLY = 6;

const emailOk = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e);
async function settingValue(key: string): Promise<string> {
  const { data } = await db.from("bls_board_settings").select("value").eq("key", key).maybeSingle();
  return String(data?.value ?? "");
}
async function ipHash(req: Request): Promise<string> {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "";
  const salt = await settingValue("cron_key");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + salt));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
// League sender (Coach 11/5: league email must outlive any one person): Gmail API as website@blslittleleague.org,
// via a refresh token from the league's own Google Cloud project (bls-website-email). Since 11/23 this is the FIRST
// path for reminder and confirmation mail (leagueSend below); Resend is the per-message backup.
const GM = { id: Deno.env.get("BLS_GMAIL_CLIENT_ID") || "", secret: Deno.env.get("BLS_GMAIL_CLIENT_SECRET") || "", refresh: Deno.env.get("BLS_GMAIL_REFRESH_TOKEN") || "", user: Deno.env.get("BLS_GMAIL_USER") || "website@blslittleleague.org" };
let gmTok: { token: string; exp: number } | null = null;
async function gmailToken(): Promise<string | null> {
  if (gmTok && gmTok.exp > Date.now() + 60_000) return gmTok.token;
  if (!GM.id || !GM.secret || !GM.refresh) return null;
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: GM.id, client_secret: GM.secret, refresh_token: GM.refresh, grant_type: "refresh_token" }), signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }).catch(() => null);
  if (!res || !res.ok) return null;
  const j = await res.json().catch(() => ({}));
  if (!j.access_token) return null;
  gmTok = { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return gmTok.token;
}
const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encWord = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=`;
const b64lines = (s: string) => (btoa(unescape(encodeURIComponent(s))).match(/.{1,76}/g) || [""]).join("\r\n"); // MIME lines stay under 998 chars
async function gmailSend(msg: Record<string, unknown>): Promise<{ ok: boolean; id?: string; status?: number }> {
  const tok = await gmailToken();
  if (!tok) return { ok: false };
  const to = (msg.to as string[]).join(", ");
  const bnd = "b" + crypto.randomUUID().replace(/-/g, "");
  const extra = Object.entries((msg.headers as Record<string, string>) || {}).map(([k, v]) => `${k}: ${v}`);
  const mime = [
    `From: ${LEAGUE_FROM}`, `To: ${to}`, `Reply-To: ${BLS_REPLY_TO}`, `Subject: ${encWord(String(msg.subject || ""))}`, "MIME-Version: 1.0", ...extra,
    `Content-Type: multipart/alternative; boundary="${bnd}"`, "",
    `--${bnd}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64lines(String(msg.text || "")),
    `--${bnd}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64lines(String(msg.html || "")),
    `--${bnd}--`, "",
  ].join("\r\n");
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, body: JSON.stringify({ raw: b64url(mime) }), signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }).catch(() => null);
  if (!res || !res.ok) { if (res?.status === 401) gmTok = null; return { ok: false, status: res?.status }; }
  const j = await res.json().catch(() => ({}));
  return { ok: true, id: j?.id };
}
// Backup sender: CoachPilot's Resend account (noreply@coachpilot.org), Reply-To the league inbox. For reminder and
// confirmation mail it is used only when Gmail did not take that message (leagueSend). The internal notices to
// website@ for the website review form and the secure handoff still use resendSend: Resend first, Gmail as their fallback.
// The event volunteers notice (EV_REVIEW) goes through leagueSend: league Gmail first, Resend only as its backup.
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") || "";
const CP_FROM = "BLS Little League <noreply@coachpilot.org>";
async function cpSend(to: string[], subject: string, text: string, html: string, headers?: Record<string, string>): Promise<{ ok: boolean; id?: string; status?: number }> {
  if (!RESEND_KEY) return { ok: false };
  const body: Record<string, unknown> = { from: CP_FROM, to, reply_to: BLS_REPLY_TO, subject, text, html };
  if (headers && Object.keys(headers).length) body.headers = headers;
  const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${RESEND_KEY}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }).catch(() => null);
  if (!res || !res.ok) return { ok: false, status: res?.status };
  const j = await res.json().catch(() => ({}));
  return { ok: true, id: j?.id };
}
async function resendSend(msg: Record<string, unknown>): Promise<{ ok: boolean; id?: string }> {
  const r = await cpSend(msg.to as string[], String(msg.subject || ""), String(msg.text || ""), String(msg.html || ""), msg.headers as Record<string, string> | undefined);
  return r.ok ? r : await gmailSend(msg);
}
// Reminder and confirmation mail: league Gmail first, Resend only for a message Gmail did not take (remind.ts).
const leagueSend = (msg: Record<string, unknown>, tag: string) =>
  sendLeagueFirst(msg as any, gmailSend, (m) => cpSend(m.to, m.subject, m.text, m.html, m.headers), { tag });
async function readBody(req: Request): Promise<Record<string, string>> {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("application/json")) { const j = await req.json().catch(() => ({})); return Object.fromEntries(Object.entries(j || {}).map(([k, v]) => [k, String(v ?? "")])); }
  const t = await req.text().catch(() => "");
  return Object.fromEntries(new URLSearchParams(t).entries());
}
const redirect = (to: string) => new Response(null, { status: 303, headers: { ...cors, Location: to } });
const safeNext = (n: string) => (n.startsWith("https://go.blslittleleague.org/") || n.startsWith("https://www.blslittleleague.org/")) ? n.split("#")[0].split("?")[0] : REMIND_PAGE;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "";
  try {
    if (action === "handoff_submit" && req.method === "POST") {
      const b = await readBody(req);
      if (String(b.website || "").trim()) return json({ ok: true }); // honeypot
      const label = clip(b.label, 80) || "Login", login = clip(b.login, 200), secret = String(b.secret || "").slice(0, 500), from = clip(b.from_name, 80);
      if (!login || !secret) return json({ error: "Please fill in the login and the password." }, 400);
      const keyB64 = Deno.env.get("BLS_HANDOFF_KEY") || "";
      if (!keyB64) return json({ error: "Not set up yet. Please text it to Daniel instead." }, 503);
      const hash = await ipHash(req);
      const since = new Date(Date.now() - 3600_000).toISOString();
      const { count } = await db.from("bls_secure_handoff").select("id", { count: "exact", head: true }).eq("ip_hash", hash).gte("created_at", since);
      if ((count || 0) >= 5) return json({ error: "Too many tries. Please wait an hour or text Daniel." }, 429);
      const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(keyB64), (c) => c.charCodeAt(0)), "AES-GCM", false, ["encrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(secret)));
      const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
      const { error } = await db.from("bls_secure_handoff").insert({ label, login, from_name: from, secret_iv: b64(iv), secret_ct: b64(ct), ip_hash: hash });
      if (error) return json({ error: "Could not save that. Please try again." }, 500);
      await resendSend({ to: ["website@blslittleleague.org"], subject: `Secure handoff received: ${label}`, text: `${from || "Someone"} sent the ${label} login through the secure handoff page. The password is stored encrypted, not in this email.`, html: `<p>${(from || "Someone").replace(/</g, "&lt;")} sent the ${label.replace(/</g, "&lt;")} login through the secure handoff page.</p><p>The password is stored encrypted, not in this email.</p>` });
      return json({ ok: true });
    }
    if (action === "remind_signup" && req.method === "POST") {
      const b = await readBody(req);
      const wantsJson = (req.headers.get("content-type") || "").includes("application/json");
      const next = safeNext(String(b.next || ""));
      const fail = (msg: string, code = 400) => wantsJson ? json({ error: msg }, code) : redirect(`${next}?err=${encodeURIComponent(msg)}`);
      const email = String(b.email || "").trim().toLowerCase();
      if (String(b.website || "").trim()) return wantsJson ? json({ ok: true }) : redirect(`${next}?ok=1`); // honeypot: pretend
      if (!emailOk(email)) return fail("Please enter a valid email address.");
      const hash = await ipHash(req);
      const since = new Date(Date.now() - 3600_000).toISOString();
      const { count } = await db.from("bls_reg_reminders").select("id", { count: "exact", head: true }).eq("ip_hash", hash).gte("created_at", since);
      if ((count || 0) >= SIGNUP_IP_HOURLY) return wantsJson ? json({ ok: true }) : redirect(`${next}?ok=1`); // quiet cap
      const { data: existing } = await db.from("bls_reg_reminders").select("id, unsub_token, confirm_sent_at, unsubscribed_at").eq("email_key", email).maybeSingle();
      let token = existing?.unsub_token as string | undefined;
      if (!existing) {
        const { data: row, error } = await db.from("bls_reg_reminders").insert({ email, email_key: email, source: clip(b.source, 40) || "page", ip_hash: hash }).select("unsub_token").single();
        if (error || !row) return fail("Could not save that. Please try again.", 500);
        token = row.unsub_token;
      } else if (existing.unsubscribed_at) {
        await db.from("bls_reg_reminders").update({ unsubscribed_at: null, confirm_sent_at: null, reminder_sent_at: null, source: clip(b.source, 40) || "page" }).eq("id", existing.id);
      }
      if (!existing || existing.unsubscribed_at || !existing.confirm_sent_at) {
        const sent = await leagueSend(confirmMsg(email, token!), "remind_signup confirm");
        if (sent.ok) await db.from("bls_reg_reminders").update({ confirm_sent_at: new Date().toISOString() }).eq("email_key", email);
      }
      return wantsJson ? json({ ok: true }) : redirect(`${next}?ok=1`);
    }
    if (action === "remind_unsub") {
      const t = url.searchParams.get("t") || "";
      if (t) await db.from("bls_reg_reminders").update({ unsubscribed_at: new Date().toISOString() }).eq("unsub_token", t).is("unsubscribed_at", null);
      return redirect(`${REMIND_PAGE}?gone=1`);
    }
    if (action === "remind_send" && req.method === "POST") {
      const pin = req.headers.get("x-admin-pin") || "", ck = req.headers.get("x-cron-key") || "";
      const [code, cronKey] = await Promise.all([adminCode(), settingValue("cron_key")]);
      const isAdmin = !!code && pin === code, isCron = !!cronKey && ck === cronKey;
      if (!isAdmin && !isCron) return json({ error: "Not allowed" }, 401);
      const b = await readBody(req);
      if (isAdmin && b.test_to) { // sample to one inbox; returns before any list row is read or written
        if (!emailOk(String(b.test_to))) return json({ error: "Bad test_to" }, 400);
        const t0 = Date.now();
        const r = await leagueSend(reminderMsg(String(b.test_to).toLowerCase(), "test"), "remind_send test");
        const ms = Date.now() - t0;
        return json({ ok: r.ok, id: r.id, test: true, path: r.path, ms, batch_size: BATCH_SIZE, batch_ms: BATCH_MS, est_130_rows_ms: Math.ceil(130 / BATCH_SIZE) * Math.max(BATCH_MS, ms) });
      }
      const { data: rows } = await db.from("bls_reg_reminders").select("id, email, unsub_token").is("reminder_sent_at", null).is("unsubscribed_at", null).order("created_at").limit(500);
      const paths = { gmail: 0, resend: 0, none: 0 };
      const out = await sendInBatches(rows || [],
        async (r) => { const res = await leagueSend(reminderMsg(r.email, r.unsub_token), `remind_send row=${r.id}`); paths[res.path]++; return res.ok; },
        async (went) => {
          const { error } = await db.from("bls_reg_reminders").update({ reminder_sent_at: new Date().toISOString() }).in("id", went.map((r) => r.id));
          if (error) console.log(`[bls-mail] remind_send mark_sent_failed rows=${went.length}`);
        });
      console.log(`[bls-mail] remind_send done sent=${out.sent} failed=${out.failed} not_tried=${out.not_tried} gmail=${paths.gmail} resend=${paths.resend} ms=${out.ms}`);
      return json({ ok: true, sent: out.sent, failed: out.failed, remaining: out.failed + out.not_tried, not_tried: out.not_tried, paths, ms: out.ms });
    }
    if (action === "remind_delete" && req.method === "POST") { // admin: honor a removal request, or clear a test row
      const pin = req.headers.get("x-admin-pin") || "";
      const code = await adminCode();
      if (!code || pin !== code) return json({ error: "Wrong PIN" }, 401);
      const b = await readBody(req);
      const email = String(b.email || "").trim().toLowerCase();
      if (!emailOk(email)) return json({ error: "Bad email" }, 400);
      const { error } = await db.from("bls_reg_reminders").delete().eq("email_key", email);
      return json({ ok: !error });
    }
    if (action === "remind_report") {
      const pin = req.headers.get("x-admin-pin") || "";
      const code = await adminCode();
      if (!code || pin !== code) return json({ error: "Wrong PIN" }, 401);
      const { data: rows } = await db.from("bls_reg_reminders").select("email, source, created_at, confirm_sent_at, reminder_sent_at, unsubscribed_at, unsub_token").order("created_at", { ascending: false }).limit(2000);
      const all = rows || [];
      return json({ total: all.length, active: all.filter((r) => !r.unsubscribed_at).length, reminded: all.filter((r) => r.reminder_sent_at).length, unsubscribed: all.filter((r) => r.unsubscribed_at).length, rows: all });
    }
    if (action === "review_submit" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const review = String(body.review || "");
      if (review === EV_REVIEW) { // event volunteer counts: its own answer shape, checked in event-volunteers.ts
        if (String(body.website || "").trim()) return json({ ok: true }); // honeypot: pretend
        const c = evCheck(body);
        if ("error" in c) return json({ error: c.error }, 400);
        const name_key = c.name.toLowerCase(), since = new Date(Date.now() - 3600_000).toISOString();
        const [prev, recent] = await Promise.all([ // saved answers for this name (merged answer by answer), and sends in the last hour
          db.from("bls_review_responses").select("data").eq("review", review).eq("name_key", name_key).maybeSingle(),
          db.from("bls_review_responses").select("name_key", { count: "exact", head: true }).eq("review", review).gte("updated_at", since),
        ]);
        if (prev.error) return json({ error: "Could not send. Please try again." }, 500);
        const data = evMerge(prev.data?.data, c.data);
        const { error } = await db.from("bls_review_responses").upsert({ review, name_key, reviewer_name: c.name, data, updated_at: new Date().toISOString() }, { onConflict: "review,name_key" });
        if (error) return json({ error: "Could not send. Please try again." }, 500);
        const now = Date.now();
        while (evNoticeTimes.length && evNoticeTimes[0] < now - 3600_000) evNoticeTimes.shift();
        if ((recent.count || 0) >= EV_NOTICE_HOURLY || evNoticeTimes.length >= EV_NOTICE_HOURLY) return json({ ok: true, emailed: false }); // quiet cap: saved, no notice, website@ Gmail quota kept for families
        evNoticeTimes.push(now);
        const m = evEmail(c.name, data); // league Gmail as website@ first, Resend only if Gmail did not take it
        const sent = await leagueSend({ to: [NOTIFY_TO], subject: m.subject, text: m.text, html: m.html, headers: {} }, "event-volunteers notice");
        return json({ ok: true, emailed: sent.ok });
      }
      if (!REVIEWS[review]) return json({ error: "Unknown review" }, 400);
      const name = clip(body.name, 80).replace(/\s+/g, " ").trim();
      if (name.length < 2) return json({ error: "Please enter your name first." }, 400);
      const data = clean(body.data, REVIEWS[review].items);
      if (!Object.keys(data.items).length && !data.general && !Object.keys(data.accounts).length) return json({ error: "Nothing to send yet. Mark at least one item or add a note." }, 400);
      const name_key = name.toLowerCase();
      const { error } = await db.from("bls_review_responses").upsert({ review, name_key, reviewer_name: name, data, updated_at: new Date().toISOString() }, { onConflict: "review,name_key" });
      if (error) return json({ error: "Could not send. Please try again." }, 500);
      const emailed = await emailCoach(review, name, data);
      return json({ ok: true, emailed });
    }
    if (action === "review_report") {
      const pin = req.headers.get("x-admin-pin") || "";
      const code = await adminCode();
      if (!code || pin !== code) return json({ error: "Wrong PIN" }, 401);
      const review = url.searchParams.get("review") || "website-updates-2026";
      const { data: rows } = await db.from("bls_review_responses").select("reviewer_name, data, updated_at").eq("review", review).order("updated_at", { ascending: false });
      const responses = (rows || []).map((r) => ({ name: r.reviewer_name, data: r.data, updated_at: r.updated_at }));
      return json({ review, responses, ...(review === EV_REVIEW ? { totals: evTotals(responses) } : {}) });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (_e) {
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
