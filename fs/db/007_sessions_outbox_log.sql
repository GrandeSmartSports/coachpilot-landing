create table fs.sessions (
  token_hash bytea primary key,                                -- sha256 of a random token; the token is never stored
  person_id uuid not null references fs.people,
  made_at timestamptz not null default now(),
  seen_on date not null default current_date,                  -- written at most once a day
  ends_at timestamptz not null
);

create table fs.requests (                                     -- one row per tap, so a repeat returns the first answer
  request_id uuid primary key,
  person_id uuid not null references fs.people,
  at timestamptz not null default now(),
  result jsonb
);

create table fs.message_kinds (
  kind text primary key,
  label text not null,                                         -- the plain name on the Messages screen
  email_on boolean not null default true,
  push_on boolean not null default true,
  text_on boolean not null default false,
  always boolean not null default false                        -- safety messages: the switches do not apply
);
insert into fs.message_kinds (kind, label, always) values
  ('practice_taken', 'A game or closure took your practice', true),
  ('games_posted',   'Your games are posted',                false);

create table fs.outbox (
  id bigint generated always as identity primary key,
  kind text not null references fs.message_kinds,
  person_id uuid not null references fs.people,
  channel text not null check (channel in ('email','push','text')),
  dedupe_key text not null,                                    -- for a game: 'game:<id>:v<version>'
  season_id uuid references fs.seasons,
  actor_id uuid references fs.people,                          -- who caused it; test mode sends to this person
  batch_id uuid,
  payload jsonb not null default '{}',
  send_after timestamptz not null default now(),               -- bulk actions wait 2 minutes
  state text not null default 'queued' check (state in ('queued','sending','sent','failed','skipped')),
  tries int not null default 0,
  sent_at timestamptz,
  last_error text,
  made_at timestamptz not null default now(),
  unique (person_id, channel, dedupe_key)
);

create table fs.log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  person_id uuid references fs.people,                         -- empty only for a job
  via text not null default 'app' check (via in ('app','job','setup')),
  action text not null,
  subject text,
  batch_id uuid,
  detail jsonb
);

create function fs.league_now() returns timestamp language sql stable as $$
  select (now() at time zone l.tz) from fs.league l
$$;

create function fs.whoami(p_token text) returns uuid language plpgsql as $$
declare v uuid;
begin
  update fs.sessions set seen_on = current_date, ends_at = now() + interval '180 days'
   where token_hash = sha256(convert_to(p_token, 'UTF8')) and ends_at > now() and seen_on < current_date;
  select person_id into v from fs.sessions
   where token_hash = sha256(convert_to(p_token, 'UTF8')) and ends_at > now();
  if v is null then raise exception 'sign_in'; end if;
  return v;
end $$;

create function fs.has_role(p_person uuid, p_role text) returns boolean language sql stable as $$
  select exists (select 1 from fs.roles where person_id = p_person and role = p_role)
$$;

create function fs.seen_before(p_request uuid, p_person uuid) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  insert into fs.requests (request_id, person_id) values (p_request, p_person) on conflict do nothing;
  if found then return null; end if;                           -- first time: carry on
  select result into v from fs.requests where request_id = p_request and person_id = p_person;
  return coalesce(v, '{"again": true}'::jsonb);
end $$;

create function fs.remember(p_request uuid, p_result jsonb) returns jsonb language plpgsql as $$
begin
  update fs.requests set result = p_result where request_id = p_request;
  return p_result;
end $$;
