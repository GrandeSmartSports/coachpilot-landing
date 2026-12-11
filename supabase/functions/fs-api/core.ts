// fs-api: the one door between the field scheduler's pages and the database. Pure handler, no Deno and no database
// driver in here, so the same code runs in the edge function (index.ts) and in Node 24 for the tests and the local
// preview (scripts/fs-preview.mjs), each with its own rpc and mailer.
//
// One request = one POST of JSON {call, args, token, v, rq}:
//   call    a name from calls.ts; nothing else is reachable
//   token   the session token (page storage); never logged, never echoed
//   v       the page's version; older than MIN_PAGE gets {error: "updating"} and the page reloads once
//   rq      the request number for a write (one per tap), passed through so a repeated tap changes nothing twice
// Every answer is {ok, data | error, min}. Errors are plain words (calls.ts ERRORS); anything else is "failed".
// A deadlock or a lost race is retried once, so nobody sees a failure for no visible reason.

import { CALLS, ERRORS, type Arg, type Call } from "./calls.ts";
import { codeMessage, sixDigits } from "./auth.ts";
import type { LeagueMailer } from "./lib/league-mail.ts";

export const PAGE_VERSION = 2;      // what the pages in fields/league/ send today (2: the board pass)
export const MIN_PAGE = 1;          // the oldest page this server still answers

export type RpcArg = { name: string; type: string; value: unknown };
export type Rpc = (fn: string, args: RpcArg[]) => Promise<unknown>;
export type RpcError = Error & { code?: string };
export type Deps = {
  rpc: Rpc;
  mail: LeagueMailer;
  origins?: string[];               // page origins allowed to call (CORS); empty = same origin only
  minPage?: number;
  newCode?: () => string;
  log?: (line: string) => void;     // never given a token, a code or an email
  // Keeps the sign-in mail going after the answer is sent. Default: the edge runtime's waitUntil when there is one.
  // The answer never waits for the mailbox, so a known email answers as fast as an unknown one (design section 7:
  // nobody can test which addresses are on file by timing the answer).
  defer?: (work: Promise<unknown>) => void;
};

function runtimeDefer(work: Promise<unknown>): void {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt && typeof rt.waitUntil === "function") rt.waitUntil(work);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const RETRY = new Set(["40P01", "40001"]);       // deadlock, serialization failure (a lost race)

class Refused extends Error {}

function value(arg: Arg, raw: unknown): unknown {
  if (raw === undefined || raw === null || raw === "") return null;
  switch (arg.type) {
    case "uuid":
      if (typeof raw !== "string" || !UUID.test(raw)) throw new Refused("bad_value");
      return raw.toLowerCase();
    case "date":
      if (typeof raw !== "string" || !DATE.test(raw)) throw new Refused("bad_value");
      return raw;
    case "jsonb":
      if (typeof raw !== "object" || Array.isArray(raw)) throw new Refused("bad_value");
      if (JSON.stringify(raw).length > 20_000) throw new Refused("bad_value");
      return raw;
    default:
      if (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean") throw new Refused("bad_value");
      if (String(raw).length > 2_000) throw new Refused("bad_value");
      return String(raw);
  }
}

export function errorWord(e: unknown): string {
  if (e instanceof Refused) return e.message;
  const m = String((e as Error)?.message || "").trim();
  return ERRORS.has(m) ? m : "failed";
}

export function makeHandler(deps: Deps) {
  const minPage = deps.minPage ?? MIN_PAGE;
  const newCode = deps.newCode ?? sixDigits;
  const log = deps.log ?? ((l: string) => console.log(l));
  const defer = deps.defer ?? runtimeDefer;
  const origins = new Set(deps.origins ?? []);

  const cors = (req: Request): Record<string, string> => {
    const o = req.headers.get("origin") || "";
    return origins.has(o)
      ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" }
      : {};
  };
  const answer = (req: Request, body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify({ ...body, min: minPage }), {
      status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  async function rpc(fn: string, args: RpcArg[]): Promise<unknown> {
    try {
      return await deps.rpc(fn, args);
    } catch (e) {
      if (!RETRY.has(String((e as RpcError).code || ""))) throw e;
      log(`[fs-api] ${fn}: retried once after ${(e as RpcError).code}`);
      return await deps.rpc(fn, args);              // once; a second loss reaches the page as "failed"
    }
  }

  function argsFor(call: Call, body: Record<string, unknown>, code?: string): RpcArg[] {
    const given = (body.args && typeof body.args === "object" ? body.args : {}) as Record<string, unknown>;
    return call.args.map((arg) => {
      if (arg.from === "token") return { name: arg.name, type: arg.type, value: typeof body.token === "string" ? body.token : "" };
      if (arg.from === "rq") {
        if (typeof body.rq !== "string" || !UUID.test(body.rq)) throw new Refused("bad_value");
        return { name: arg.name, type: arg.type, value: body.rq.toLowerCase() };
      }
      if (arg.from === "code") return { name: arg.name, type: arg.type, value: code };
      return { name: arg.name, type: arg.type, value: value(arg, given[arg.name.slice(2)]) };
    });
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
    if (req.method !== "POST") return answer(req, { ok: false, error: "post_only" }, 405);
    let body: Record<string, unknown>;
    try {
      const text = await req.text();
      if (text.length > 100_000) return answer(req, { ok: false, error: "bad_value" }, 413);
      body = JSON.parse(text);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    } catch {
      return answer(req, { ok: false, error: "bad_value" }, 400);
    }
    if (!(Number(body.v) >= minPage)) return answer(req, { ok: false, error: "updating" });
    const name = String(body.call || "");
    const call = Object.prototype.hasOwnProperty.call(CALLS, name) ? CALLS[name] : undefined;
    if (!call) return answer(req, { ok: false, error: "not_found" });
    if (!call.signedOut && (typeof body.token !== "string" || body.token.length < 20 || body.token.length > 200)) {
      return answer(req, { ok: false, error: "sign_in" });
    }
    try {
      if (name === "start_sign_in") {
        // Same answer whether or not the email is on file; the code is mailed only when the database says so.
        // The mail is started here and finished after the answer (defer), never awaited by the answer itself.
        const code = newCode();
        const r = (await rpc(call.fn, argsFor(call, body, code))) as { send?: boolean; to?: string };
        if (r && r.send && r.to) {
          const sending = Promise.resolve()
            .then(() => deps.mail.send(codeMessage(r.to as string, code)))
            .then((sent) => { if (!sent.ok) log(`[fs-api] sign-in code not sent: ${sent.error || sent.status || "unknown"}`); })
            .catch(() => log("[fs-api] sign-in code not sent: mail_error"));
          defer(sending);
        }
        return answer(req, { ok: true, data: { check_email: true } });
      }
      if (name === "help_sign_in") {
        // The code is shown, never stored, so a repeated tap cannot replay the first answer: each tap gets its own
        // request number here and its own working code (asking again never cancels a code already given).
        const code = newCode();
        const r = (await rpc(call.fn, argsFor(call, { ...body, rq: crypto.randomUUID() }, code))) as { ok?: boolean };
        return answer(req, r && r.ok ? { ok: true, data: { code } } : { ok: false, error: "failed" });
      }
      const data = await rpc(call.fn, argsFor(call, body));
      if (data && typeof data === "object" && "error" in (data as Record<string, unknown>)) {
        return answer(req, { ok: false, error: errorWord(new Error(String((data as Record<string, unknown>).error))) });
      }
      return answer(req, { ok: true, data });
    } catch (e) {
      const word = errorWord(e);
      if (word === "failed") log(`[fs-api] ${name}: failed (${(e as RpcError).code || "no code"})`);
      return answer(req, { ok: false, error: word });
    }
  };
}
