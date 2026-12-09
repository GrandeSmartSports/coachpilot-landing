alter table fs.fields
  add column key text unique,                                  -- stable import key: 'maple-lawn-elementary-east'
  add column site_id uuid references fs.sites,
  add column sheet_name text,                                  -- the name on the fields sheet, as written
  add column use text not null default 'game_practice' check (use in ('game_practice','practice')),
  add column surface text not null default 'grass_dirt' check (surface in ('grass_dirt','turf','grass')),
  add column base_feet int[],                                  -- base peg distances it can set: {60} or {60,70,80}; empty = unknown (the sheet's "?"), '{}' = none
  add column rubber_feet int[],                                -- pitching rubber distances: {35,46}; empty = unknown, '{}' = none
  add column rubber_nail_down boolean not null default false,  -- a portable rubber is needed for that size
  add column bases text not null default 'unknown'
    check (bases in ('new_double_first','old_double_first','old','none','unknown')),
  add column lights_confirmed boolean not null default false,  -- has_lights false and unconfirmed = treated as no lights
  add column size_confirmed boolean not null default false,    -- false until the fields lead checks the distances
  add column notes text,
  add column sort int not null default 0;
alter table fs.fields alter column site_id set not null;

create function fs.field_park() returns trigger language plpgsql as $$
begin
  select short_name into strict new.park from fs.sites where id = new.site_id;
  return new;
end $$;
create trigger field_park before insert or update of site_id, park on fs.fields
  for each row execute function fs.field_park();

create function fs.site_renamed() returns trigger language plpgsql as $$
begin
  update fs.fields set park = new.short_name where site_id = new.id;
  return null;
end $$;
create trigger site_renamed after update of short_name on fs.sites
  for each row execute function fs.site_renamed();

create table fs.field_gear (                                   -- the field's own kit, from the sheet's columns
  field_id uuid not null references fs.fields,
  item text not null
    check (item in ('drag','chalker','chalk','dig_out_tool','bases','pitching_rubber','home_plate','job_box')),
  state text not null default 'unknown' check (state in ('yes','no','shared','unknown')),
  qty int check (qty >= 0),                                    -- chalk bags, job boxes
  kept_in text,                                                -- 'Job box 2, West field', 'AY shed'
  checked_on date,
  checked_by uuid references fs.people,
  primary key (field_id, item)
);

create table fs.photos (                                       -- the picture is in file storage; this is its row
  id uuid primary key default gen_random_uuid(),
  path text not null unique,                                   -- object name in the private bucket 'fs-photos'
  thumb_path text not null unique,
  field_id uuid references fs.fields,                          -- a field record photo
  site_id uuid references fs.sites,                            -- a site photo (the gate, the lot)
  issue_id uuid,                                               -- a report photo (foreign key added with fs.issues)
  caption text,
  bytes int not null check (bytes between 1 and 700000),       -- the phone shrinks it first; the bucket refuses more than 700 KB
  state text not null default 'pending' check (state in ('pending','ready','removed')),
  on_field_page boolean not null default false,                -- picked by the crew for the Field page
  made_by uuid not null references fs.people,
  made_at timestamptz not null default now(),
  check (num_nonnulls(field_id, site_id, issue_id) = 1)
);
