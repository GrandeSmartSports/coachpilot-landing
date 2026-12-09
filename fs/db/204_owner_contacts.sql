-- Owner contacts: who to call or write at each field owner (the school district, the city, Orting, Dieringer, the
-- HOAs, Cascade Christian, Diamond Sports). NEW (owner's request, Dec 9); nothing in the earlier files changes.
-- Several contacts per owner, plus its booking system as one line. Board side only: read by the Scheduler, the
-- fields crew, viewers and the umpire lead; added and changed by the Scheduler and the fields crew. Coaches, umpires
-- and strangers are refused on every call here, and no coach side call (fs_api.site_page) reads this table.
-- Nothing here deletes a row: a contact who moved on is marked "No longer the contact" and leaves the card.

create table fs.owner_contacts (
  id uuid primary key default gen_random_uuid(),
  key text unique,                                             -- stable import key; empty for a contact added in the tool
  owner_id uuid not null references fs.owners,
  name text not null check (length(trim(name)) between 1 and 120),            -- a person, a shared mailbox, or 'FMX' for a booking system
  role text check (length(role) <= 200),                       -- 'Facilities scheduling (FMX)'
  email text check (email is null or (length(email) <= 200 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')),
  phone text check (length(phone) <= 40),
  note text check (length(note) <= 1000),                      -- hours, the booking link, when to call
  source text check (length(source) <= 300),                   -- where it came from: 'FMX account page'; 'Added in the tool'
  active boolean not null default true,                        -- false: no longer the contact (kept for the history)
  sort int not null default 0,
  made_by uuid references fs.people,                           -- empty for the import, which is logged as setup
  made_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index owner_contacts_by_owner on fs.owner_contacts (owner_id, sort) where active;

-- Scheduler and fields crew may add and change contacts; everyone else on the board side reads them.
create function fs.contact_edits(p_person uuid) returns boolean language sql stable as $$
  select fs.board_edits(p_person) in ('all','fields')
$$;

create function fs.contact_card(p_contact uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('id', c.id, 'owner', c.owner_id, 'name', c.name, 'role', c.role, 'email', c.email,
                            'phone', c.phone, 'note', c.note, 'source', c.source, 'active', c.active, 'sort', c.sort)
    from fs.owner_contacts c where c.id = p_contact
$$;

-- The Contacts section: every owner with its current contacts, "needed" when it has none.
create function fs_api.owner_contacts(p_token text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v jsonb;
begin
  select jsonb_build_object(
    'owners', coalesce(jsonb_agg(jsonb_build_object(
       'id', o.id, 'name', o.name,
       'contacts', coalesce((select jsonb_agg(fs.contact_card(c.id) order by c.sort, c.made_at, c.name)
                               from fs.owner_contacts c where c.owner_id = o.id and c.active), '[]'::jsonb),
       'needed', not exists (select 1 from fs.owner_contacts c where c.owner_id = o.id and c.active))
     order by o.name), '[]'::jsonb),
    'needed', count(*) filter (where not exists (select 1 from fs.owner_contacts c where c.owner_id = o.id and c.active)),
    'can_edit', fs.contact_edits(v_me))
    into v
    from fs.owners o;
  return v;
end $$;

-- Add one contact to an owner. Scheduler and fields crew. Logged with the new values.
create function fs_api.add_owner_contact(p_token text, p_request uuid, p_owner uuid, p_contact jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_id uuid; v_key text;
begin
  if not fs.contact_edits(v_me) then raise exception 'not_allowed'; end if;
  if p_contact is null or jsonb_typeof(p_contact) <> 'object' then raise exception 'bad_value'; end if;
  for v_key in select jsonb_object_keys(p_contact) loop
    if v_key <> all (array['name','role','email','phone','note','sort']) then raise exception 'bad_change'; end if;
  end loop;
  if coalesce(trim(p_contact ->> 'name'), '') = '' then raise exception 'say_what'; end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  if not exists (select 1 from fs.owners where id = p_owner) then raise exception 'not_found'; end if;
  begin
    insert into fs.owner_contacts (owner_id, name, role, email, phone, note, sort, source, made_by)
    values (p_owner, trim(p_contact ->> 'name'), nullif(trim(p_contact ->> 'role'), ''), nullif(trim(p_contact ->> 'email'), ''),
            nullif(trim(p_contact ->> 'phone'), ''), nullif(trim(p_contact ->> 'note'), ''),
            coalesce((p_contact ->> 'sort')::int,
                     (select coalesce(max(sort), 0) + 1 from fs.owner_contacts where owner_id = p_owner)),
            'Added in the tool', v_me)
    returning id into v_id;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  perform fs.log_edit(v_me, 'contact_added', 'contact', v_id,
                      jsonb_build_object('before', '{}'::jsonb, 'after', fs.contact_card(v_id) - 'id' - 'owner' - 'active' - 'sort'));
  return fs.remember(p_request, jsonb_build_object('contact', fs.contact_card(v_id)));
end $$;

-- Change one contact: its words, or "No longer the contact" (active false). Scheduler and fields crew. Logged
-- before and after.
create function fs_api.edit_owner_contact(p_token text, p_request uuid, p_contact uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.owner_contacts; v_new fs.owner_contacts; v_diff jsonb; v_key text;
        v_keys text[] := array['name','role','email','phone','note','active','sort'];
begin
  if not fs.contact_edits(v_me) then raise exception 'not_allowed'; end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb then raise exception 'nothing_to_change'; end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key <> all (v_keys) then raise exception 'bad_change'; end if;
  end loop;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.owner_contacts where id = p_contact for update;
  if not found then raise exception 'not_found'; end if;
  begin
    v_new := jsonb_populate_record(v_old, p_changes);
    update fs.owner_contacts
       set name = trim(v_new.name), role = nullif(trim(v_new.role), ''), email = nullif(trim(v_new.email), ''),
           phone = nullif(trim(v_new.phone), ''), note = nullif(trim(v_new.note), ''), active = v_new.active,
           sort = v_new.sort, updated_at = now()
     where id = p_contact;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_diff := fs.diff(to_jsonb(v_old), (select to_jsonb(x) from fs.owner_contacts x where x.id = p_contact), v_keys);
  perform fs.log_edit(v_me, 'contact_edited', 'contact', p_contact, v_diff);
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'contact', fs.contact_card(p_contact)));
end $$;
