create table fs.board_contacts (                               -- carried from flm_contacts: role and league address only
  role text primary key,                                       -- 'Fields', 'Safety', 'Player Agent, Minors Softball'
  person_id uuid not null references fs.people,                -- a people row holding the league address, so the outbox can reach it
  sort int not null default 0,
  active boolean not null default true
);

create table fs.routes (                                       -- who owns each category, carried from the fall gateway
  category text not null,
  division_id uuid references fs.divisions,                    -- empty = any division
  owner_role text references fs.board_contacts,                -- empty for field problems: the fields crew owns them
  to_crew boolean not null default false,
  cc_roles text[] not null default '{}',
  unique nulls not distinct (category, division_id),
  check (to_crew or owner_role is not null)
);

create table fs.issues (
  id uuid primary key default gen_random_uuid(),
  ref int generated always as identity unique,                 -- 'Report 41' on the list and in messages
  season_id uuid references fs.seasons,
  category text not null default 'field_issue'
    check (category in ('field_issue','gear','practice_concern','volunteer_needed','general','schedule_approval')),
  kind text check (kind in ('safety','cannot_play','equipment','supplies')),
  site_id uuid references fs.sites,
  field_id uuid references fs.fields,
  subject text not null check (length(subject) <= 160),        -- made from kind and field: 'Safety: Lakeridge 60'
  details text check (length(details) <= 4000),
  status text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  assigned_to uuid references fs.people,
  owner_role text,                                             -- other categories: the board role that owns it
  response text,                                               -- the last reply the reporter sees
  with_owner_on date,                                          -- "Owner's job": the day the crew told the owner; the report waits in "With owners"
  closure_id uuid references fs.closures,
  team_id uuid references fs.teams,
  reported_by uuid not null references fs.people,
  reported_as text not null check (reported_as in ('coach','umpire','fields_crew','scheduler')),
  made_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  carried_from text unique,                                    -- 'flm_requests:<id>' for the fall row carried over
  check ((category = 'field_issue') = (kind is not null)),
  check (category <> 'field_issue' or site_id is not null),
  check ((status in ('resolved','closed')) = (resolved_at is not null))
);
create index issues_open on fs.issues (site_id, kind) where status in ('open','in_progress');
alter table fs.photos add constraint photos_issue_fk foreign key (issue_id) references fs.issues;
alter table fs.closures add constraint closures_issue_fk foreign key (issue_id) references fs.issues;

create table fs.issue_events (                                 -- the history under a report: one line per thing that happened
  id bigint generated always as identity primary key,
  issue_id uuid not null references fs.issues,
  at timestamptz not null default now(),
  person_id uuid references fs.people,                         -- empty only for a job
  what text not null
    check (what in ('filed','me_too','taken','assigned','reply','owner_job','status','photo','closed_field','reopened','warned','note')),
  status text,                                                 -- the status after this line
  note text,
  to_reporter boolean not null default false                   -- true: the reporter saw this line
);

insert into fs.message_kinds (kind, label, always, push_on) values
  ('field_problem_urgent', 'Safety or can''t play report, or any report on a field in use (fields crew)', true, true),
  ('field_problem',        'Field report, or one assigned to you (fields crew)',  false, false),
  ('report_answered',      'An answer to your report',                            false, false),
  ('field_warning',        'A known problem at your field',                       true,  true),
  ('field_reopened',       'A closed field is open again',                        false, true),
  ('safety_waiting',       'A safety report nobody has taken in 2 hours',         true,  true),
  ('insurance_due',        'An insurance certificate runs out soon',              false, false),
  ('field_status',         'Fields offered or booked with no agreement or no insurance cover', false, false),
  ('owner_window',         'An owner''s request window opens or closes soon',     false, false),
  ('work_day',             'Work day tomorrow (fields crew)',                     false, false),
  ('game_changed',         'A game moved, was postponed or cancelled',            true,  true),
  ('umpire_off',           'You are off a game',                                  true,  true),
  ('umpire_summary',       'Umpires taken off by a rainout or closure',           false, true)
on conflict (kind) do nothing;                                 -- the game and umpire kinds belong to later slices; whichever lands first adds them
