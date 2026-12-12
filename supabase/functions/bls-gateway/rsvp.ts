// Winter Warm Up RSVP (go.blslittleleague.org/bls/winter-warm-up/) for bls-gateway. Everything for it lives in this
// file, so index.ts only hands "wwu_" actions to wwuHandle. No Deno globals and no imports: tests run this file in Node
// (tests/bls-winter-warm-up.test.mjs) with a fake store, and the confirmation email drafts are built from wwuConfirmMsg.
//
// Storage: the existing bls_review_responses table (no schema change). review = "winter-warm-up-2027", one row per email
// (name_key and reviewer_name = the email in lower case), so a new send from the same email updates its RSVP.
// data = { sport, kids: [division key per kid], note, t: removal token, ip: IP hash for the hourly cap, confirm_at }.
// No kids' names, no parent name, nothing else.
//
// Confirmation email: OFF until bls_board_settings has key "wwu_confirm_email" with value "on" (Coach approves the exact
// words first). Sent once per RSVP, from the league Gmail as website@blslittleleague.org only (no backup sender), and at
// most WWU_CONFIRM_HOURLY an hour so the website@ send quota stays safe.
//
// Actions: wwu_rsvp (POST, the page), wwu_unsub (GET from the email opens the page's "Remove your RSVP?" step; POST
// removes the row; one-click List-Unsubscribe POST works too), wwu_report and wwu_delete (admin code, x-admin-pin).

export const WWU_REVIEW = "winter-warm-up-2027";
export const WWU_PAGE = "https://go.blslittleleague.org/bls/winter-warm-up/";
export const WWU_SHORT = "go.blslittleleague.org/warmup";
export const WWU_GW = "https://geigvuysptjvvqanumld.supabase.co/functions/v1/bls-gateway";
export const PICKER_URL = "https://registration.bluesombrero.com/50558/available-programs"; // Sports Connect program picker (every Register now button)
export const WWU_LOGO = "https://go.blslittleleague.org/bls/assets/bls-logo.png";
export const WWU_FROM = "BLS Little League <website@blslittleleague.org>";
export const WWU_CONFIRM_SETTING = "wwu_confirm_email";
export const WWU_IP_HOURLY = 8; // new RSVPs from one IP in an hour (a family updating its own RSVP does not add a row)
export const WWU_CONFIRM_HOURLY = 60;
export const MAX_KIDS = 5;
export const NOTE_MAX = 500;
const HOUR = 3600_000;

export const WWU_DATE = "Saturday, January 30, 2027";
export const SPORTS: [string, string][] = [["baseball", "Baseball"], ["softball", "Softball"], ["both", "Both"]];
// [key, sport, label]. "any" rows show for every sport choice.
export const DIVISIONS: [string, string, string][] = [
  ["bb-tee", "baseball", "Tee Ball"], ["bb-cp", "baseball", "Coach Pitch"], ["bb-aa", "baseball", "AA"], ["bb-aaa", "baseball", "AAA (Minors)"],
  ["bb-majors", "baseball", "Majors"], ["bb-5070", "baseball", "50/70 (Intermediate)"], ["bb-juniors", "baseball", "Juniors"],
  ["sb-cp", "softball", "Coach Pitch"], ["sb-aa", "softball", "AA"], ["sb-aaa", "softball", "AAA (Minors)"], ["sb-majors", "softball", "Majors"], ["sb-juniors", "softball", "Juniors"],
  ["challenger", "any", "Challenger"], ["unsure", "any", "Not registered yet or not sure"],
];
export const UNSURE = "unsure";
export const mapsUrl = (address: string) => "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(address);
export const WWU_EVENTS = [
  { sport: "baseball", label: "Baseball", place: "Allan Yorke Park Field 5", address: "7203 West Tapps Hwy E, Bonney Lake, WA 98391",
    extra: "Field 5 has its own lot at 7405 West Tapps Hwy E.", dest: "7405 West Tapps Hwy E, Bonney Lake, WA 98391", dirText: "Directions to the Field 5 lot" },
  { sport: "softball", label: "Softball", place: "Donald Eismann Elementary turf", address: "13802 Canyon View Blvd E, Bonney Lake, WA 98391",
    extra: "", dest: "13802 Canyon View Blvd E, Bonney Lake, WA 98391", dirText: "Directions" },
];

export type Mail = { to: string[]; subject: string; text: string; html: string; headers: Record<string, string> };
export type WwuData = { sport: string; kids: string[]; note: string; t: string; ip: string; confirm_at?: string };
export type WwuRow = { email: string; data: WwuData; created_at?: string; updated_at?: string };
export type WwuStore = {
  get(key: string): Promise<WwuRow | null>;
  put(key: string, data: WwuData): Promise<boolean>;
  byToken(t: string): Promise<string | null>;
  remove(key: string): Promise<boolean>;
  ipCount(hash: string, sinceIso: string): Promise<number>;
  confirmCount(sinceIso: string): Promise<number>;
  all(): Promise<WwuRow[]>;
};
export type WwuDeps = {
  store: WwuStore;
  ipHash(req: Request): Promise<string>;
  adminCode(): Promise<string>;
  setting(key: string): Promise<string>;
  send(m: Mail): Promise<{ ok: boolean; id?: string; status?: number }>;
  now?: () => number;
  token?: () => string;
  log?: (line: string) => void;
};

export const emailOk = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e);
export function divisionsFor(sport: string): [string, string, string][] {
  return DIVISIONS.filter((d) => d[1] === "any" || sport === "both" || d[1] === sport);
}
const divOf = (k: string) => DIVISIONS.find((d) => d[0] === k);
// "Baseball AA", "Softball Majors", "Challenger", "Not registered yet or not sure"
export function divLabel(k: string): string {
  const d = divOf(k);
  if (!d) return "";
  return d[1] === "any" ? d[2] : (d[1] === "baseball" ? "Baseball " : "Softball ") + d[2];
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

// Admin count: families, kids by sport and by division, not registered. Challenger and "not sure" kids count under the
// family's sport, or "either" when the family picked both.
export function wwuTotals(rows: WwuRow[]) {
  const fam = { baseball: 0, softball: 0, both: 0 };
  const bySport = { baseball: 0, softball: 0, either: 0 };
  const byDiv: Record<string, number> = Object.fromEntries(DIVISIONS.map((d) => [d[0], 0]));
  let kids = 0, unsureKids = 0, unsureFamilies = 0, confirmed = 0, last = "";
  const notes: { email: string; note: string; updated_at: string }[] = [];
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
      if (k === UNSURE) { unsureKids++; anyUnsure = true; }
    }
    if (anyUnsure) unsureFamilies++;
    if (d.confirm_at) confirmed++;
    if (d.note) notes.push({ email: r.email, note: d.note, updated_at: r.updated_at || "" });
    if ((r.updated_at || "") > last) last = r.updated_at || "";
  }
  return {
    families: rows.length, kids, families_by_sport: fam, kids_by_sport: bySport,
    kids_by_division: DIVISIONS.map((d) => ({ key: d[0], label: divLabel(d[0]), kids: byDiv[d[0]] })),
    not_registered: { kids: unsureKids, families: unsureFamilies },
    confirmations_sent: confirmed, notes, last_rsvp_at: last,
  };
}

// ---------- Family confirmation email (draft words: Coach approves before wwu_confirm_email is switched on) ----------
export const wwuUnsubUrl = (t: string) => `${WWU_GW}?action=wwu_unsub&t=${encodeURIComponent(t)}`;
const F = "-apple-system,Helvetica,Arial,sans-serif";
const NAVY = "#00013a", RED = "#cd163f", BLUE = "#1452a0", INK = "#1f2326", MUTE = "#6b7279", LINE = "#dde3ea";
const st = (size: number, weight: number, lh: number, color: string) => `font-family:${F};font-size:${size}px;font-weight:${weight};line-height:${lh};color:${color}`;
const esc = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function wwuConfirmMsg(to: string, token: string, rsvp: { sport: string; kids: string[] }): Mail {
  const u = wwuUnsubUrl(token);
  const events = WWU_EVENTS.filter((e) => rsvp.sport === "both" || e.sport === rsvp.sport);
  const kidsLine = `${rsvp.kids.length} ${rsvp.kids.length === 1 ? "kid" : "kids"}: ${rsvp.kids.map((k) => kidLabel(k, rsvp.sport)).join(", ")}`;
  const unsure = rsvp.kids.includes(UNSURE);
  const lead = "You sent an RSVP for Winter Warm Up on the BLS Little League website. Here are the details so far.";
  const text = [
    "Thanks for your RSVP", "", lead, "",
    `When: ${WWU_DATE}`, "Time: To come. We will email you once it is set.", "Cost: Free", "",
    ...events.flatMap((e) => [`${e.label}: ${e.place}`, e.address, ...(e.extra ? [e.extra] : []), `${e.dirText}: ${mapsUrl(e.dest)}`, ""]),
    "Check in at the welcome table.", "",
    `Your RSVP: ${sportLabel(rsvp.sport)}, ${kidsLine}`, "",
    ...(unsure ? [`Spring 2027 registration is open. Register for spring: ${PICKER_URL}`, ""] : []),
    "BLS Little League", "blslittleleague.org", "",
    `Plans changed, or didn't sign up for this? Remove your RSVP: ${u}`,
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
    (unsure ? `<p style="margin:18px 0 0;${st(16, 400, 1.45, INK)}">Spring 2027 registration is open.</p>` +
      `<p style="margin:10px 0 0"><a href="${PICKER_URL}" style="display:inline-block;background:${RED};color:#ffffff;text-decoration:none;${st(16, 700, 1, "#ffffff")};padding:14px 22px;border-radius:999px">Register for spring</a></p>` : "") +
    `<p style="margin:22px 0 0;${st(16, 700, 1.4, NAVY)}">BLS Little League<br><a href="https://www.blslittleleague.org/" style="color:${BLUE};font-weight:400">blslittleleague.org</a></p>` +
    `<div style="margin-top:22px;padding-top:12px;border-top:1px solid ${LINE};${st(12, 400, 1.45, MUTE)}">Plans changed, or didn't sign up for this? <a href="${esc(u)}" style="color:${BLUE}">Remove your RSVP</a>.</div>` +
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
      const { error } = await T().delete().eq("review", WWU_REVIEW).eq("name_key", key);
      return !error;
    },
    async ipCount(hash, since) {
      const { count } = await T().select("name_key", { count: "exact", head: true }).eq("review", WWU_REVIEW).eq("data->>ip", hash).gte("updated_at", since);
      return count || 0;
    },
    async confirmCount(since) {
      const { count } = await T().select("name_key", { count: "exact", head: true }).eq("review", WWU_REVIEW).gte("data->>confirm_at", since);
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

export async function wwuHandle(action: string, req: Request, url: URL, d: WwuDeps): Promise<Response | null> {
  if (!action.startsWith("wwu_")) return null;
  const now = d.now || (() => Date.now());
  const log = d.log || ((line: string) => console.log(line));
  const newToken = d.token || (() => crypto.randomUUID().replace(/-/g, ""));
  const isAdmin = async () => { const code = await d.adminCode(); return !!code && (req.headers.get("x-admin-pin") || "") === code; };

  if (action === "wwu_rsvp" && req.method === "POST") {
    const b = await readBody(req);
    if (String(b?.website ?? "").trim()) return json({ ok: true }); // spam trap filled: pretend, save nothing
    const c = wwuCheck(b);
    if ("error" in c) return json({ error: c.error }, 400);
    const hash = await d.ipHash(req);
    const since = new Date(now() - HOUR).toISOString();
    const prev = await d.store.get(c.email);
    if (!prev && (await d.store.ipCount(hash, since)) >= WWU_IP_HOURLY) return json({ error: "Too many RSVPs from here. Please try again in an hour." }, 429);
    const data: WwuData = { sport: c.sport, kids: c.kids, note: c.note, t: tokenOk(String(prev?.data?.t || "")) ? prev!.data.t : newToken(), ip: hash };
    if (prev?.data?.confirm_at) data.confirm_at = prev.data.confirm_at;
    if (!(await d.store.put(c.email, data))) return json({ error: "Could not save that. Please try again." }, 500);
    let emailed = false;
    if (!data.confirm_at && (await d.setting(WWU_CONFIRM_SETTING)).trim().toLowerCase() === "on") {
      if ((await d.store.confirmCount(since)) >= WWU_CONFIRM_HOURLY) log("[bls-mail] wwu confirm skipped: hourly cap");
      else {
        const r = await d.send(wwuConfirmMsg(c.email, data.t, data)).catch(() => ({ ok: false, status: undefined }));
        log(`[bls-mail] wwu confirm path=${r.ok ? "gmail" : "none"}${r.ok ? "" : ` gmail_status=${(r as any).status ?? "no-token"}`}`);
        if (r.ok) { data.confirm_at = new Date(now()).toISOString(); await d.store.put(c.email, data); emailed = true; }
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

  if (action === "wwu_report") {
    if (!(await isAdmin())) return json({ error: "Wrong PIN" }, 401);
    return json(wwuTotals(await d.store.all()));
  }

  if (action === "wwu_delete" && req.method === "POST") { // admin: honor a removal request by email, or clear a test row
    if (!(await isAdmin())) return json({ error: "Wrong PIN" }, 401);
    const b = await readBody(req);
    const email = String(b?.email ?? "").trim().toLowerCase();
    if (!emailOk(email)) return json({ error: "Bad email" }, 400);
    return json({ ok: await d.store.remove(email) });
  }

  return json({ error: "Unknown action" }, 400);
}
