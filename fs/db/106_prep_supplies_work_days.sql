create table fs.prep_items (                                   -- the opening checklist; stand-in list in section 4
  id uuid primary key default gen_random_uuid(),
  label text not null unique,                                  -- 'Bases and plugs in the box'
  applies_to text not null default 'all' check (applies_to in ('all','games','dirt','job_box')),
  sort int not null default 0,
  active boolean not null default true
);

create table fs.prep_checks (
  season_id uuid not null references fs.seasons,
  field_id uuid not null references fs.fields,
  item_id uuid not null references fs.prep_items,
  state text not null default 'not_yet' check (state in ('not_yet','done','problem','not_needed')),
  issue_id uuid references fs.issues,                          -- a 'problem' tick opens a report
  by_person uuid references fs.people,
  at timestamptz,
  primary key (season_id, field_id, item_id),
  check (state <> 'problem' or issue_id is not null)
);

create table fs.supplies (                                     -- spare stock by place
  id uuid primary key default gen_random_uuid(),
  item text not null,                                          -- 'Base sets', 'Chalk bags', 'Pitching rubbers'
  site_id uuid references fs.sites,
  place text not null,                                         -- 'AY shed', 'Job box 2, Maple Lawn West'
  qty int not null default 0 check (qty >= 0),
  low_at int not null default 0 check (low_at >= 0),           -- "Low" at or under this
  counted_on date,
  counted_by uuid references fs.people,
  unique (item, place)
);

create table fs.work_days (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  site_id uuid not null references fs.sites,
  day date not null,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  title text not null,                                         -- 'Daffodil opening day prep'
  closure_id uuid references fs.closures,                      -- set when the field is closed for the work
  note text,
  made_by uuid not null references fs.people
);

create table fs.work_day_items (                               -- the fix list: open reports picked for the day
  work_day_id uuid not null references fs.work_days on delete cascade,
  issue_id uuid not null references fs.issues,
  primary key (work_day_id, issue_id)
);
