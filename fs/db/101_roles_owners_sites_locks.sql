-- The fields crew is a role like the others. One crew member can be "on call".
alter table fs.roles drop constraint roles_role_check;
alter table fs.roles add constraint roles_role_check
  check (role in ('scheduler','umpire_lead','viewer','fields_crew'));
alter table fs.roles add column on_call boolean not null default false;
create unique index roles_one_on_call on fs.roles (role) where on_call;

create table fs.owners (                                       -- whoever says yes to the league using a field
  id uuid primary key default gen_random_uuid(),
  name text not null unique,                                   -- 'Sumner-Bonney Lake School District'
  kind text not null default 'other'
    check (kind in ('school_district','city','hoa','school','club','other')),
  sheet_group text,                                            -- the group heading on the fields sheet, as written
  confirmed boolean not null default false,                    -- false: "owner to confirm" (who owns it is itself unknown)
  how_to_book text,                                            -- 'District system, sblsd.gofmx.com'; 'City form, Jan 1 to 31'
  contact_name text,
  contact_email citext,
  contact_phone text,
  needs_insurance boolean not null default true,               -- a day no delivered certificate covers shows "Not covered" on the board side; never removes time
  insurance_rule_confirmed boolean not null default false,     -- false: "needs a certificate" is our guess, warned amber "not confirmed"; true: red
  notes text
);

create table fs.sites (                                        -- one place: one address, one gate, one or more fields
  id uuid primary key default gen_random_uuid(),
  key text not null unique,                                    -- stable import key: 'maple-lawn-elementary'
  name text not null unique,                                   -- 'Maple Lawn Elementary'
  short_name text not null unique,                             -- 'Maple Lawn': on cards, and copied into fs.fields.park
  owner_id uuid not null references fs.owners,
  address text,                                                -- the public school or park address, filled in at import
  address_confirmed boolean not null default false,            -- false: looked up, nobody has checked it at the gate
  lat numeric(9,6) check (lat between -90 and 90),             -- placed from the address at import
  lng numeric(9,6) check (lng between -180 and 180),
  pin_confirmed boolean not null default false,                -- set by "Set pin here" at the field or by dragging the pin
  owner_contact text,                                          -- crew only: who at the owner fixes things ('Building approver, Maple Lawn')
  access_note text,                                            -- which gate, which lot, what is locked
  parking_note text,
  restrooms text,                                              -- 'Porta-potty by the backstop' or 'None'
  storage_note text,                                           -- 'Shared shed at the snack shack'
  sort int not null default 0,
  active boolean not null default true,
  check ((lat is null) = (lng is null))
);

create table fs.lock_codes (                                   -- read only through fs_api.show_codes
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references fs.sites,
  field_id uuid references fs.fields,                          -- empty = the whole site (a gate); set = that field's job box
  label text not null,                                         -- 'Gate by the north lot', 'Job box, 3rd base side'
  kind text not null default 'code' check (kind in ('code','key')),
  code text,                                                   -- a combination lock
  held_by text,                                                -- a keyed lock: where the key is or who has it ('Hook in the Daffodil shed', 'Jason')
  changed_by uuid references fs.people,
  changed_at timestamptz not null default now(),
  unique (site_id, label),
  check ((kind = 'code') = (code is not null)),
  check (kind = 'code' or held_by is not null)
);
