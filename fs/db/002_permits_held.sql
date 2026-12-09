create table fs.permits (                                      -- one district or city request
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  owner text not null default 'district' check (owner in ('district','city','other')),
  request_ref text,                                            -- the district request number
  status text not null default 'asked' check (status in ('asked','approved','what_if')),
  note text
);

create table fs.daylight (day date primary key, sunset time not null);   -- one row per date, seeded per season

create table fs.held (                                         -- what the league holds: field + date + start + end
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  permit_id uuid not null references fs.permits,
  field_id uuid not null references fs.fields,
  day date not null,
  start_time time not null,
  end_time time not null,
  during tsrange generated always as (tsrange(day + start_time, day + end_time)) stored,
  status text not null default 'held' check (status in ('held','cancelling','cancelled','lost')),
  status_by uuid references fs.people,
  status_at timestamptz,
  check (end_time > start_time),
  constraint held_no_overlap exclude using gist (field_id with =, during with &&)
    where (status in ('held','cancelling'))
);
