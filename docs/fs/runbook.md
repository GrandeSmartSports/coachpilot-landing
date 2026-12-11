# Fields runbook: go live, secrets, backup, rollback (preseason P1)

The board side of the field scheduler: database files in `fs/db/`, the `fs-api` function, the page at
`go.blslittleleague.org/fields/league/`. Nothing here runs until the owner's OK on the Friday card. Every live step
below needs that OK, dated, given to the script as `--ok "<who> YYYY-MM-DD"` (today or in the 7 days before).

## Settings and secrets (names only)

Values live in the vault and are never printed, pasted into a chat or committed.

| Name | Where | What |
|---|---|---|
| `FS_DB_URL` | this Mac's shell, for one session | the database connection string; read by `fs-db`, `fs-import-fields`, `fs-grant`, `fs-backup` |
| `FS_API_ROLE` | this Mac's shell | the database role the function's key maps to; the rights step grants `fs_api` to it and nothing else |
| `FS_DB_KEY` | function secret | the key for that role; `fs-api` calls the database with it |
| `FS_MAIL_CLIENT_ID`, `FS_MAIL_CLIENT_SECRET`, `FS_MAIL_REFRESH_TOKEN` | function secrets | the league mailbox's Gmail sign-in |
| `FS_MAIL_USER` | function secret | the sending mailbox: `scheduler@blslittleleague.org`; refused unless on blslittleleague.org |
| `FS_PAGE_ORIGINS` | function secret, optional | default `https://go.blslittleleague.org` |
| `SUPABASE_URL` | set by the platform | |

Set the function secrets with `supabase secrets set --project-ref <ref> NAME=...` typed by hand, never from a file in
this repo. `scripts/fs-deploy.sh` refuses to deploy while any of them is missing (it reads names only).

## Go live, in order (Sat Dec 12, after the OK)

1. **Read only check.** No `fs` or `fs_api` schema yet; Postgres 17.6; which extensions exist and in which schema;
   whether `pg_cron` and `pg_net` are on (for P2). Nothing written.
2. **Database:** `node scripts/fs-db.mjs up --target live --ok "Daniel 2026-12-11"`. Applies `fs/db/` in number
   order, one transaction per file, then the rights step. A changed file is refused.
3. **Expose `fs_api`** by hand: project settings, Data API, exposed schemas: add `fs_api`. Do not expose `fs`.
4. **Import:** `node scripts/fs-import-fields.mjs --target live --ok "Daniel 2026-12-11" --write --approved
   ~/Workspace/ops/bls-field-command/plan-2026-12-05/preseason-import-dry-run.txt`. It prints the list again and
   refuses unless its signature (the counts and a hash of every row) matches the list the owner approved. The list
   reads the Dec 9 Data Center add run (all 13 additional insureds Approved for 2027) and the owner contacts file.
5. **Scheduler:** `node scripts/fs-grant.mjs scheduler scheduler@blslittleleague.org --target live --ok "..."`.
   It reuses the "Scheduler" row the import made; it never adds a second person.
6. **Function secrets:** the names above.
7. **Deploy:** `scripts/fs-deploy.sh --ok "..."`: the full test suite, the secrets check, the deploy with no JWT check,
   then a signed-out call that must answer `sign_in`.
8. **Page:** merge `fs-preseason-p1` into main after checking it contains current `origin/main` (the lights out
   commits are already merged in), then push. `vercel.json` already leaves `/fields/league/` alone.
9. **Backup:** `node scripts/fs-backup.mjs --target live`. Saved to `~/Workspace/ops/bls-field-command/backups/`.
10. **First code:** sign in as scheduler@ from a phone. The code comes from scheduler@ to scheduler@; if it does not
    land, the owner signs in as website@blslittleleague.org (`fs-grant.mjs scheduler website@...`), or
    `fs-grant.mjs code scheduler@blslittleleague.org --target live --ok "..."` prints a one-time code.

## Board pass go live (branch `fs-board-pass`), in order

The board pass page calls reads that exist only once `fs/db/205_board_pass.sql`, `206_getting_in.sql` and
`207_divisions.sql` are applied and `fs-api` is redeployed: `league_overview`, `fields_page`, `todo_list`,
`league_policies`, `site_problems`, `cert_dates`, `field_views`, `field_divisions`, and the writes `set_fit` and
`clear_fits`. A page published first would show "That did not load" on Overview, Fields, every field, site and owner
page, To do, Season setup and More. So, after the owner's dated OK:

1. **Database:** `node scripts/fs-db.mjs up --target live --ok "Daniel YYYY-MM-DD"`. Applies 205, 206 and 207 (001 to
   204 are already in; a changed file is refused). 205 adds functions only; 206 replaces two of them (To do without the
   gate and restrooms and with each address nobody has checked, the Overview's site rows with their key). 207 adds two
   columns to `fs.divisions` (`also_called`, `rubber_inches`) and two to `fs.field_fits` (`set_by`, `set_at`), makes a
   division name one per sport in a season, and adds the recommendation, the reads and the changes; it replaces
   `fs.check_changes`, `fs.form` (renamed `fs.form_record`, wrapped), `fs_api.me` and `fs.book_one`, and retires
   `fs.propose_fits` (it now refuses). It writes no row. From then on every board member may change division fits and
   a field's facts and gear.
2. **Function:** `scripts/fs-deploy.sh --ok "..."`. Redeploys `fs-api` with the new calls in `calls.ts`. Its test step
   runs the phone walk (`fs/tests/pages.smoke.mjs`), which picks a playwright-core with an installed browser from the
   npx cache by itself (`FS_PLAYWRIGHT` chooses one). The page now live keeps working on the new function: every call
   it makes is still there.
3. **Page:** only then merge `fs-board-pass` into main (after checking it contains current `origin/main`) and push.
   The new page sends version 2; `MIN_PAGE` stays 1 until the new page is the only one in use.
4. **Backup:** `node scripts/fs-backup.mjs --target live`.

**Divisions:** the Spring 2027 divisions come in through the fields import (`--divisions`, on by default:
`~/Workspace/ops/bls-fields/divisions-2027.json`, 13 rows with their sizes). The divisions are in the dry run and in
its signature, so a list approved before Dec 11 (evening) no longer matches: make the dry run again for the owner's
OK, then the live write as in "Go live, in order", step 4 (Import). Until it runs, the Divisions row reads "None on file for this season
yet".

**Never fill `fs.field_fits` by hand or by script.** After 207 a row there is one person's choice for one field and
one division, so a bulk fill would freeze every field as "Changed" by nobody and stop it following its sizes. That is
why 207 makes `fs.propose_fits` refuse. If rows with no `set_by` ever appear on the live database, list them first
(`select * from fs.field_fits where set_by is null`), then, with the owner's OK, delete them and run a backup.

**Bookings and divisions (January):** a coach books practice only where the division plays now (a person's choice,
else the recommendation). The 3 fields with no base pegs (Lake Jane, Sprouts Holler, Cedar View) and the 6 fields
whose base size is not known take no practice bookings until a board member sets their divisions or adds the base
size. Check both lists on Overview, Divisions, before booking opens.

Rollback: revert the merge on main and push. The old page works on the new function and database (205 only adds
functions; 206 only adds a key to the Overview's site rows and changes which getting-in facts To do asks for; 207's
columns are empty or optional and every call the old page makes is still there), so nothing else needs undoing. One
thing stays: after 207 the database lets a board viewer change a field's facts and gear (the old page shows them no
Edit button); take that right back only with a new file, never by editing 207.

The site locations (Dec 11) reach the live database through the fields import, not through a file here: the import's
dry run now reads `site-locations.json` and lists every address, map pin and parking line, and its signature covers
them. A list approved before Dec 11 no longer matches, so make the dry run again for the owner's OK before the live
write (the review pass the same day shortened eight parking lines and wrote Sprouts Holler's corner with "&", so a
list made before that no longer matches either). The pictures ship with the page (`fields/league/sites/`, about
6.6 MB; a list of every site loads only the thumbs, about 130 KB).

## Backups until P3

Run `node scripts/fs-backup.mjs --target live` after every live write session (the import, a grant, a batch of
edits). It reads every `fs` table in one read-only transaction and writes one JSON file, mode 600, outside this repo.
Session and sign-in code hashes are left out on purpose. P3 replaces this with the nightly restored backup.

## When league mail is down

`node scripts/fs-grant.mjs code <email> --target live --ok "..."` prints a one-time code (15 minutes, once), logged
as setup. Read it to the person; never email or text it from another account.

## Rollback (only with the owner's OK)

- **Page:** revert the merge commit on main and push; `/fields/league/` stops being served. The fall tool's lights
  out note is not affected.
- **Function:** `supabase functions delete fs-api --project-ref <ref>`.
- **Database:** take a backup first, then `drop schema fs_api cascade; drop schema fs cascade;`. Nothing outside these
  two schemas is created by these files, so nothing else changes. Remove `fs_api` from the exposed schemas.

## Proof on Postgres 17

`npm --prefix fs run test:pg17` builds a throwaway Postgres 17 (Homebrew `postgresql@17`) in a temp folder, with
the extensions in their own schema as on the hosted project, and runs the 137 design checks, the board tests, the
sign-in tests and the import tests on it. The folder is deleted after.
