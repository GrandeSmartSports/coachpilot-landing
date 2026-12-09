// fs-api edge function (Deno). Deployed by scripts/fs-deploy.sh with no JWT check: the pages carry their own
// session token, and the function answers "sign_in" to anyone without one.
//
// Secrets, by name only (values live in the vault and are never printed or committed):
//   SUPABASE_URL            the project address (set by the platform)
//   FS_DB_KEY               the database key whose role alone may run fs_api (fs/db/README.md, Settings)
//   FS_MAIL_CLIENT_ID, FS_MAIL_CLIENT_SECRET, FS_MAIL_REFRESH_TOKEN
//                           the league mailbox's Gmail sign-in (scheduler@ by default)
//   FS_MAIL_USER            the sending mailbox; refused unless it is on blslittleleague.org
//   FS_PAGE_ORIGINS         comma separated page origins; default https://go.blslittleleague.org
// Missing settings: every call answers "not_ready" and nothing is sent.

import { makeHandler } from "./core.ts";
import { postgrestRpc } from "./rpc-postgrest.ts";
import { leagueMail } from "../_shared/league-mail.ts";

const env = (k: string) => Deno.env.get(k) || "";
const ready = env("SUPABASE_URL") && env("FS_DB_KEY") && env("FS_MAIL_USER");

const handler = ready
  ? makeHandler({
    rpc: postgrestRpc(env("SUPABASE_URL"), env("FS_DB_KEY")),
    mail: leagueMail({
      clientId: env("FS_MAIL_CLIENT_ID"), clientSecret: env("FS_MAIL_CLIENT_SECRET"),
      refreshToken: env("FS_MAIL_REFRESH_TOKEN"), user: env("FS_MAIL_USER"),
    }),
    origins: (env("FS_PAGE_ORIGINS") || "https://go.blslittleleague.org").split(",").map((s) => s.trim()).filter(Boolean),
  })
  : (_req: Request) =>
    Promise.resolve(new Response(JSON.stringify({ ok: false, error: "not_ready" }), {
      status: 503, headers: { "Content-Type": "application/json" },
    }));

Deno.serve(handler);
