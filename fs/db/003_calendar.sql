create table fs.games (                                        -- who plays; where and when lives only on fs.calendar
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  division_id uuid not null references fs.divisions,
  home_team_id uuid references fs.teams,
  away_team_id uuid references fs.teams,
  home_other text,                                             -- a team from another league
  away_other text,
  status text not null default 'draft' check (status in ('draft','posted','postponed','cancelled','played')),
  source text not null default 'hand' check (source in ('hand','built','sheet')),
  source_key text,                                             -- the game number on a District 10 sheet
  pinned boolean not null default false,                       -- moved by hand: Build leaves it alone
  at_other_league boolean not null default false,              -- an away game: no field time, 0 league umpires
  umpires_needed int check (umpires_needed between 0 and 4),   -- empty = the division's number
  adult_on_site text,                                          -- named adult when every umpire on it is under 18
  home_score int,
  away_score int,
  trail text,                                                  -- 'Rained out Sat Apr 17. Made up Tue Apr 27.'
  version int not null default 1,                              -- goes up on every change people must hear about
  check (num_nonnulls(home_team_id, home_other) = 1),
  check (num_nonnulls(away_team_id, away_other) = 1),
  check (num_nonnulls(home_team_id, away_team_id) >= 1),
  check (home_team_id is distinct from away_team_id)
);
create unique index games_source_key on fs.games (season_id, source_key) where source_key is not null;

create table fs.series (                                       -- the handle for one standing weekly practice
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references fs.teams,
  field_id uuid not null references fs.fields,
  dow int not null check (dow between 1 and 7),                -- 1 = Monday
  start_time time not null,
  first_day date not null,
  last_day date not null,
  ended_at timestamptz
);

create table fs.calendar (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  field_id uuid references fs.fields,                          -- empty only for a game with no league field under it
  place_text text,                                             -- then the place in words
  day date not null,
  start_time time not null,
  end_time time not null,
  during tsrange generated always as (tsrange(day + start_time, day + end_time)) stored,
  kind text not null check (kind in ('practice','game','closure','league')),
  state text not null default 'live' check (state in ('draft','live','off')),
  off_why text check (off_why in ('released','moved','game','rain','closure','district','postponed','cancelled','undone')),
  batch_id uuid,                                               -- the bulk action that last touched the row, for Undo
  team_id uuid references fs.teams,                            -- practice: the team that holds it
  series_id uuid references fs.series,
  game_id uuid references fs.games,
  title text,                                                  -- closure reason or league event name
  still_on boolean,                                            -- answer to "Still using it?"
  used boolean,                                                -- answer to "Did you use it?"; empty is never counted as used
  made_by uuid references fs.people,
  made_at timestamptz not null default now(),
  off_by uuid references fs.people,
  off_at timestamptz,
  check (end_time > start_time),
  check ((kind = 'practice') = (team_id is not null)),
  check ((kind = 'game') = (game_id is not null)),
  check (kind = 'game' or field_id is not null),
  check ((field_id is null) = (place_text is not null)),
  check (state <> 'draft' or kind = 'game'),
  check ((state = 'off') = (off_why is not null)),

  -- THE RULE: two live things cannot share a field at the same time
  constraint no_double_booking exclude using gist (field_id with =, during with &&)
    where (state = 'live'),
  -- a draft game may sit over a practice until it is posted, but never over another draft,
  -- a posted game, a closure or a league event
  constraint drafts_do_not_collide exclude using gist (field_id with =, during with &&)
    where (kind <> 'practice' and state in ('draft','live'))
);
create unique index calendar_one_row_per_game on fs.calendar (game_id) where state <> 'off';
create index calendar_by_day on fs.calendar (season_id, day) where state <> 'off';

create table fs.guests (                                       -- a second team sharing a practice, invited by the holder
  calendar_id uuid not null references fs.calendar on delete cascade,
  team_id uuid not null references fs.teams,
  primary key (calendar_id, team_id)
);

create table fs.assignments (                                  -- an umpire on a game; ended, never deleted
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references fs.games,
  spot int not null check (spot between 1 and 4),              -- 1 = plate, 2 and up = bases
  person_id uuid not null references fs.people,
  state text not null default 'on' check (state in ('on','off','worked','no_show')),
  off_why text,
  batch_id uuid,
  made_by uuid references fs.people,
  made_at timestamptz not null default now()
);
create unique index one_umpire_per_spot on fs.assignments (game_id, spot) where state <> 'off';
create unique index umpire_once_per_game on fs.assignments (game_id, person_id) where state <> 'off';

create table fs.busy (                                         -- who is where; kept in step by triggers only
  calendar_id uuid not null references fs.calendar on delete cascade,
  who uuid not null,                                           -- a team (holder, guest, home, away) or an umpire
  is_game boolean not null,
  draft boolean not null,
  during tsrange not null,
  primary key (calendar_id, who),
  -- nobody is in two places at once: practices, games, guests and umpires alike
  constraint one_place_at_a_time exclude using gist (who with =, during with &&) where (not draft),
  constraint draft_games_one_place exclude using gist (who with =, during with &&) where (is_game)
);
