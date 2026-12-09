-- Needs: the board's working list of open items (preseason P1). NEW; nothing in the design's files changes.
-- One need is one thing someone has to do: file the city request, add the district as a 2027 additional insured,
-- confirm Maple Lawn East's lights. A need can sit on an owner, a site, a request and several fields at once.
-- A need warns and reminds; nothing here removes time, blocks a booking or deletes a row.

create table fs.needs (
  id uuid primary key default gen_random_uuid(),
  ref int generated always as identity unique,                 -- 'Need 12' on the list
  key text unique,                                             -- stable import key; empty for a need added in the tool
  title text not null check (length(trim(title)) between 1 and 300),
  kind text not null
    check (kind in ('insurance','paperwork','access','gear','field_facts','decision','project','upkeep')),
  owner_id uuid references fs.owners,
  site_id uuid references fs.sites,
  permit_id uuid references fs.permits,
  status text not null default 'open' check (status in ('open','doing','done','dropped')),
  assigned_to uuid references fs.people,
  due_on date,
  note text check (length(note) <= 2000),                      -- the working note: the last thing anyone wrote
  closed_note text check (length(closed_note) <= 500),         -- the one line with Done, or why it was dropped
  source text,                                                 -- where it came from: 'Fields master plan, Dec 8'; 'Added in the tool'
  made_by uuid references fs.people,                           -- empty for the import, which is logged as setup
  made_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  check ((status in ('done','dropped')) = (closed_at is not null)),
  check (status <> 'dropped' or closed_note is not null)       -- Drop asks for one line why
);
create index needs_open on fs.needs (kind, due_on) where status in ('open','doing');

create table fs.need_fields (                                  -- the fields a need covers
  need_id uuid not null references fs.needs on delete cascade,
  field_id uuid not null references fs.fields,
  primary key (need_id, field_id)
);

create table fs.need_events (                                  -- the history under a need: one line per thing that happened
  id bigint generated always as identity primary key,
  need_id uuid not null references fs.needs,
  at timestamptz not null default now(),
  person_id uuid references fs.people,                         -- empty only for the import
  what text not null
    check (what in ('added','doing','done','dropped','open_again','note','due','assigned','edited')),
  status text,                                                 -- the status after this line
  note text
);
