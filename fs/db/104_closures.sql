create table fs.closures (                                     -- one field's "Close a field"; its dates are closure rows on fs.calendar
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  field_id uuid not null references fs.fields,
  from_day date not null,
  from_time time not null default '00:00',
  to_day date,                                                 -- empty = until the fields crew reopens it
  closed_through date not null,                                -- the last day with closure rows so far; grows each evening while to_day is empty
  reason text not null,                                        -- the one line coaches and umpires read
  why text not null check (why in ('problem','rain','owner','work_day','event','other')),
  issue_id uuid,                                               -- the report it came from (foreign key added with fs.issues)
  batch_id uuid not null,                                      -- the batch that made it: Undo of the close
  made_by uuid not null references fs.people,
  made_at timestamptz not null default now(),
  reopened_from timestamp,                                     -- league clock; set by Reopen
  reopened_by uuid references fs.people,
  undone_at timestamptz,                                       -- set by Undo; the order then counts for nothing
  check (to_day is null or to_day >= from_day),
  check (closed_through >= from_day)
);

create table fs.closure_batches (                              -- every bulk step of an order: the close, then each evening's extension
  batch_id uuid not null,
  closure_id uuid not null references fs.closures,
  from_at timestamp not null,
  through_day date not null,
  primary key (batch_id, closure_id)
);

create table fs.closure_games (                                -- each posted game a batch postponed, as it was, for Undo
  batch_id uuid not null,
  game_id uuid not null references fs.games,
  was_status text not null,
  was_trail text,
  primary key (batch_id, game_id)
);

alter table fs.calendar add column closure_id uuid references fs.closures;
alter table fs.calendar add constraint closure_rows_have_an_order
  check (kind <> 'closure' or closure_id is not null);
alter table fs.calendar drop constraint calendar_off_why_check;
alter table fs.calendar add constraint calendar_off_why_check
  check (off_why in ('released','moved','game','rain','closure','district','postponed','cancelled','undone','reopened'));

-- The open order on a field at a minute, if any.
create function fs.open_order(p_field uuid, p_at timestamp) returns uuid language sql stable as $$
  select k.id from fs.closures k
   where k.field_id = p_field and k.undone_at is null
     and k.from_day + k.from_time <= p_at
     and p_at < coalesce(k.reopened_from, 'infinity'::timestamp)
     and (k.to_day is null or p_at < (k.to_day + 1)::timestamp)
   order by k.made_at limit 1
$$;

-- One span of one order: what sits under it comes off, and its closure rows are written.
create function fs.close_span(p_closure uuid, p_from timestamp, p_through date, p_batch uuid, p_by uuid)
returns jsonb language plpgsql as $$
declare
  k fs.closures; v_span tsrange; v_off text; v_word text; d date;
  n_prac int; n_events int; n_drafts int; n_games int; n_umps int;
begin
  select * into strict k from fs.closures where id = p_closure;
  v_span := tsrange(p_from, (p_through + 1)::timestamp);
  v_off := case when k.why = 'rain' then 'rain' else 'closure' end;
  v_word := case when k.why = 'rain' then 'Rained out' else 'Field closed' end;
  insert into fs.closure_batches (batch_id, closure_id, from_at, through_day) values (p_batch, k.id, p_from, p_through);

  -- practices and league events under it lose those dates; nothing is deleted
  with gone as (
    update fs.calendar x set state = 'off', off_why = v_off, batch_id = p_batch, off_by = p_by, off_at = now()
     where x.field_id = k.field_id and x.state = 'live' and x.kind in ('practice','league') and x.during && v_span
    returning x.kind)
  select count(*) filter (where kind = 'practice'), count(*) filter (where kind = 'league')
    into n_prac, n_events from gone;

  -- draft games go back to the Check list
  update fs.calendar x set state = 'off', off_why = v_off, batch_id = p_batch, off_by = p_by, off_at = now()
   where x.field_id = k.field_id and x.state = 'draft' and x.during && v_span;
  get diagnostics n_drafts = row_count;

  -- posted games are postponed and go to Makeups (kept as they were, for Undo); their umpires come off, ended and never deleted
  with g as (
    update fs.calendar x set state = 'off', off_why = v_off, batch_id = p_batch, off_by = p_by, off_at = now()
     where x.field_id = k.field_id and x.state = 'live' and x.kind = 'game' and x.during && v_span
    returning x.game_id, x.day),
  was as (
    insert into fs.closure_games (batch_id, game_id, was_status, was_trail)
    select p_batch, y.id, y.status, y.trail from fs.games y join g on g.game_id = y.id
    returning game_id),
  gm as (
    update fs.games y set status = 'postponed', version = y.version + 1,
           trail = concat_ws(' ', y.trail, v_word || ' ' || to_char(g.day, 'Dy Mon FMDD') || '.')
      from g where y.id = g.game_id
    returning y.id),
  a as (
    update fs.assignments z set state = 'off', off_why = v_off, batch_id = p_batch
      from gm where z.game_id = gm.id and z.state = 'on'
    returning z.id)
  select (select count(*) from gm), (select count(*) from a) into n_games, n_umps;

  -- the closure rows: each day of the span, minus any closure already there (a rain closure stays as it is)
  for d in select g::date from generate_series(p_from::date::timestamp, p_through::timestamp, interval '1 day') g loop
    insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, title, closure_id, batch_id, made_by)
    select k.season_id, k.field_id, d, lower(piece)::time,
           case when upper(piece) = (d + 1)::timestamp then '23:59:59'::time else upper(piece)::time end,
           'closure', k.reason, k.id, p_batch, p_by
      from unnest(tsmultirange(tsrange(greatest(p_from, d::timestamp), (d + 1)::timestamp))
                  - coalesce((select range_agg(c.during) from fs.calendar c
                               where c.field_id = k.field_id and c.kind = 'closure' and c.state = 'live' and c.day = d),
                             '{}'::tsmultirange)) as piece
     where upper(piece) - lower(piece) >= interval '1 minute';
  end loop;
  update fs.closures set closed_through = greatest(closed_through, p_through) where id = k.id;

  return jsonb_build_object('practices', n_prac, 'games', n_games, 'drafts', n_drafts,
                            'events', n_events, 'umpires', n_umps);
end $$;

-- The one way a field is closed. Rain out (design section 5) calls this per field with why = 'rain', then queues the messages once.
create function fs.close_field(p_season uuid, p_field uuid, p_from timestamp, p_to_day date,
                               p_reason text, p_why text, p_issue uuid, p_by uuid, p_batch uuid)
returns jsonb language plpgsql as $$
declare s fs.seasons; v_through date; v_id uuid;
begin
  select * into strict s from fs.seasons where id = p_season;
  v_through := least(coalesce(p_to_day, p_from::date + 1), s.last_day);   -- until reopened: tonight and tomorrow
  if v_through < p_from::date then raise exception 'bad_dates'; end if;
  perform 1 from fs.fields where id = p_field for update;      -- one closure at a time per field
  if fs.open_order(p_field, p_from) is not null then raise exception 'already_closed'; end if;
  insert into fs.closures (season_id, field_id, from_day, from_time, to_day, closed_through, reason, why, issue_id, batch_id, made_by)
  values (p_season, p_field, p_from::date, p_from::time, p_to_day, v_through, p_reason, p_why, p_issue, p_batch, p_by)
  returning id into v_id;
  return jsonb_build_object('closure', v_id, 'through', v_through)
         || fs.close_span(v_id, p_from, v_through, p_batch, p_by);
end $$;

-- Every message a closure batch owes, queued once per call: close, rain out, or an evening's extension.
create function fs.queue_closure_messages(p_batch uuid, p_by uuid, p_hold interval default interval '2 minutes')
returns int language plpgsql as $$
declare v_season uuid; n int; m int := 0;
begin
  select k.season_id into v_season
    from fs.closure_batches b join fs.closures k on k.id = b.closure_id where b.batch_id = p_batch limit 1;
  if v_season is null then return 0; end if;

  -- one message per coach for the whole batch, every lost date and field listed
  with lost as (
    select x.team_id as team, x.day, x.field_id from fs.calendar x
     where x.batch_id = p_batch and x.kind = 'practice' and x.state = 'off' and x.off_why in ('closure','rain')
    union all
    select gu.team_id, x.day, x.field_id from fs.calendar x join fs.guests gu on gu.calendar_id = x.id
     where x.batch_id = p_batch and x.kind = 'practice' and x.state = 'off' and x.off_why in ('closure','rain'))
  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, send_after, payload)
  select 'practice_taken', tc.person_id, ch.channel, 'practice_taken:' || p_batch || ':' || l.team,
         v_season, p_by, p_batch, now() + p_hold,
         jsonb_build_object('team', l.team, 'lost', jsonb_agg(jsonb_build_object(
           'day', l.day, 'field', l.field_id, 'reason', k.reason, 'rain', k.why = 'rain') order by l.day))
    from lost l
    join fs.closure_batches b on b.batch_id = p_batch
    join fs.closures k on k.id = b.closure_id and k.field_id = l.field_id
    join fs.team_coaches tc on tc.team_id = l.team
    cross join (values ('email'), ('push')) ch(channel)
   group by tc.person_id, l.team, ch.channel
  on conflict do nothing;
  get diagnostics n = row_count; m := m + n;

  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, send_after, payload)
  select 'game_changed', tc.person_id, ch.channel, 'game:' || gm.id || ':v' || gm.version,
         v_season, p_by, p_batch, now() + p_hold,
         jsonb_build_object('game', gm.id, 'change', 'postponed', 'reason', k.reason, 'rain', k.why = 'rain')
    from fs.closure_games cg
    join fs.games gm on gm.id = cg.game_id
    join fs.calendar x on x.game_id = gm.id and x.batch_id = p_batch and x.kind = 'game'
    join fs.closure_batches b on b.batch_id = p_batch
    join fs.closures k on k.id = b.closure_id and k.field_id = x.field_id
    join fs.team_coaches tc on tc.team_id in (gm.home_team_id, gm.away_team_id)
    cross join (values ('email'), ('push')) ch(channel)
   where cg.batch_id = p_batch
  on conflict do nothing;
  get diagnostics n = row_count; m := m + n;

  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, send_after, payload)
  select 'umpire_off', z.person_id, ch.channel, 'umpire_off:' || z.id || ':' || p_batch,
         v_season, p_by, p_batch, now() + p_hold, jsonb_build_object('game', z.game_id, 'rain', z.off_why = 'rain')
    from fs.assignments z cross join (values ('email'), ('push')) ch(channel)
   where z.batch_id = p_batch and z.state = 'off' and z.off_why in ('closure','rain')
  on conflict do nothing;
  get diagnostics n = row_count; m := m + n;

  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, send_after, payload)
  select 'umpire_summary', r.person_id, 'email', 'umpire_summary:' || p_batch,
         v_season, p_by, p_batch, now() + p_hold, jsonb_build_object('umpires_off', u.n)
    from fs.roles r
    cross join (select count(*) as n from fs.assignments z
                 where z.batch_id = p_batch and z.state = 'off' and z.off_why in ('closure','rain')) u
   where r.role = 'umpire_lead' and u.n > 0
  on conflict do nothing;
  get diagnostics n = row_count; m := m + n;
  return m;
end $$;

-- 6:00 PM each evening (the design's hourly job): an order still closed "until reopened" takes the day after tomorrow.
create function fs.extend_closures(p_today date) returns int language plpgsql as $$
declare k fs.closures; v_to date; v_batch uuid; n int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('fs_bulk'));
  for k in select c.* from fs.closures c join fs.seasons s on s.id = c.season_id
            where c.to_day is null and c.reopened_from is null and c.undone_at is null
              and c.closed_through < least(p_today + 2, s.last_day)
            order by c.made_at loop
    v_to := least(p_today + 2, (select last_day from fs.seasons where id = k.season_id));
    v_batch := gen_random_uuid();
    perform fs.close_span(k.id, greatest(k.closed_through + 1, p_today)::timestamp, v_to, v_batch, k.made_by);
    perform fs.queue_closure_messages(v_batch, k.made_by, interval '0 minutes');
    insert into fs.log (via, action, subject, batch_id, detail)
    values ('job', 'closure_extended', k.field_id::text, v_batch, jsonb_build_object('closure', k.id, 'through', v_to));
    n := n + 1;
  end loop;
  return n;
end $$;

-- Undo of a close or a rain out, inside its 2 minutes. The design's fs_api.undo calls this when the batch made a closure.
create function fs.undo_closure(p_batch uuid, p_by uuid) returns jsonb language plpgsql as $$
declare n_rows int; n_games int; n_umps int; n_orders int;
begin
  -- the closure rows end first, so the time is free to give back
  update fs.calendar set state = 'off', off_why = 'undone', off_by = p_by, off_at = now()
   where batch_id = p_batch and kind = 'closure' and state = 'live';
  -- postponed games get their status and trail back
  update fs.games y set status = cg.was_status, trail = cg.was_trail
    from fs.closure_games cg where cg.batch_id = p_batch and cg.game_id = y.id;
  get diagnostics n_games = row_count;
  -- practices, league events, drafts and games come back as they were
  update fs.calendar x
     set state = case when x.kind = 'game' and (select g.status from fs.games g where g.id = x.game_id) = 'draft'
                      then 'draft' else 'live' end,
         off_why = null, off_by = null, off_at = null
   where x.batch_id = p_batch and x.kind <> 'closure' and x.state = 'off' and x.off_why in ('closure','rain');
  get diagnostics n_rows = row_count;
  update fs.assignments set state = 'on', off_why = null
   where batch_id = p_batch and state = 'off' and off_why in ('closure','rain');
  get diagnostics n_umps = row_count;
  update fs.outbox set state = 'skipped' where batch_id = p_batch and state = 'queued';
  -- the orders this batch made count for nothing; a batch that only extended an order gives its days back
  update fs.closures k set closed_through = b.from_at::date - 1
    from fs.closure_batches b
   where b.batch_id = p_batch and b.closure_id = k.id and k.batch_id <> p_batch;
  with k as (
    update fs.closures c set undone_at = now() where c.batch_id = p_batch and c.undone_at is null
    returning c.id, c.issue_id),
  i as (
    update fs.issues x set closure_id = null, updated_at = now() from k where x.id = k.issue_id and x.closure_id = k.id
    returning x.id),
  e as (
    insert into fs.issue_events (issue_id, person_id, what, note) select i.id, p_by, 'note', 'Close undone.' from i
    returning 1),
  w as (
    update fs.work_days wd set closure_id = null from k where wd.closure_id = k.id
    returning 1)
  select count(*) into n_orders from k;
  return jsonb_build_object('rows', n_rows, 'games', n_games, 'umpires', n_umps, 'orders', n_orders);
end $$;
