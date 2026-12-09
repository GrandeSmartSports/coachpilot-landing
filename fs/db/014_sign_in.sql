-- Sign-in by emailed code (design-draft.md section 7). The design names fs.login_codes without SQL; this is it.
-- Type your email, get a six digit code by league mail, type it on the same screen.
--   Only emails on file get a code. An unknown email gets the same answer from the router and nothing is sent.
--   A code lasts 15 minutes. Five wrong tries for one email end its live codes. 5 codes an hour per email.
--   Asking again does not cancel a code already sent. Codes and session tokens are stored only as hashes.
--   Sessions last 180 days from last use (fs.whoami keeps them going) and end on the server on sign out.
-- The router makes the six digits and mails them at once (never through fs.outbox); the database only keeps
-- the hash. Emails are compared with lower() on text, so nothing here leans on an extension's operators
-- while search_path is pinned to fs, pg_temp (on the hosted project the extensions live in their own schema).

create table fs.login_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,                                         -- lower case, as typed; matched to fs.people email or adult email
  code_hash bytea not null,                                    -- sha256 of id || ':' || code; the code is never stored
  via text not null default 'email' check (via in ('email','help','setup')),
  made_at timestamptz not null default now(),
  ends_at timestamptz not null,                                -- 15 minutes after made_at
  wrong int not null default 0,                                -- wrong tries for this email while this code was live
  used_at timestamptz,
  dead_at timestamptz,                                         -- ended by 5 wrong tries, or by another code being used
  check (email = lower(email))
);
create index login_codes_by_email on fs.login_codes (email, made_at);

create table fs.sign_in_asks (                                 -- one row per "Send me a code", known email or not; no email kept
  id bigint generated always as identity primary key,
  at timestamptz not null default now()
);

-- Everyone an email signs in as: their own email, or the parent's email on a teen umpire. Active people only.
create function fs.people_for_email(p_email text) returns setof fs.people language sql stable as $$
  select p.* from fs.people p
   where p.active
     and (lower(p.email::text) = lower(trim(p_email)) or lower(p.adult_email::text) = lower(trim(p_email)))
   order by p.name
$$;

-- Store one code for an email. Used by start_sign_in, the Scheduler's "Help sign in" and scripts/fs-grant.mjs.
-- Returns false, storing nothing, when the email is not on file or has had 5 codes in the last hour.
create function fs.store_code(p_email text, p_code text, p_via text) returns boolean language plpgsql as $$
declare v_email text := lower(trim(p_email)); v_id uuid := gen_random_uuid();
begin
  if p_code !~ '^[0-9]{6}$' then raise exception 'bad_code'; end if;
  if not exists (select 1 from fs.people_for_email(v_email)) then return false; end if;
  if p_via = 'email'
     and (select count(*) from fs.login_codes where email = v_email and made_at > now() - interval '1 hour') >= 5 then
    return false;
  end if;
  insert into fs.login_codes (id, email, code_hash, via, ends_at)
  values (v_id, v_email, sha256(convert_to(v_id::text || ':' || p_code, 'UTF8')), p_via, now() + interval '15 minutes');
  return true;
end $$;

-- A new session for a person. Returns the token once; only its hash is kept.
create function fs.new_session(p_person uuid) returns text language plpgsql as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into fs.sessions (token_hash, person_id, ends_at)
  values (sha256(convert_to(v_token, 'UTF8')), p_person, now() + interval '180 days');
  return v_token;
end $$;

-- Step 1, signed out. The router makes the code, calls this, and mails the code only when send is true.
-- Whatever this returns, the router answers the phone the same way ("Check your email"), so nobody can
-- test which addresses are on file.
create function fs_api.start_sign_in(p_email text, p_code text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_sent boolean; v_first fs.people;
begin
  insert into fs.sign_in_asks default values;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('send', false);
  end if;
  v_sent := fs.store_code(v_email, p_code, 'email');
  if not v_sent then return jsonb_build_object('send', false); end if;
  select * into v_first from fs.people_for_email(v_email) limit 1;
  insert into fs.log (person_id, action, subject) values (v_first.id, 'code_sent', v_email);
  return jsonb_build_object('send', true, 'to', v_email);
end $$;

-- Step 2, signed out. Every failure is the same {"error": "wrong_code"}, so this call never tells whether an email
-- is on file. It returns the error instead of raising it, so the wrong try it counts is kept.
-- One email, several people (a parent with two teen umpires): the first call with the right code returns the
-- names to pick from and keeps the code live; the second call names the person.
create function fs_api.finish_sign_in(p_email text, p_code text, p_person uuid default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_code fs.login_codes; v_people jsonb; v_n int; v_person uuid; v_token text;
begin
  select c.* into v_code from fs.login_codes c
   where c.email = v_email and c.used_at is null and c.dead_at is null and c.ends_at > now()
     and c.code_hash = sha256(convert_to(c.id::text || ':' || coalesce(p_code, ''), 'UTF8'))
   order by c.made_at desc limit 1
   for update;
  if not found then
    -- a wrong try counts against every live code of this email; the fifth ends them all
    update fs.login_codes set wrong = wrong + 1
     where email = v_email and used_at is null and dead_at is null and ends_at > now();
    update fs.login_codes set dead_at = now()
     where email = v_email and used_at is null and dead_at is null and ends_at > now()
       and exists (select 1 from fs.login_codes x where x.email = v_email and x.used_at is null
                      and x.dead_at is null and x.ends_at > now() and x.wrong >= 5);
    return jsonb_build_object('error', 'wrong_code');
  end if;
  select count(*), jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
    into v_n, v_people from fs.people_for_email(v_email) p;
  if v_n = 0 then return jsonb_build_object('error', 'wrong_code'); end if;
  if p_person is null then
    if v_n > 1 then return jsonb_build_object('choose', v_people); end if;   -- "Who are you?"
    select p.id into v_person from fs.people_for_email(v_email) p;
  else
    select p.id into v_person from fs.people_for_email(v_email) p where p.id = p_person;
    if v_person is null then return jsonb_build_object('error', 'wrong_code'); end if;
  end if;
  update fs.login_codes set used_at = now() where id = v_code.id;
  update fs.login_codes set dead_at = now()                    -- one code signed in: the others for this email end
   where email = v_email and id <> v_code.id and used_at is null and dead_at is null;
  v_token := fs.new_session(v_person);
  insert into fs.log (person_id, action, subject) values (v_person, 'signed_in', v_code.via);
  return jsonb_build_object('token', v_token,
                            'person', (select jsonb_build_object('id', p.id, 'name', p.name) from fs.people p where p.id = v_person));
end $$;

-- Sign out this phone. Safe to call twice; never tells whether the token was good.
create function fs_api.sign_out(p_token text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
begin
  delete from fs.sessions where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'));
  return jsonb_build_object('signed_out', true);
end $$;

-- "Sign out everywhere" on More: every session of this person ends on the server.
create function fs_api.sign_out_everywhere(p_token text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare me uuid := fs.whoami(p_token); n int;
begin
  delete from fs.sessions where person_id = me;
  get diagnostics n = row_count;
  insert into fs.log (person_id, action, subject, detail) values (me, 'signed_out_everywhere', me::text, jsonb_build_object('sessions', n));
  return jsonb_build_object('signed_out', true, 'sessions', n);
end $$;

-- The Scheduler's "Sign this person out".
create function fs_api.sign_out_person(p_token text, p_request uuid, p_person uuid) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare me uuid := fs.whoami(p_token); v_seen jsonb; n int;
begin
  if not fs.has_role(me, 'scheduler') then raise exception 'not_allowed'; end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  delete from fs.sessions where person_id = p_person;
  get diagnostics n = row_count;
  insert into fs.log (person_id, action, subject, detail) values (me, 'signed_person_out', p_person::text, jsonb_build_object('sessions', n));
  return fs.remember(p_request, jsonb_build_object('signed_out', true, 'sessions', n));
end $$;

-- "Help sign in": no email at hand, the Scheduler gets a one-time code for a person and reads it out. Logged.
-- The router makes the code and shows it to the Scheduler only when this returns ok.
create function fs_api.help_sign_in(p_token text, p_request uuid, p_person uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare me uuid := fs.whoami(p_token); v_seen jsonb; v_email text;
begin
  if not fs.has_role(me, 'scheduler') then raise exception 'not_allowed'; end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  select lower(coalesce(p.email, p.adult_email)::text) into v_email from fs.people p where p.id = p_person and p.active;
  if v_email is null then raise exception 'not_found'; end if;
  if not fs.store_code(v_email, p_code, 'help') then raise exception 'not_found'; end if;
  insert into fs.log (person_id, action, subject) values (me, 'help_sign_in', p_person::text);
  return fs.remember(p_request, jsonb_build_object('ok', true, 'email', v_email));
end $$;

-- Who is signed in, and which tabs the page draws. Board side: Scheduler, fields crew, umpire lead, viewer.
create function fs_api.me(p_token text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare me uuid := fs.whoami(p_token); v jsonb; v_roles text[];
begin
  select coalesce(array_agg(r.role order by r.role), '{}') into v_roles from fs.roles r where r.person_id = me;
  select jsonb_build_object(
           'id', p.id, 'name', p.name, 'email', coalesce(p.email, p.adult_email), 'tester', p.is_tester,
           'roles', to_jsonb(v_roles),
           'on_call', exists (select 1 from fs.roles r where r.person_id = me and r.on_call),
           'board', v_roles && array['scheduler','fields_crew','viewer','umpire_lead'],
           'edits', case when 'scheduler' = any (v_roles) then 'all'
                         when 'fields_crew' = any (v_roles) then 'fields'
                         else 'none' end,
           'tabs', to_jsonb(case when v_roles && array['scheduler','fields_crew','viewer','umpire_lead']
                                 then array['status','fields','owners','needs','more'] else array['more'] end))
    into v from fs.people p where p.id = me;
  return v;
end $$;
