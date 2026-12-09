create extension if not exists btree_gist;
create extension if not exists citext;
create schema if not exists fs;        -- tables: no page, public key or master key reads these directly
create schema if not exists fs_api;    -- the only door: one function per person action

create table fs.league (
  one boolean primary key default true check (one),            -- exactly one row
  name text not null,                                          -- shown on every screen and message
  short_name text not null,
  tz text not null default 'America/Los_Angeles',
  mail_domain text not null,                                   -- 'blslittleleague.org'
  mail_from citext not null,
  check (lower(split_part(mail_from::text, '@', 2)) = lower(mail_domain))   -- league mail only
);

create table fs.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,                                   -- 'Spring 2027'
  first_day date not null,
  last_day date not null check (last_day > first_day),
  status text not null default 'setup' check (status in ('setup','open','archived')),
  practice_minutes int not null default 90,
  practice_min_minutes int not null default 60,                -- shortest practice worth offering
  light_minutes int not null default 15,                       -- usable light after sunset, fields with no lights
  cancel_business_days int not null default 3,                 -- stand-in for the district rule
  extras_days_before int not null default 8,                   -- a week's leftovers open the Sunday 8 days before its Monday
  extras_open_time time not null default '18:00',
  extras_wait_hours int not null default 48                    -- and never sooner than this after the last opening
);
create unique index seasons_one_open on fs.seasons ((true)) where status = 'open';

create table fs.divisions (                                    -- names the league manages; no age is stored or worked out
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  name text not null,
  sport text not null check (sport in ('baseball','softball','challenger')),
  sort int not null default 0,
  booking_opens_at timestamp,                                  -- league clock; empty = its coaches cannot book yet
  first_practice_on date,
  games_from text not null default 'none' check (games_from in ('none','league','district')),
  game_minutes int not null default 120 check (game_minutes between 45 and 240),
  first_game_on date,
  last_game_on date,
  games_goal int not null default 13,
  games_floor int not null default 12,
  floor_by date,                                               -- the All-Star vote date
  max_games_week int not null default 2,
  rest_days int not null default 1,
  umpires_per_game int not null default 0 check (umpires_per_game between 0 and 4),
  no_umpire_note text,                                         -- one line the league sets; blank until the board says
  posted_at timestamptz,
  unique (season_id, name)
);

create table fs.people (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email citext,
  phone text,
  under_18 boolean not null default false,                     -- a yes or no; no birth date is stored
  adult_name text,
  adult_email citext,
  adult_ok_on date,                                            -- the day the parent said yes
  is_tester boolean not null default false,                    -- may see a season that is still in setup
  active boolean not null default true,
  bounced_at timestamptz,
  check (email is not null or adult_email is not null),
  check (not under_18 or adult_email is not null)
);
create unique index people_email on fs.people (email) where email is not null;

create table fs.roles (
  person_id uuid not null references fs.people,
  role text not null check (role in ('scheduler','umpire_lead','viewer')),
  primary key (person_id, role)
);

create table fs.fields (
  id uuid primary key default gen_random_uuid(),
  park text not null,
  name text not null,
  owner_name text,                                             -- what the district calls it, for the cancel list
  has_lights boolean not null default false,
  all_weather boolean not null default false,                  -- turf: left out of a rainout unless ticked
  rate_cents_per_hour int not null default 0,
  active boolean not null default true,
  unique (park, name)
);

create table fs.teams (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  division_id uuid not null references fs.divisions,
  name text not null,
  home_field_id uuid references fs.fields,                     -- sorts the Book list; breaks ties when games are placed
  active boolean not null default true,
  unique (season_id, name)
);

create table fs.team_coaches (
  team_id uuid not null references fs.teams,
  person_id uuid not null references fs.people,
  is_head boolean not null default true,
  primary key (team_id, person_id)
);

create table fs.field_fits (                                   -- the Scheduler's own grid, editable any time
  field_id uuid not null references fs.fields,
  division_id uuid not null references fs.divisions,
  practice boolean not null default true,
  games boolean not null default false,
  confirmed boolean not null default false,                    -- shown as "not confirmed"; never blocks anything
  primary key (field_id, division_id)
);
