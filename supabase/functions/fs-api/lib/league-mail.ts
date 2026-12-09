// League mail driver: the league's own Google mailbox through the Gmail API, lifted from bls-gateway/index.ts
// (gmailToken and gmailSend, lines 111 to 141), made a module so the field scheduler's functions share one sender.
//
// - From is always "BLS Little League <address>", and the address must be on the league's domain
//   (blslittleleague.org). Anything else is refused before a token is asked for.
// - No backup sender: no Resend, nothing from coachpilot.org or cueops.io. A message the mailbox does not take is
//   reported as not sent, and the caller decides what the person sees.
// - Pure TypeScript with fetch injected, so Deno runs it in the edge function and Node 24 runs it in the tests.
// - Settings come in as a plain object; the caller reads them from its own secrets and never prints them.

export type LeagueMailConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  user: string;                       // the league mailbox that sends, e.g. scheduler@<league domain>
  fromName?: string;                  // default "BLS Little League"
  domain?: string;                    // default "blslittleleague.org"
  replyTo?: string;                   // default: the sending mailbox
  timeoutMs?: number;                 // default 10 s per call
};
export type LeagueMessage = { to: string[]; subject: string; text: string; html: string; headers?: Record<string, string> };
export type SendResult = { ok: boolean; id?: string; status?: number; error?: string };
export type LeagueMailer = { from: string; send: (m: LeagueMessage) => Promise<SendResult> };
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export const LEAGUE_DOMAIN = "blslittleleague.org";
export const LEAGUE_NAME = "BLS Little League";

const enc = new TextEncoder();
function b64(s: string): string {
  const bytes = enc.encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const b64url = (s: string) => b64(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const b64lines = (s: string) => (b64(s).match(/.{1,76}/g) || [""]).join("\r\n");   // MIME lines stay under 998 chars
const plainAddr = (s: string) => /^[^\s@<>",]+@[^\s@<>",]+\.[^\s@<>",]+$/.test(s);

// The one rule the league row also holds: a sender outside the league's domain is refused.
export function leagueFrom(user: string, domain = LEAGUE_DOMAIN, name = LEAGUE_NAME): string {
  const u = String(user || "").trim().toLowerCase();
  if (!plainAddr(u) || u.split("@")[1] !== domain.toLowerCase()) throw new Error("sender_not_league");
  if (/[\r\n<>"]/.test(name)) throw new Error("sender_not_league");
  return `${name} <${u}>`;
}

export function buildMime(from: string, replyTo: string, m: LeagueMessage, boundary: string): string {
  const to = m.to.filter(plainAddr);
  if (!to.length) throw new Error("no_recipient");
  const extra = Object.entries(m.headers || {})
    .filter(([k, v]) => /^[A-Za-z0-9-]+$/.test(k) && !/[\r\n]/.test(String(v)))
    .map(([k, v]) => `${k}: ${v}`);
  return [
    `From: ${from}`, `To: ${to.join(", ")}`, `Reply-To: ${replyTo}`, `Subject: ${encWord(String(m.subject || "").replace(/[\r\n]+/g, " "))}`,
    "MIME-Version: 1.0", ...extra,
    `Content-Type: multipart/alternative; boundary="${boundary}"`, "",
    `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64lines(String(m.text || "")),
    `--${boundary}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64lines(String(m.html || "")),
    `--${boundary}--`, "",
  ].join("\r\n");
}

export function leagueMail(cfg: LeagueMailConfig, fetchImpl: Fetch = fetch): LeagueMailer {
  const from = leagueFrom(cfg.user, cfg.domain || LEAGUE_DOMAIN, cfg.fromName || LEAGUE_NAME);   // refuses first
  const replyTo = cfg.replyTo ? leagueFrom(cfg.replyTo, cfg.domain || LEAGUE_DOMAIN, cfg.fromName || LEAGUE_NAME) : from;
  const timeout = cfg.timeoutMs || 10_000;
  let tok: { token: string; exp: number } | null = null;

  async function token(): Promise<string | null> {
    if (tok && tok.exp > Date.now() + 60_000) return tok.token;
    if (!cfg.clientId || !cfg.clientSecret || !cfg.refreshToken) return null;
    const res = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: cfg.refreshToken, grant_type: "refresh_token" }).toString(),
      signal: AbortSignal.timeout(timeout),
    }).catch(() => null);
    if (!res || !res.ok) return null;
    const j = await res.json().catch(() => ({}));
    if (!j.access_token) return null;
    tok = { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
    return tok.token;
  }

  async function send(m: LeagueMessage): Promise<SendResult> {
    let mime: string;
    try {
      mime = buildMime(from, replyTo, m, "b" + crypto.randomUUID().replace(/-/g, ""));
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const t = await token();
    if (!t) return { ok: false, error: "mail_down" };
    const res = await fetchImpl("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: b64url(mime) }), signal: AbortSignal.timeout(timeout),
    }).catch(() => null);
    if (!res || !res.ok) {
      if (res?.status === 401) tok = null;
      return { ok: false, status: res?.status, error: "not_sent" };
    }
    const j = await res.json().catch(() => ({}));
    return { ok: true, id: j?.id };
  }

  return { from, send };
}
