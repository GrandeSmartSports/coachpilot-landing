# Fields board page: sign-in, the fs-api router and the local preview (preseason P1)

The board side of the field scheduler: `fields/league/` (the page), `supabase/functions/fs-api/` (the one door to the
database), `supabase/functions/fs-api/lib/league-mail.ts` (the league mail driver). Nothing here is live until go live.
Go live steps, secrets and rollback: `docs/fs/runbook.md`.

## Run the local preview

```
npm --prefix fs install          # once
node scripts/fs-preview.mjs      # then open http://127.0.0.1:8787/fields/league/
```

- An in-memory database built from `fs/db`, loaded by the fields import from the ops files (the same list the dry
  run prints). It is gone when the preview stops. Nothing live is read or written.
- Sign in as `scheduler@blslittleleague.org` (the Scheduler, as at go live), `crew.test@example.org` (fields crew) or
  `viewer.test@example.org` (board viewer). The code prints in the terminal; a fake mailbox keeps it. No email is sent.
- `node fs/tests/pages.smoke.mjs` walks the page in headless Chromium at 360 and 390 wide, light and dark, and saves
  pictures to `~/Workspace/ops/bls-field-command/plan-2026-12-05/preseason-shots/` (never the repo; `FS_SHOTS` sets
  another folder outside it).

## The router (`supabase/functions/fs-api/`)

| File | What |
|---|---|
| `calls.ts` | every call the pages can make, and the `fs_api` function each becomes; nothing else is reachable |
| `core.ts` | the pure handler: page version check (`updating`), session token, request numbers, one retry on a deadlock or lost race, plain error words. The sign-in mail is sent after the answer (`EdgeRuntime.waitUntil`), so a known email answers as fast as an unknown one |
| `auth.ts` | the six digits and the sign-in email (league name on top, the code, one line) |
| `rpc-postgrest.ts` | the live call: `rest/v1/rpc/<function>` with `Content-Profile: fs_api` and the function's own key |
| `lib/league-mail.ts` | the league mail driver: Gmail as the league mailbox, From "BLS Little League", nothing outside blslittleleague.org |
| `fake-mail.ts` | the local mailbox for tests and the preview |
| `index.ts` | the Deno entry; answers `not_ready` until its settings exist |

One request is one POST of `{call, args, token, v, rq}`; every answer is `{ok, data | error, min}`. A page older than
`MIN_PAGE` gets `updating` and reloads once. A write without a request number is refused. Help sign in makes a new
request number per tap, so the code shown always works.

## Settings (names only; values live in the vault, never printed or committed)

`SUPABASE_URL` (platform), `FS_DB_KEY`, `FS_MAIL_CLIENT_ID`, `FS_MAIL_CLIENT_SECRET`, `FS_MAIL_REFRESH_TOKEN`,
`FS_MAIL_USER` (must be on blslittleleague.org), `FS_PAGE_ORIGINS` (default `https://go.blslittleleague.org`).

## Not in this run

Deploying the function, setting its secrets, adding `fs_api` to the exposed schemas, publishing the page: all go live
steps, after the owner's OK (preseason plan, "Go live, Sat Dec 12").
