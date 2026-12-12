// Winter Warm Up RSVP (go.blslittleleague.org/bls/winter-warm-up/) for bls-gateway. Everything for it lives in this
// file, so index.ts only hands "wwu_" actions to wwuHandle. No Deno globals and no imports: tests run this file in Node
// (tests/bls-winter-warm-up.test.mjs) with a fake store, and the confirmation email drafts are built from wwuConfirmMsg.
//
// Storage: the existing bls_review_responses table (no schema change). review = "winter-warm-up-2027", one row per email
// (name_key and reviewer_name = the email in lower case), so a new send from the same email updates its RSVP.
// data = { sport, kids: [division key per kid], note, t: removal token, ip: IP hash for the hourly cap }.
// No kids' names, no parent name, nothing else. When a confirmation goes out, a second row (review
// "winter-warm-up-2027-sent", same email, empty data) is inserted first: the table's primary key (review, name_key) makes
// that insert the one atomic "send once" claim, so parallel posts for one email send at most one email. Removing an RSVP
// deletes both rows.
//
// Confirmation email: OFF until bls_board_settings has key "wwu_confirm_email" with value "on" (Coach approves the exact
// words first). Sent once per RSVP, from the league Gmail as website@blslittleleague.org only (no backup sender), and at
// most WWU_CONFIRM_HOURLY an hour (database count plus a per-worker count) so the website@ send quota stays safe.
//
// Actions: wwu_rsvp (POST, the page), wwu_unsub (GET from the email opens the page's "Remove your RSVP?" step; POST
// removes the row; one-click List-Unsubscribe POST works too), wwu_report (counts only) and wwu_delete (admin code,
// x-admin-pin, WWU_ADMIN_TRIES wrong codes an hour per IP). The older review_report action is refused for these rows.

export const WWU_REVIEW = "winter-warm-up-2027";
export const WWU_SENT = "winter-warm-up-2027-sent"; // one row per email that was sent a confirmation (the send-once claim)
export const WWU_PAGE = "https://go.blslittleleague.org/bls/winter-warm-up/";
export const WWU_SHORT = "go.blslittleleague.org/warmup";
export const WWU_GW = "https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway";
export const PICKER_URL = "https://registration.bluesombrero.com/50558/available-programs"; // Sports Connect program picker (every Register now button)
export const WWU_LOGO = "https://go.blslittleleague.org/bls/assets/bls-logo.png";
export const WWU_FROM = "BLS Little League <website@blslittleleague.org>";
export const WWU_CONFIRM_SETTING = "wwu_confirm_email";
export const WWU_IP_HOURLY = 8; // new RSVPs from one IP in an hour (a family updating its own RSVP does not add a row)
export const WWU_CONFIRM_HOURLY = 60;
export const WWU_ADMIN_TRIES = 5; // wrong admin codes from one IP in an hour before wwu_report and wwu_delete stop answering
export const MAX_KIDS = 5;
export const NOTE_MAX = 500;
const HOUR = 3600_000;

export const WWU_DATE = "Saturday, January 30, 2027";
export const SPORTS: [string, string][] = [["baseball", "Baseball"], ["softball", "Softball"], ["both", "Both"]];
// [key, sport, label]. "any" rows show for every sport choice. "Not registered yet or not sure" belongs to a sport, so a
// family that picks Both still says which field that kid is coming to (the two sports are at different places).
export const DIVISIONS: [string, string, string][] = [
  ["bb-tee", "baseball", "Tee Ball"], ["bb-cp", "baseball", "Coach Pitch"], ["bb-aa", "baseball", "AA"], ["bb-aaa", "baseball", "AAA (Minors)"],
  ["bb-majors", "baseball", "Majors"], ["bb-5070", "baseball", "50/70 (Intermediate)"], ["bb-juniors", "baseball", "Juniors"],
  ["sb-cp", "softball", "Coach Pitch"], ["sb-aa", "softball", "AA"], ["sb-aaa", "softball", "AAA (Minors)"], ["sb-majors", "softball", "Majors"], ["sb-juniors", "softball", "Juniors"],
  ["challenger", "any", "Challenger"], ["bb-unsure", "baseball", "Not registered yet or not sure"], ["sb-unsure", "softball", "Not registered yet or not sure"],
];
export const UNSURE_KEYS = ["bb-unsure", "sb-unsure"];
export const isUnsure = (k: string) => UNSURE_KEYS.includes(k);
export const mapsUrl = (address: string) => "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(address);
export const WWU_EVENTS = [
  { sport: "baseball", label: "Baseball", place: "Allan Yorke Park Field 5", address: "7203 West Tapps Hwy E, Bonney Lake, WA 98391",
    extra: "Field 5 has its own lot at 7405 West Tapps Hwy E.", dest: "7405 West Tapps Hwy E, Bonney Lake, WA 98391", dirText: "Directions to the Field 5 lot" },
  { sport: "softball", label: "Softball", place: "Donald Eismann Elementary turf", address: "13802 Canyon View Blvd E, Bonney Lake, WA 98391",
    extra: "", dest: "13802 Canyon View Blvd E, Bonney Lake, WA 98391", dirText: "Directions" },
];

export type Mail = { to: string[]; subject: string; text: string; html: string; headers: Record<string, string> };
export type WwuData = { sport: string; kids: string[]; note: string; t: string; ip: string };
export type WwuRow = { email: string; data: WwuData; created_at?: string; updated_at?: string };
export type WwuStore = {
  get(key: string): Promise<WwuRow | null>;
  put(key: string, data: WwuData): Promise<boolean>;
  byToken(t: string): Promise<string | null>;
  remove(key: string): Promise<boolean>; // the RSVP and its "sent" row
  ipCount(hash: string, sinceIso: string): Promise<number>;
  claimConfirm(key: string): Promise<boolean>; // insert the "sent" row; false if it is already there (one email per RSVP)
  unclaimConfirm(key: string): Promise<boolean>; // Gmail did not take it: take the claim back
  confirmCount(sinceIso: string): Promise<number>; // "sent" rows made since then
  all(): Promise<WwuRow[]>;
};
// Per-worker counters (a backstop to the database counts, which are read and then acted on): new RSVPs per IP hash,
// confirmations sent, wrong admin codes per IP hash. Check and add happen with no await in between, so parallel
// requests in one worker cannot all slip past the same count.
export type WwuMem = { ipNew: Map<string, number[]>; confirms: number[]; adminMiss: Map<string, number[]> };
export const wwuMem = (): WwuMem => ({ ipNew: new Map(), confirms: [], adminMiss: new Map() });
const MEM = wwuMem();
export type WwuDeps = {
  store: WwuStore;
  ipHash(req: Request): Promise<string>;
  adminCode(): Promise<string>;
  setting(key: string): Promise<string>;
  send(m: Mail): Promise<{ ok: boolean; id?: string; status?: number }>;
  now?: () => number;
  token?: () => string;
  log?: (line: string) => void;
  mem?: WwuMem;
};

export const emailOk = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e);
export function divisionsFor(sport: string): [string, string, string][] {
  return DIVISIONS.filter((d) => d[1] === "any" || sport === "both" || d[1] === sport);
}
const divOf = (k: string) => DIVISIONS.find((d) => d[0] === k);
// "Baseball AA", "Softball Majors", "Challenger", "Softball (not registered yet or not sure)"
export function divLabel(k: string): string {
  const d = divOf(k);
  if (!d) return "";
  if (d[1] === "any") return d[2];
  const sp = d[1] === "baseball" ? "Baseball" : "Softball";
  return isUnsure(k) ? `${sp} (not registered yet or not sure)` : `${sp} ${d[2]}`;
}
// In a one-sport RSVP the sport is already said, so a kid reads "AA"; in a "both" RSVP it reads "Baseball AA".
export const kidLabel = (k: string, sport: string) => sport === "both" ? divLabel(k) : (divOf(k) || ["", "", ""])[2];
export const sportLabel = (s: string) => s === "both" ? "Baseball and Softball" : (SPORTS.find((x) => x[0] === s) || ["", ""])[1];

// What the page sends: { email, sport, kids: [division key per kid], note, website (spam trap) }.
export function wwuCheck(b: any): { error: string } | { email: string; sport: string; kids: string[]; note: string } {
  const email = String(b?.email ?? "").trim().toLowerCase();
  if (!emailOk(email)) return { error: "Please enter a valid email address." };
  const sport = String(b?.sport ?? "");
  if (!SPORTS.some((s) => s[0] === sport)) return { error: "Please pick a sport." };
  const kids = Array.isArray(b?.kids) ? b.kids.map((k: unknown) => String(k ?? "")) : [];
  if (kids.length < 1 || kids.length > MAX_KIDS) return { error: "Please pick how many kids are coming." };
  const allowed = divisionsFor(sport).map((d) => d[0]);
  const bad = kids.findIndex((k: string) => !allowed.includes(k));
  if (bad >= 0) return { error: `Please pick a division for kid ${bad + 1}.` };
  const note = String(b?.note ?? "").replace(/\r\n?/g, "\n").trim().slice(0, NOTE_MAX);
  return { email, sport, kids, note };
}

// Admin count, counts only (no emails, no notes): families, kids by sport and by division, not registered. A Challenger
// kid counts under the family's sport, or "either" when the family picked both.
export function wwuTotals(rows: WwuRow[], confirmed = 0) {
  const fam = { baseball: 0, softball: 0, both: 0 };
  const bySport = { baseball: 0, softball: 0, either: 0 };
  const byDiv: Record<string, number> = Object.fromEntries(DIVISIONS.map((d) => [d[0], 0]));
  let kids = 0, unsureKids = 0, unsureFamilies = 0, withNote = 0, last = "";
  for (const r of rows) {
    const d = r.data || ({} as WwuData);
    const sport = String(d.sport || "");
    if (sport in fam) (fam as any)[sport]++;
    const list = Array.isArray(d.kids) ? d.kids : [];
    let anyUnsure = false;
    for (const k of list) {
      const div = divOf(k);
      if (!div) continue;
      kids++; byDiv[k]++;
      const s = div[1] !== "any" ? div[1] : sport === "baseball" || sport === "softball" ? sport : "either";
      (bySport as any)[s]++;
      if (isUnsure(k)) { unsureKids++; anyUnsure = true; }
    }
    if (anyUnsure) unsureFamilies++;
    if (d.note) withNote++;
    if ((r.updated_at || "") > last) last = r.updated_at || "";
  }
  return {
    families: rows.length, kids, families_by_sport: fam, kids_by_sport: bySport,
    kids_by_division: DIVISIONS.map((d) => ({ key: d[0], label: divLabel(d[0]), kids: byDiv[d[0]] })),
    not_registered: { kids: unsureKids, families: unsureFamilies },
    families_with_note: withNote, confirmations_sent: confirmed, last_rsvp_at: last,
  };
}

// ---------- Family confirmation email (draft words: Coach approves before wwu_confirm_email is switched on) ----------
export const wwuUnsubUrl = (t: string) => `${WWU_GW}?action=wwu_unsub&t=${encodeURIComponent(t)}`; // List-Unsubscribe header only
export const wwuRemoveUrl = (t: string) => `${WWU_PAGE}?remove=${encodeURIComponent(t)}`; // the link families see: the league page's Remove step
const F = "-apple-system,Helvetica,Arial,sans-serif";
const NAVY = "#00013a", RED = "#cd163f", BLUE = "#1452a0", INK = "#1f2326", MUTE = "#6b7279", LINE = "#dde3ea";
const st = (size: number, weight: number, lh: number, color: string) => `font-family:${F};font-size:${size}px;font-weight:${weight};line-height:${lh};color:${color}`;
const esc = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function wwuConfirmMsg(to: string, token: string, rsvp: { sport: string; kids: string[] }): Mail {
  const u = wwuUnsubUrl(token), rm = wwuRemoveUrl(token);
  const events = WWU_EVENTS.filter((e) => rsvp.sport === "both" || e.sport === rsvp.sport);
  const kidsLine = `${rsvp.kids.length} ${rsvp.kids.length === 1 ? "kid" : "kids"}: ${rsvp.kids.map((k) => kidLabel(k, rsvp.sport)).join(", ")}`;
  const unsure = rsvp.kids.some(isUnsure);
  const lead = "You sent an RSVP for Winter Warm Up on the BLS Little League website. Here are the details so far.";
  const text = [
    "Thanks for your RSVP", "", lead, "",
    `When: ${WWU_DATE}`, "Time: To come. We will email you once it is set.", "Cost: Free", "",
    ...events.flatMap((e) => [`${e.label}: ${e.place}`, e.address, ...(e.extra ? [e.extra] : []), `${e.dirText}: ${mapsUrl(e.dest)}`, ""]),
    "Check in at the welcome table.", "",
    `Your RSVP: ${sportLabel(rsvp.sport)}, ${kidsLine}`, "",
    ...(unsure ? [`Not registered for spring yet? Spring 2027 registration is open. Register for spring: ${PICKER_URL}`, ""] : []),
    "BLS Little League", "blslittleleague.org", "",
    `Plans changed, or didn't sign up for this? Remove your RSVP: ${rm}`,
  ].join("\n");

  const row = (k: string, v: string) => `<tr><td style="padding:9px 12px 9px 0;border-top:1px solid ${LINE};vertical-align:top;width:92px;${st(13, 700, 1.4, MUTE)}">${k}</td>` +
    `<td style="padding:9px 0;border-top:1px solid ${LINE};vertical-align:top;${st(16, 400, 1.45, INK)}">${v}</td></tr>`;
  const place = (e: typeof WWU_EVENTS[number]) => `<b style="color:${NAVY}">${esc(e.place)}</b><br>${esc(e.address)}` +
    (e.extra ? `<br><span style="color:${MUTE}">${esc(e.extra)}</span>` : "") +
    `<br><a href="${esc(mapsUrl(e.dest))}" style="color:${BLUE};font-weight:700">${esc(e.dirText)}</a>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Thanks for your RSVP</title></head>` +
    `<body style="margin:0;padding:0;background:#ffffff;-webkit-text-size-adjust:100%"><div style="max-width:600px;margin:0 auto;padding:18px 18px 26px">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>` +
    `<td style="padding:0 10px 0 0;vertical-align:middle"><img src="${WWU_LOGO}" width="50" height="50" border="0" alt="BLSLL" style="display:block;width:50px;height:50px"></td>` +
    `<td style="vertical-align:middle;${st(14, 700, 1.3, NAVY)}">Bonney Lake Sumner Little League</td></tr></table>` +
    `<div style="height:3px;line-height:3px;font-size:0;background:${RED};margin:12px 0 16px">&nbsp;</div>` +
    `<div style="${st(23, 800, 1.25, NAVY)}">Thanks for your RSVP</div>` +
    `<p style="margin:10px 0 14px;${st(16, 400, 1.5, INK)}">${esc(lead)}</p>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse">` +
    row("When", `<b style="color:${NAVY}">${WWU_DATE}</b>`) +
    row("Time", `<b style="color:${RED}">To come.</b> We will email you once it is set.`) +
    row("Cost", "Free") +
    events.map((e) => row(e.label, place(e))).join("") +
    row("Check in", "At the welcome table.") +
    `</table>` +
    `<p style="margin:16px 0 0;padding:12px 14px;background:#eef3fa;border-radius:10px;${st(15, 400, 1.45, INK)}"><b style="color:${NAVY}">Your RSVP:</b> ${esc(sportLabel(rsvp.sport))}, ${esc(kidsLine)}</p>` +
    (unsure ? `<p style="margin:18px 0 0;${st(16, 400, 1.45, INK)}">Not registered for spring yet? Spring 2027 registration is open.</p>` +
      `<p style="margin:10px 0 0"><a href="${PICKER_URL}" style="display:inline-block;background:${RED};color:#ffffff;text-decoration:none;${st(16, 700, 1, "#ffffff")};padding:14px 22px;border-radius:999px">Register for spring</a></p>` : "") +
    `<p style="margin:22px 0 0;${st(16, 700, 1.4, NAVY)}">BLS Little League<br><a href="https://www.blslittleleague.org/" style="color:${BLUE};font-weight:400">blslittleleague.org</a></p>` +
    `<div style="margin-top:22px;padding-top:12px;border-top:1px solid ${LINE};${st(12, 400, 1.45, MUTE)}">Plans changed, or didn't sign up for this? <a href="${esc(rm)}" style="color:${BLUE}">Remove your RSVP</a>.</div>` +
    `</div></body></html>`;
  return {
    to: [to], subject: "Thanks for your Winter Warm Up RSVP", text, html,
    headers: { "List-Unsubscribe": `<${u}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

// ---------- Storage on the existing table, through the gateway's service role client ----------
export function wwuStore(db: any): WwuStore {
  const T = () => db.from("bls_review_responses");
  const row = (r: any): WwuRow => ({ email: r.reviewer_name, data: r.data || {}, created_at: r.created_at, updated_at: r.updated_at });
  return {
    async get(key) {
      const { data, error } = await T().select("reviewer_name, data, created_at, updated_at").eq("review", WWU_REVIEW).eq("name_key", key).maybeSingle();
      if (error) throw new Error("wwu get failed");
      return data ? row(data) : null;
    },
    async put(key, data) {
      const { error } = await T().upsert({ review: WWU_REVIEW, name_key: key, reviewer_name: key, data, updated_at: new Date().toISOString() }, { onConflict: "review,name_key" });
      return !error;
    },
    async byToken(t) {
      const { data } = await T().select("name_key").eq("review", WWU_REVIEW).eq("data->>t", t).limit(1).maybeSingle();
      return data?.name_key ?? null;
    },
    async remove(key) {
      const { error } = await T().delete().in("review", [WWU_REVIEW, WWU_SENT]).eq("name_key", key);
      return !error;
    },
    async ipCount(hash, since) {
      const { count } = await T().select("name_key", { count: "exact", head: true }).eq("review", WWU_REVIEW).eq("data->>ip", hash).gte("updated_at", since);
      return count || 0;
    },
    async claimConfirm(key) { // primary key (review, name_key): a second insert for the same email fails, so only one send wins
      const { error } = await T().insert({ review: WWU_SENT, name_key: key, reviewer_name: key, data: {} });
      return !error;
    },
    async unclaimConfirm(key) {
      const { error } = await T().delete().eq("review", WWU_SENT).eq("name_key", key);
      return !error;
    },
    async confirmCount(since) {
      const { count } = await T().select("name_key", { count: "exact", head: true }).eq("review", WWU_SENT).gte("created_at", since);
      return count || 0;
    },
    async all() {
      const { data } = await T().select("reviewer_name, data, created_at, updated_at").eq("review", WWU_REVIEW).order("created_at").limit(5000);
      return (data || []).map(row);
    },
  };
}

// ---------- Routing (index.ts: `const w = await wwuHandle(action, req, url, deps); if (w) return w;`) ----------
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-admin-pin",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
async function readBody(req: Request): Promise<any> {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("application/json")) return await req.json().catch(() => ({}));
  const t = await req.text().catch(() => "");
  return Object.fromEntries(new URLSearchParams(t).entries());
}
const tokenOk = (t: string) => /^[a-z0-9]{16,64}$/i.test(t);
// Times in the last hour, oldest dropped (the list is kept in time order).
function lastHour(list: number[], now: number): number[] { while (list.length && list[0] <= now - HOUR) list.shift(); return list; }
function perIp(map: Map<string, number[]>, hash: string): number[] {
  if (map.size > 5000) map.clear(); // never grows without end in a long-lived worker
  let l = map.get(hash); if (!l) { l = []; map.set(hash, l); } return l;
}

export async function wwuHandle(action: string, req: Request, url: URL, d: WwuDeps): Promise<Response | null> {
  // The older admin list (review_report) prints whole rows (emails, removal tokens, IP hashes); RSVPs are read only
  // through wwu_report, which gives counts.
  if (action === "review_report" && (url.searchParams.get("review") || "").startsWith(WWU_REVIEW)) return json({ error: "Use wwu_report for Winter Warm Up." }, 400);
  if (!action.startsWith("wwu_")) return null;
  const now = d.now || (() => Date.now());
  const log = d.log || ((line: string) => console.log(line));
  const newToken = d.token || (() => crypto.randomUUID().replace(/-/g, ""));
  const mem = d.mem || MEM;
  // Admin code check with a cap on wrong tries per IP: null when the code is right, else the reply to send.
  const adminGate = async (): Promise<Response | null> => {
    const misses = lastHour(perIp(mem.adminMiss, await d.ipHash(req)), now());
    if (misses.length >= WWU_ADMIN_TRIES) return json({ error: "Too many tries. Please try again in an hour." }, 429);
    const code = await d.adminCode();
    if (code && (req.headers.get("x-admin-pin") || "") === code) return null;
    misses.push(now());
    return json({ error: "Wrong PIN" }, 401);
  };

  if (action === "wwu_rsvp" && req.method === "POST") {
    const b = await readBody(req);
    if (String(b?.website ?? "").trim()) return json({ ok: true }); // spam trap filled: pretend, save nothing
    const c = wwuCheck(b);
    if ("error" in c) return json({ error: c.error }, 400);
    const hash = await d.ipHash(req);
    const since = new Date(now() - HOUR).toISOString();
    const prev = await d.store.get(c.email);
    if (!prev) { // a new family: hourly cap per IP (database count, then this worker's own count)
      const busy = { error: "Too many RSVPs from here. Please try again in an hour." };
      if ((await d.store.ipCount(hash, since)) >= WWU_IP_HOURLY) return json(busy, 429);
      const mine = lastHour(perIp(mem.ipNew, hash), now());
      if (mine.length >= WWU_IP_HOURLY) return json(busy, 429);
      mine.push(now());
    }
    const data: WwuData = { sport: c.sport, kids: c.kids, note: c.note, t: tokenOk(String(prev?.data?.t || "")) ? prev!.data.t : newToken(), ip: hash };
    if (!(await d.store.put(c.email, data))) return json({ error: "Could not save that. Please try again." }, 500);
    let emailed = false;
    if ((await d.setting(WWU_CONFIRM_SETTING)).trim().toLowerCase() === "on") {
      const sent = lastHour(mem.confirms, now());
      if (sent.length >= WWU_CONFIRM_HOURLY) log("[bls-mail] wwu confirm skipped: hourly cap (worker)");
      else {
        const stamp = now(); sent.push(stamp); // hold a place before any await; given back below if nothing is sent
        const giveBack = () => { const i = sent.indexOf(stamp); if (i >= 0) sent.splice(i, 1); };
        if ((await d.store.confirmCount(since)) >= WWU_CONFIRM_HOURLY) { giveBack(); log("[bls-mail] wwu confirm skipped: hourly cap"); }
        else if (!(await d.store.claimConfirm(c.email))) giveBack(); // this email already had its confirmation (or one is going out now)
        else {
          const cur = (await d.store.get(c.email))?.data || data; // the row as saved last, so the remove link matches it
          const r = await d.send(wwuConfirmMsg(c.email, cur.t, cur)).catch(() => ({ ok: false, status: undefined }));
          log(`[bls-mail] wwu confirm path=${r.ok ? "gmail" : "none"}${r.ok ? "" : ` gmail_status=${(r as any).status ?? "no-token"}`}`);
          if (r.ok) emailed = true;
          else { giveBack(); await d.store.unclaimConfirm(c.email); }
        }
      }
    }
    return json({ ok: true, emailed });
  }

  if (action === "wwu_unsub") {
    const q = String(url.searchParams.get("t") || "").slice(0, 80);
    // A click in the email (or a mail scanner opening the link) only opens the page, which asks before removing.
    if (req.method === "GET") return new Response(null, { status: 303, headers: { ...cors, Location: `${WWU_PAGE}?remove=${encodeURIComponent(q)}` } });
    if (req.method === "POST") { // the page's Remove button, or a mail app's one-click unsubscribe (token in the link)
      const b = q ? {} : await readBody(req);
      const t = q || String(b?.t ?? "").slice(0, 80);
      if (!tokenOk(t)) return json({ error: "That link is not valid." }, 400);
      const key = await d.store.byToken(t);
      if (key) await d.store.remove(key);
      return json({ ok: true, removed: !!key });
    }
  }

  if (action === "wwu_report") { // counts only
    const no = await adminGate(); if (no) return no;
    const [rows, confirmed] = await Promise.all([d.store.all(), d.store.confirmCount(new Date(0).toISOString())]);
    return json(wwuTotals(rows, confirmed));
  }

  if (action === "wwu_delete" && req.method === "POST") { // admin: honor a removal request by email, or clear a test row
    const no = await adminGate(); if (no) return no;
    const b = await readBody(req);
    const email = String(b?.email ?? "").trim().toLowerCase();
    if (!emailOk(email)) return json({ error: "Bad email" }, 400);
    return json({ ok: await d.store.remove(email) });
  }

  return json({ error: "Unknown action" }, 400);
}
