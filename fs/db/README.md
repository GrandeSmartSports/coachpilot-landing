# fs/db: the Fields database files

Numbered SQL files for the field scheduler's database: schema `fs` for tables, schema `fs_api` for the calls the
`fs-api` function makes (one call per person action). No row policies: each `fs_api` call checks who is asking.

- **Live server:** Postgres 17.6 (read Dec 8, 2026). Extensions live in their own schema there, while every `fs_api`
  call pins `search_path = fs, pg_temp`; the tests build both ways (`hosted` and `plain`).
- **Tests:** an in-memory Postgres (PGlite 0.6.3). `npm --prefix fs test`. No league data: every test name is made up.
  `npm --prefix fs run test:pg17` runs the design checks, sign-in, board, import and router tests again on a
  throwaway real Postgres 17 (Homebrew `postgresql@17`, unix socket only, time zone UTC as hosted).
- **Runner:** `node scripts/fs-db.mjs up` (in memory) or `plan`. `--target live` refuses without the owner's dated OK
  and the settings below. Never `supabase/migrations/`.

## Settings (names only; values live in the vault and are never printed or committed)

- `FS_DB_URL`: the database connection string for `--target live`.
- `FS_API_ROLE`: the database role the `fs-api` function's key maps to on the hosted project. The rights step grants
  `fs_api` to this role and nothing else. In memory any plain name works (the tests use `fs_api_caller`).
- `FS_LAYOUT` (tests only): `hosted` (default) or `plain`.
- `FS_DESIGN_DIR` (tests only): where the design files are, for the byte-for-byte check; absent = pending.

## Rules

1. A file, once applied, never changes. The runner refuses a changed or missing file: write a new numbered file.
2. Each file runs in its own transaction, then the rights step (`rights.sql`) runs in the same transaction, so a
   new table is never reachable and a new `fs_api` call is reachable only by the API role.
3. The rights step names the API role only as `{{api_role}}`; the runner fills it from `FS_API_ROLE`. The role's
   name is never written in this repo.
4. Numbering: `0xx` and `1xx` lane A (the design's own files and sign-in), `2xx` lane B (the board), `jobs/` apart
   (live only). A new lane A file never reads a lane B table, so a lane A file numbered below an applied lane B file
   is safe to apply later (the runner notes it).
5. Additive only from here: new tables and functions. January's coach side changes no table in these files.
   One exception, by the owner's decisions of Dec 11: lane B's `207_divisions.sql` drops the constraint
   `divisions_season_id_name_key` (a name is one per sport in a season now) and replaces lane A's `fs.book_one` (008:
   practice booking reads `fs.fit_now`, the fit that holds now, instead of requiring a stored row), `fs_api.me` (014:
   adds `facts`) and `fs.propose_fits` (109: refuses), and lane B's `fs.check_changes` and `fs.form` (203). Any later
   file that touches `book_one`, `me` or `propose_fits` carries 207's version forward: rebuilt from the design,
   `book_one` would refuse every coach (`field_fits` holds people's changes only) and `me` would hide the Change
   links. `divisions.test.mjs` checks both.

## Files

| File | What | From |
|---|---|---|
| 001_base_tables.sql | league, seasons, divisions, people, roles, fields, teams, team_coaches, field_fits | design-draft.md sql block 1, as written |
| 002_permits_held.sql | permits, daylight, held | block 2 |
| 003_calendar.sql | games, series, calendar (the field rule), guests, assignments, busy | block 3 |
| 004_calendar_rules.sql | the held time guard, the busy sync | block 4 |
| 005_open_times.sql | fs.open_times | block 5 |
| 006_stretches.sql | stretches, the leftover clock | block 6 |
| 007_sessions_outbox_log.sql | sessions, request numbers, message kinds, outbox, log, whoami | block 7 |
| 008_book_practice.sql | booking | block 8 |
| 009_post_division.sql | posting a division | block 9 |
| (rights.sql) | the rights step, run after every file | block 10, with field master block 10 |
| 011_cancel_list.sql | the cancel list | block 11 |
| 012_umpires.sql | umpires, levels, days off, take a spot | block 12 |
| 013_claim_messages.sql | the message worker's claim | block 13 |
| 014_sign_in.sql | sign-in codes and the sign-in calls | new (design section 7 names `fs.login_codes`) |
| 101_roles_owners_sites_locks.sql | fields_crew and on call, owners, sites, lock codes | field-master-design.md sql block 1 |
| 102_fields_gear_photos.sql | field facts, the park trigger, gear, photos | block 2 |
| 103_permits_rules_insurance.sql | permit owner and statuses, fs.offered, permit_fields, owner rules, certificates, fs.covered | block 3 |
| 104_closures.sql | closures, rain out, Undo | block 4 |
| 105_issues.sql | board contacts, routes, issues, issue events, field message kinds | block 5 |
| 106_prep_supplies_work_days.sql | prep items and checks, supplies, work days | block 6 |
| 107_field_api.sql | site page, codes, report a problem, work a report, warn, close, reopen, photos, prep | block 7 |
| 108_timed_notes.sql | safety waiting, insurance due, field status | block 8 |
| 109_feed.sql | usable held time, the guard and open times on it, cancel list, propose fits | block 9 |
| 201_needs.sql | needs, need_fields, need_events | new |
| 202_insurance.sql | the league's policies and its additional insureds; Delivered writes the certificate | new |
| 203_board_api.sql | the board reads and edits | new |
| 204_owner_contacts.sql | owner contacts: several per owner, board side only; add and change by Scheduler and fields crew | new (owner's request, Dec 9) |
| 205_board_pass.sql | the board pass reads: Overview, the Fields tab, To do (worked out from the field and site records), the league's policies, a site's open problems (one definition for every screen), the day each certificate was entered; reads only, functions only | new (owner's request, Dec 11) |
| 206_getting_in.sql | To do stops asking for a site's gate and lot and its restrooms (they may never be known; optional on the site page) and lists an address on file that nobody has checked as one to check (`address_check`, as Season setup's "Missing facts" counts it); the Overview's site rows carry the site key (for its aerial picture). Replaces `fs.site_blanks` and `fs_api.league_overview` from 205; no table, no row | new (owner's word, Dec 11) |
| 207_divisions.sql | divisions on fields (approved preview and the owner's decisions, Dec 11): divisions get `also_called` and `rubber_inches`, and a name is one per sport in a season; `fs.field_fits` keeps people's changes only (`set_by`, `set_at`; no row: the field follows the recommendation); the recommendation is worked out on every read (`fs.fit_rec`: base distance must match; games on a games field when there is no pitcher or a rubber matches; a nail down rubber matches no distance; no base pegs and an unknown base get nothing); every board member may change division fits and a field's facts and gear (`fs.my_keys`, read by the forms and the edits); reads `field_views`, `field_divisions`; changes `set_fit`, `clear_fits`, each logged with who, when, before and after. Replaces `fs.check_changes`, `fs.form` (kept as `fs.form_record`), `fs_api.me` (adds `facts`) and `fs.book_one` (practice booking reads the fit that holds now); retires `fs.propose_fits` (refuses: `not_used`). No row written | new (owner's decisions, Dec 11) |

`fs.schema_log` (which files are applied, with checksums) is made by the runner before the first file.

## The calls (fs_api)

Signed out: `start_sign_in(email, code)` returns `{send, to}`; the router makes the six digits, mails them only when
`send` is true, and answers the phone the same either way. `finish_sign_in(email, code, person)` returns
`{token, person}`, `{choose: [...]}` (one email, several people) or `{error: 'wrong_code'}` (every failure).

Signed in (first argument the session token; writes take a request number second):

| Call | Who | Returns |
|---|---|---|
| `me` | anyone signed in | name, roles, board yes or no, edits `all`, `fields` or `none`, `facts` (may change field facts, gear and division fits: every board member), tabs |
| `sign_out`, `sign_out_everywhere` | anyone | |
| `sign_out_person`, `help_sign_in(person, code)` | Scheduler | |
| `board_status(now)` | board side | Status lines: key, level (red, amber, info), text, opens, ref |
| `fields_list(chip, now)` | board side | chips all, warnings, missing, inactive: sites with field cards |
| `field_board(field, now)` | board side | one field, active or not: card, site, owner and insurance, gear, requests, needs, last edits |
| `owners_board(now)` | board side | Needs you, owner cards, policies, unmatched insured names |
| `needs_list(chip, now)` | board side | chips open, overdue, mine, done, all: grouped by kind |
| `edit_form(kind, id)` | board side | kinds field, site, owner, permit, gear (id = field), need, insured_name, certificate |
| `edit_field`, `edit_gear(field, item, changes)` | Scheduler, fields crew; every board member for a field's facts (base paths, rubber, nail down, bases, lights, surface, games or practice) and its gear (207) | the change before and after, the fresh form |
| `edit_site` | Scheduler, fields crew | the change before and after, the fresh form |
| `add_need(need)`, `work_need(need, action, note, changes)` | Scheduler, fields crew | the need card |
| `edit_owner`, `set_permit`, `add_certificate`, `set_certificate`, `set_insured_name`, `add_insured_name` | Scheduler | |
| `owner_contacts` | board side | every owner with its current contacts, `needed` when it has none, `can_edit` |
| `add_owner_contact(owner, contact)`, `edit_owner_contact(contact, changes)` | Scheduler, fields crew | the contact; "No longer the contact" is `active: false`, never a delete |
| `league_overview(now)` | board side | the season and its first and last day, fields and sites in use, closed now, open problems, the league picture (base distances, rubbers, lights, use), the sites, To do counts |
| `fields_page(now)` | board side | every site with its fields (in use or not): short facts line, closed now, open problems; no paperwork status |
| `todo_list` | board side | blank field information only, by site: getting-in facts, base distance, pitching rubber, bases, lights, gear; empties as facts are filled in |
| `league_policies` | board side | the league's policies, newest first, with where each was read |
| `field_views` | board side | the season's divisions (sport, name, other name, base and rubber distances), the sites in use, every field in use with its facts, `why` (`sizes`, `pegs`, `nail` or empty) and per division its recommendation (`rec`) and any person's choice (`mine`: value, who, when); `can_change` |
| `field_divisions(field)` | board side | one field: each division with `rec`, `mine`, `fit` (what holds now), who and when; `why`; the change list (fact, gear and division changes from `fs.log`, newest first); `can_change` |
| `set_fit(field, division, choice)`, `clear_fits(field)` | every board member | choice `no`, `p`, `g`, `both` or `rec` (back to recommended); the recommended answer clears a choice; one log line per change; a division of another season is `not_found` |
| `site_page`, `show_codes`, `report_problem`, `work_issue`, `close_field`, ... | as the design says | unchanged design calls |

Board side = Scheduler, fields crew, viewer, umpire lead. Coaches, umpires and strangers get `not_allowed` on every
board call. Errors are plain words: `sign_in`, `not_allowed`, `not_found`, `bad_change`, `bad_value`,
`nothing_to_change`, `say_why`, `say_what`, `pick_a_kind`, `not_crew`, `not_open`, `still_open`, `pick_an_owner`.

## The import (`scripts/fs-import-fields.mjs`, `fs/lib/import-fields.mjs`)

Loads owners, sites, fields, gear, requests, owner rules, the league's policies, additional insureds, certificates,
supplies and needs from files read by path in `~/Workspace/ops` (the fields master file, the district's requests and
dates exports, the Data Center insurance read and the import map, which is design section 7 as data). League data never
lives in this repo; `fs/tests/fixtures/import` is a made-up league in the same shape.

- Always prints the list first (counts, conflicts and unknowns, then every row). Writes only with `--write` (`--apply`
  is the same).
- Matches on stable keys; only adds rows and fills empty columns ("unknown" counts as empty); never overwrites a value
  edited in the tool; never deletes; never touches held time. A second run adds nothing.
- `--preview` (in memory): applies to the throwaway database, proves a second run adds nothing, shows the Status board.
- `--target live`: the owner's dated OK and `FS_DB_URL`; `--write` also needs `--approved <saved list>` and refuses if
  the signature differs: the counts and a hash of every row, so a list with the same counts but other rows is refused.
- Sources by default (`OPS_SOURCES`): the Dec 9 Data Center read, the Dec 9 add run (all 13 additional insureds
  Approved for 2027; `--insurance-after none` leaves it out) and the owner contacts file (`--contacts none`).
- Divisions (Dec 11): `~/Workspace/ops/bls-fields/divisions-2027.json` (`--divisions`, `none` to leave it out): the
  season's divisions as families see them with Little League's base and rubber distances, matched on season, sport and
  name; sizes and the other name fill only while empty. Listed in the dry run (DIVISIONS) and in the signature; the
  in-memory check also prints each division's recommended games and practice fields. Nothing about fits is imported.
