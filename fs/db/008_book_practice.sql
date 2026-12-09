create function fs.book_one(p_team uuid, p_field uuid, p_day date, p_start time, p_by uuid,
                            p_series uuid, p_now timestamp, p_as_scheduler boolean default false)
returns uuid language plpgsql as $$
declare
  t fs.teams; d fs.divisions; s fs.seasons; st fs.stretches;
  v_end time; v_week date := date_trunc('week', p_day)::date; v_have int; v_id uuid;
begin
  select * into strict t from fs.teams where id = p_team and active for update;   -- one booking at a time per team
  select * into strict d from fs.divisions where id = t.division_id;
  select * into strict s from fs.seasons where id = t.season_id;
  select * into st from fs.stretches where season_id = s.id and p_day between first_day and last_day;
  if p_day + p_start <= p_now then raise exception 'in_the_past'; end if;
  if not p_as_scheduler then
    if d.booking_opens_at is null or p_now < d.booking_opens_at
       or st.id is null or p_now < st.opens_at
       or (d.first_practice_on is not null and p_day < d.first_practice_on) then
      raise exception 'not_open_yet';
    end if;
    if not exists (select 1 from fs.field_fits ff
                    where ff.field_id = p_field and ff.division_id = d.id and ff.practice) then
      raise exception 'field_does_not_fit';
    end if;
    -- equal share first: the stretch's share per week (Mon to Sun) until that week's leftovers open.
    -- A shared practice counts for the guest team too, because fs.busy holds both teams.
    select count(*) into v_have from fs.busy b join fs.calendar c on c.id = b.calendar_id
     where b.who = p_team and not b.is_game and c.day between v_week and v_week + 6;
    if v_have >= st.share and p_now < fs.extras_open_at(s.id, v_week) then
      raise exception 'share_for_now';
    end if;
  end if;
  select o.end_time into v_end from fs.open_times(s.id, p_day, p_day) o
   where o.field_id = p_field and o.start_time = p_start;
  if v_end is null then raise exception 'not_open'; end if;
  insert into fs.calendar (season_id, field_id, day, start_time, end_time, kind, team_id, series_id, made_by)
  values (s.id, p_field, p_day, p_start, v_end, 'practice', p_team, p_series, p_by)
  returning id into v_id;
  return v_id;
exception
  when exclusion_violation then
    if sqlerrm like '%one_place_at_a_time%' then raise exception 'team_busy'; end if;
    raise exception 'not_open';                                -- someone else took it in the same instant
end $$;

create function fs_api.book_practice(p_token text, p_request uuid, p_team uuid, p_field uuid,
                                     p_day date, p_start time, p_weekly boolean default true,
                                     p_now timestamp default null)   -- the router never passes p_now; tests do
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_now timestamp := coalesce(p_now, fs.league_now());
  v_sched boolean := fs.has_role(me, 'scheduler');
  v_seen jsonb; v_last date; v_series uuid; d date;
  booked date[] := '{}'; skipped jsonb := '[]';
begin
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;            -- a repeated tap gets the first answer
  if not v_sched and not exists (select 1 from fs.team_coaches where team_id = p_team and person_id = me) then
    raise exception 'not_your_team';
  end if;
  select st.last_day into v_last from fs.stretches st join fs.teams t on t.season_id = st.season_id
   where t.id = p_team and p_day between st.first_day and st.last_day;
  if not p_weekly or v_last is null then v_last := p_day; end if;
  if p_weekly then
    insert into fs.series (team_id, field_id, dow, start_time, first_day, last_day)
    values (p_team, p_field, extract(isodow from p_day)::int, p_start, p_day, v_last)
    returning id into v_series;
  end if;
  for d in select g::date from generate_series(p_day::timestamp, v_last::timestamp, interval '7 days') g loop
    begin
      perform fs.book_one(p_team, p_field, d, p_start, me, v_series, v_now, v_sched);
      booked := booked || d;
    exception when raise_exception then
      if d = p_day then raise; end if;                         -- the date the coach tapped must succeed
      skipped := skipped || jsonb_build_object('day', d, 'why', sqlerrm);   -- later dates are named, not fatal
    end;
  end loop;
  insert into fs.log (person_id, action, subject, detail)
  values (me, 'practice_booked', p_team::text,
          jsonb_build_object('field', p_field, 'start', p_start, 'days', to_jsonb(booked), 'skipped', skipped));
  return fs.remember(p_request, jsonb_build_object('booked', to_jsonb(booked), 'skipped', skipped, 'series', v_series));
end $$;
