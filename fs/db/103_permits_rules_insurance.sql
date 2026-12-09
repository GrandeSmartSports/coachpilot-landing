alter table fs.permits
  add column owner_id uuid references fs.owners,
  add column key text unique,                                  -- stable import key: 'district-2896789', 'city-allan-yorke'
  add column title text,                                       -- 'BLE weekday practice'
  add column covers text,                                      -- 'Mon to Fri 5:00 to 8:00, 95 dates, Feb 15 to Jun 25'
  add column status_on date,                                   -- when the status last changed
  add column next_step text;                                   -- 'File the city form Fri Jan 1'
alter table fs.permits alter column owner drop default;        -- every permit says whose it is, so nothing lands on the district's cancel list by default
alter table fs.permits drop constraint permits_status_check;
alter table fs.permits add constraint permits_status_check
  check (status in ('to_confirm','asked','approved','denied','cancelled','what_if'));
create unique index permits_one_per_request on fs.permits (owner_id, request_ref) where request_ref is not null;

-- Which requests' held time is offered: one rule, read by fs.usable_held and the calendar guard (section 6).
-- To confirm and Asked are offered with a board-side warning; paperwork never removes time (12/9).
create function fs.offered(p_status text) returns boolean language sql immutable as $$
  select p_status in ('to_confirm','asked','approved')
$$;

create table fs.permit_fields (                                -- which fields a request covers, before any held time exists
  permit_id uuid not null references fs.permits on delete cascade,
  field_id uuid not null references fs.fields,
  primary key (permit_id, field_id)
);

create table fs.owner_rules (                                  -- each rule in the owner's words, and the part the tool can use
  id uuid primary key default gen_random_uuid(),
  key text unique,                                             -- stable import key; empty for a rule typed in the tool
  owner_id uuid not null references fs.owners,
  site_id uuid references fs.sites,                            -- empty = every site of that owner
  rule text not null
    check (rule in ('earliest_start','latest_end','request_window','nothing_after','cancel_notice','other')),
  dows int[] check (dows is null or cardinality(dows) > 0),    -- weekdays it applies to, 1 = Monday; null = every day ('{}' is refused)
  at_time time,                                                -- earliest start or latest end
  from_day date,                                               -- request window opens; or the last day anything can be held
  to_day date,                                                 -- request window closes
  days int,                                                    -- cancel notice, in business days
  said text not null,                                          -- the rule as the owner put it, and where that came from
  check (case rule
           when 'earliest_start' then at_time is not null
           when 'latest_end'     then at_time is not null
           when 'request_window' then from_day is not null and to_day is not null and to_day >= from_day
           when 'nothing_after'  then from_day is not null
           when 'cancel_notice'  then days is not null
           else true end)
);

create table fs.insurance_certs (                              -- one certificate naming one owner
  id uuid primary key default gen_random_uuid(),
  key text unique,                                             -- stable import key; empty for one entered in the tool
  owner_id uuid not null references fs.owners,
  covers_from date not null,
  covers_to date not null check (covers_to > covers_from),
  delivered_on date,                                           -- the day the owner got it; empty = not delivered, does not count
  file_path text,                                              -- the PDF in 'fs-photos/certs/', optional
  entered_by uuid not null references fs.people,
  entered_at timestamptz not null default now()
);

-- Is the owner covered on a day by a delivered certificate?
create function fs.covered(p_owner uuid, p_day date) returns boolean language sql stable as $$
  select exists (select 1 from fs.insurance_certs c
                  where c.owner_id = p_owner and c.delivered_on is not null
                    and p_day between c.covers_from and c.covers_to)
$$;

-- How far cover runs from a day, across back-to-back certificates. Empty = not covered that day.
create function fs.covered_to(p_owner uuid, p_day date) returns date language sql stable as $$
  with recursive chain as (
    select c.covers_to from fs.insurance_certs c
     where c.owner_id = p_owner and c.delivered_on is not null and p_day between c.covers_from and c.covers_to
    union
    select c.covers_to from chain
      join fs.insurance_certs c on c.owner_id = p_owner and c.delivered_on is not null
                               and c.covers_from <= chain.covers_to + 1 and c.covers_to > chain.covers_to)
  select max(covers_to) from chain
$$;
