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
  pictures to `~/Workspace/ops/bls-field-command/board-pass-2026-12-11/shots/` (never the repo; `FS_SHOTS` sets
  another folder outside it, the divisions pass used `.../shots-divisions/`; `FS_PLAYWRIGHT` points at a
  playwright-core whose browser is installed). It walks the fields card, lists, division pages and the grid at 1300
  wide too, and a viewer's changes (Add a field with Undo, Not this and Put back, a division on a field, a base size).

## The screens (board pass, Dec 11)

Up front: what rarely changes (owner contacts, how to book, sites and fields, field facts, getting in, gear) and what
the board keeps current itself (closures, open problems). Paperwork status (requests, insurance, additional insureds,
the stored needs) goes stale when nobody updates it, so it waits on one Season setup page and in each owner's folded
Paperwork, every item with its date (or "Date not on file") and a link to where the truth lives.

| Tab or page | Route | Reads |
|---|---|---|
| Overview | `#/overview` (`?open=divisions`, `bases`, `rubber`, `use`, `lights`, `surface`: the row open) | `league_overview` (206: each site row with its key, for its picture), `field_views` (207) |
| A list | `#/list/<fact>/<value>`: `bases/60`, `rubber/43`, `rubber/nail`, `use/practice`, `lights/unknown`, `surface/turf`, `divisions/sizes`, `divisions/pegs` | `field_views` |
| A division | `#/division/<id>` | `field_views` |
| Every division by every field | `#/grid?sport=baseball` (`softball`, `challenger`) | `field_views` |
| Fields | `#/fields?f=60` (filters: base distance, `lights`, `practice`, `off`) | `fields_page` |
| Field page | `#/field/<id>` | `field_board`, then `site_page` (site in use) or `edit_form(kind site)`, `site_problems` and `field_divisions(field)` (207) |
| Site page | `#/site/<id>` | `fields_page`, `owner_contacts`, `site_problems`, then `site_page` or `edit_form(kind site)` |
| Owners | `#/owners` | `owners_board` |
| Owner page | `#/owner/<id>` (`?paperwork=open` opens the fold) | `owners_board`, `owner_contacts`, `fields_page`, `cert_dates` |
| To do | `#/todo` | `todo_list` (206: a site's blanks are address, an address to check, parking and storage) |
| Season setup | `#/setup` | `board_status`, `owners_board`, `league_policies`, `needs_list(chip all)`, `owner_contacts`, `cert_dates` |
| More | `#/more` | `league_policies` |

## The fields card and divisions (approved preview and the owner's decisions, Dec 11)

The approved "Field Views and Divisions" preview (`~/Workspace/ops/bls-field-command/field-views-2026-12-11/`) ported
into the board: `js/fieldviews.js` (the model, no page in it, so the tests read the same code), `js/views/thefields.js`
(the Overview card, the lists, the sheets), `js/views/division.js` (a division's page, the grid, a field's Divisions),
styles from the preview's `final.css` at the end of `app.css`. Database: `fs/db/207_divisions.sql`.

- **Overview, "The fields":** six closed rows, Divisions first, then base paths, pitching rubber, games or practice,
  lights and surface; one open at a time, its heading kept under the top bar, the open row in the link. A fact row
  opens into tiles with counts and "Not known, N fields to fill in"; Divisions opens into a tile per division by sport
  ("Games 1, practice 26"), "See all in one grid", "Sizes needed" (base distance not known) and, as its own group, the
  fields with no base pegs ("3 fields with no base pegs: set by hand").
- **Lists:** chips with counts (every distance has one, 43 ft at 0 dimmed), Share, "Add a field" (search by site, one
  plain confirm saying what changes, Undo) and "Not this" on every row of a one value list; Add on every row of a Not
  known list (and of Sizes needed). Surface and games or practice are always on file (the database keeps one), so
  their Not known lists say "Known on all 36 fields" and have no "Not known" answer. Sizes needed and No base pegs are
  two lists with no chip row between them (a size to fill in is not a field set by hand); each No base pegs row has
  "Set divisions", which opens that field's divisions.
- **Divisions:** recommended from the sizes on every read by the database (`fs.fit_rec`), never stored, never
  confirmed. A person's No, Practice, Games or Both for one field and one division is stored with who and when and
  stays through size changes; picking the recommended answer, Put back and Back to recommended clear it. A nail down
  rubber is its own category: it matches no division's rubber, so with no distance on file a division with a pitcher
  is practice only there and a games and practice field's card says "Nail down rubber: games set by hand" (a practice
  only field has no games to set, so it says nothing); a field with distances too uses them. No base pegs: nothing
  recommended, "No base pegs: divisions set by hand", and every "back to recommended" there is "Clear" instead.
  `fs.propose_fits` (109) is retired by 207: it refuses ("not_used").
- **Division page:** sizes, "Plays on N fields, games on M" (its two lists added up), Games here and Practice only
  here, each with Add a field and Not this (on Games it asks No or Practice only), Taken off with Put back (Clear on a
  no pegs field), a link to the size's list when no field has the division's rubber (softball Juniors, 43 ft), Sizes
  needed.
- **Field page:** each fact with Change (Add when blank), opening that fact's sheet; the toast says what moved
  ("Saved. Softball Majors now games and practice."); "Changed today by <name>" and a tap for the change list (from the
  stored history); the Divisions card (Games and Practice only chips, Challenger on a row of its own, Taken off, "N
  changes by <name>", Change: every division with No, Practice, Games, Both, the recommended answer labelled, a tap
  saves at once, Back to recommended for one, "All back to recommended" under the list for the whole field, "Clear"
  and "Clear all" on a no pegs field). Changes read as what is now and what was: "Baseball Tee Ball: now games and
  practice (was not here)", "Baseball Juniors: taken off (was games and practice)", "set to practice only" where
  nothing was set; the add list says "Not here", never a bare "No". Getting in still opens with the address and
  Directions. On phones the Divisions card is under Getting in; on wide screens under the facts. Edit field (all the
  facts, notes and the rest) stays with the Scheduler and the crew; Edit gear is for every board member.
- **Who may change:** every board member (Scheduler, crew, viewer, umpire lead) may change division fits, a field's
  facts and its gear; To do offers them Add on field and gear items. Owners, requests, insurance and contacts as
  before; a site's getting in stays with the crew and the Scheduler.
- **Undo:** a change of its own through the same call, saved with who and when; a later change takes an Undo away.
- **Back:** the phone's Back closes an open sheet and stays on the page (opening a sheet adds one history step, as
  the full size picture does); a step back to a page lands where it was left (each page's scroll place is kept by its
  link); a step forward starts at the top. Close, Done and Undo are 44px squares to tap.

## Site locations and pictures (Dec 11)

- **Where they come from:** `~/Workspace/ops/bls-fields/site-views-2026-12-11/site-locations.json`, one record per
  site in use (address and its source, confidence, map pin, parking line and its confidence, the checked picture).
  The fields import (`--locations`, on by default) fills only blank columns: `address` (`address_confirmed` only at
  high confidence), `lat` and `lng` (`pin_confirmed` only when the picture was checked), `parking_note` (high or medium
  confidence only). A value on file, or a pin set at the field, is never overwritten. The dry run lists each site's
  address, pin and parking line, and they are in the list's signature, so a live write refuses a list made without them.
- **Pictures:** `fields/league/sites/<key>.jpg` (1200 by 900), `<key>-small.jpg` (480 by 360) and `<key>-thumb.jpg`
  (160 by 120, about 6 KB, for list rows), listed with the month each was flown in `fields/league/js/aerial.js`. USDA
  NAIP 2023 aerial imagery, public domain; the credit line ("Aerial image: USDA National Agriculture Imagery Program
  (NAIP), August 2023. Public domain.") sits under every picture shown large. The site page has its picture on top (a
  tap opens it full size, a tap there zooms in; Close, Escape or the phone's Back closes it and focus returns to the
  picture). The field page shows the address and Directions first, so they are on the first screen on the way to a
  field, and its site's picture under them. Overview site rows and the Fields and owner site heads show the thumb.
  Only pictures checked against the site are shown: Donald Eismann Elementary has none for now (the newest public
  picture, Aug 2023, is from before the turf went in), so it keeps the plate.
- **Directions:** under every known address, `https://www.google.com/maps/dir/?api=1&destination=<the address>`
  (the phone's maps app on iPhone and Android). The address shows as plain text too. A site with no street number is
  written as a corner with "&" ("Village Pkwy E & 190th Ave E, ..."). People who may edit see "Not checked" beside
  Directions while nobody has checked the address at the site (a tap opens Edit site), and To do lists it as an
  address to check. January's coach pages leave an address off until it is checked (and Lake Jane Park's until the
  HOA agrees).
- **Gates and restrooms may not be known** (owner, Dec 11): they are not on To do (`fs/db/206_getting_in.sql`). On the
  site and field pages they show when known, "+ Add" for people who may edit, and nothing for everyone else.

Links saved before the pass still land: `#/status` opens Overview and `#/needs` opens To do. The server's `me` still
names the tabs `status` and `needs`; the page maps them. The stored needs are read only now (listed on Season setup,
each with its note and due day; the summary leaves out their counts, which nobody could change from the page).

Open problems have one definition on every screen (`fs.open_problems`: open or in progress field reports at a site in
use); Overview, the Fields marks and the Field and Site pages (`site_problems`) all read it, word a problem the same
way (the reporter's words first, then its kind and the day it came in, in league time) and never show a report number.
A field's notes (copied from the sheet, often status) wait in a folded Notes section at the bottom of its page, with
the day they last changed in the tool or "Date not on file". The season label (next, this or last season) comes from
today and the season's first and last day.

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
