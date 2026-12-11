-- Divisions on fields (owner's decisions, Dec 11, on the approved "Field Views and Divisions" preview). NEW; files
-- 001 to 206 are unchanged (a few functions are replaced here, each said below).
--
-- 1. Recommended from sizes, always. Which divisions fit a field is worked out from the field's sizes and the
--    division's sizes every time it is read, never stored and never confirmed: a division fits a field when one of the
--    field's base distances is the division's; practice wherever it fits; games too on a games and practice field when
--    the division has no pitcher or one of the field's rubber distances is the division's.
--    A nail down rubber is its own category: it matches no division's rubber distance, so on a nail down field with no
--    rubber distance on file a division with a pitcher is practice only, and its games are set by hand. A field with
--    real distances as well uses its distances. A field with no base pegs (portable bases) is its own category too:
--    nothing is recommended there, every division is set by hand. A field whose base distance is not known gets
--    nothing until someone fills it in.
-- 2. People change only what is wrong. fs.field_fits now holds people's changes only: one row is one person's choice
--    (No, Practice, Games or Both) for one field and one division, with who and when (set_by, set_at). No row: the
--    field follows the recommendation, and keeps following it when its sizes change; a choice stays through size
--    changes. Picking the recommended answer is no choice at all (the row goes). Every change, and every Back to
--    recommended, is one fs.log line with who, when, before and after; a field's change list reads those lines.
-- 3. Any board member may change division fits, and fill in or fix a field's facts (base paths, pitching rubber,
--    bases, lights, surface, games or practice) and its gear. Everything else stays as it was: owners, requests,
--    insurance and contacts as before (Scheduler, and the crew for contacts), sites and needs for the crew and the
--    Scheduler, a field's name, notes and use this season for the Scheduler.
--
-- Replaced here: fs.check_changes and fs.form (so the forms and the edits read one list, fs.my_keys), fs_api.me (it
-- tells the page whether this person may change field facts), fs.book_one (practice booking reads the fit that holds
-- now, recommended or chosen, instead of requiring a row), fs.propose_fits (109, retired: it would store every cell
-- as a person's choice with nobody's name, and it read a nail down rubber as every distance; it now refuses).

-- ---------- divisions as families see them ----------

alter table fs.divisions
  add column also_called text,                                 -- the other name families use: 'Minors', 'Intermediate'
  add column rubber_inches int check (rubber_inches between 1 and 11);   -- Juniors baseball: 60 ft 6 in (fits match on rubber_feet)
-- Baseball and softball both have an AA, an AAA and a Majors: a name is one per sport in a season.
alter table fs.divisions drop constraint divisions_season_id_name_key;
alter table fs.divisions add constraint divisions_season_sport_name_key unique (season_id, sport, name);

-- 'Softball Majors'; Challenger is its own sport and its own name.
create function fs.division_name(p_division uuid) returns text language sql stable as $$
  select case when d.sport = 'challenger' then d.name else initcap(d.sport) || ' ' || d.name end
    from fs.divisions d where d.id = p_division
$$;

-- One division as the board shows it.
create function fs.division_card(p_division uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('id', d.id, 'sport', d.sport, 'name', d.name, 'also', d.also_called,
                            'base_feet', d.base_feet, 'rubber_feet', d.rubber_feet, 'rubber_inches', d.rubber_inches)
    from fs.divisions d where d.id = p_division
$$;

-- The board's order: baseball, softball, Challenger; then the league's own order.
create function fs.division_order(p_sport text, p_sort int, p_name text) returns text language sql immutable as $$
  select coalesce(array_position(array['baseball','softball','challenger'], p_sport), 9)::text || '.'
         || lpad(coalesce(p_sort, 0)::text, 6, '0') || '.' || p_name
$$;

-- ---------- the recommendation ----------

alter table fs.field_fits
  add column set_by uuid references fs.people,                 -- who chose (empty only on rows made before people's changes)
  add column set_at timestamptz;                               -- when

-- A row's answer in one word: 'no', 'p' (practice only), 'g' (games only), 'both'.
create function fs.fit_of(p_practice boolean, p_games boolean) returns text language sql immutable as $$
  select case when p_practice and p_games then 'both' when p_games then 'g' when p_practice then 'p' else 'no' end
$$;

-- Why a field has no recommendation, or games set by hand: 'sizes' (base distance not known), 'pegs' (no base pegs:
-- every division set by hand), 'nail' (a games and practice field with a nail down rubber and no rubber distance:
-- games for a division with a pitcher set by hand; a practice only field has no games to set). Empty: the sizes
-- decide everything.
create function fs.fit_why(f fs.fields) returns text language sql immutable as $$
  select case when f.base_feet is null then 'sizes'
              when cardinality(f.base_feet) = 0 then 'pegs'
              when f.rubber_nail_down and coalesce(cardinality(f.rubber_feet), 0) = 0 and f.use = 'game_practice' then 'nail' end
$$;

-- The recommendation for one field and one division: 'both' (games and practice), 'p' (practice only), 'no', or empty
-- (nothing recommended: base distance not known, or no base pegs). The nail down flag is not read: it matches no
-- division's rubber distance.
create function fs.fit_rec(f fs.fields, d fs.divisions) returns text language sql immutable as $$
  select case
    when f.base_feet is null or cardinality(f.base_feet) = 0 then null
    when d.base_feet is not null and not (d.base_feet = any (f.base_feet)) then 'no'
    when f.use = 'game_practice' and (d.rubber_feet is null or d.rubber_feet = any (coalesce(f.rubber_feet, '{}'::int[]))) then 'both'
    else 'p' end
$$;

-- Every field (or one) against every division of a season: the recommendation, a person's choice when there is one
-- (with who and when), and what holds now.
create function fs.fit_cells(p_season uuid, p_field uuid default null)
returns table (field_id uuid, division_id uuid, rec text, mine text, set_by uuid, set_at timestamptz, fit text)
language sql stable as $$
  select f.id, d.id, fs.fit_rec(f, d), x.mine, ff.set_by, ff.set_at, coalesce(x.mine, fs.fit_rec(f, d))
    from fs.fields f cross join fs.divisions d
    left join fs.field_fits ff on ff.field_id = f.id and ff.division_id = d.id
    cross join lateral (select case when ff.field_id is not null then fs.fit_of(ff.practice, ff.games) end as mine) x
   where d.season_id = p_season and (p_field is null or f.id = p_field)
$$;

-- What holds now for one field and one division: a person's choice, else the recommendation.
create function fs.fit_now(p_field uuid, p_division uuid) returns text language sql stable as $$
  select coalesce((select fs.fit_of(ff.practice, ff.games) from fs.field_fits ff
                    where ff.field_id = p_field and ff.division_id = p_division),
                  (select fs.fit_rec(f, d) from fs.fields f, fs.divisions d where f.id = p_field and d.id = p_division))
$$;

-- Practice booking (design file 008, replaced): unchanged but for the fit check, which reads what holds now
-- (a person's choice, else the recommendation) instead of requiring a stored row.
create or replace function fs.book_one(p_team uuid, p_field uuid, p_day date, p_start time, p_by uuid,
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
    if coalesce(fs.fit_now(p_field, d.id), 'no') not in ('p','both') then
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

-- "Propose from sizes" (109, replaced): retired. Since 207 a row in fs.field_fits is a person's choice, so filling
-- every empty cell would freeze every field as "Changed" by nobody, and it read a nail down rubber as every pitched
-- distance (owner, Dec 11: its own category). The recommendation is worked out on every read instead (fs.fit_rec).
create or replace function fs.propose_fits(p_season uuid) returns int language plpgsql as $$
begin
  raise exception 'not_used';
end $$;

-- ---------- who may change what ----------

-- What any board member may change (owner, Dec 11): a field's facts and its gear. Board members are asked to fill in
-- what is missing, and to fix a wrong size where they see it.
create function fs.member_keys(p_kind text) returns text[] language sql immutable as $$
  select case p_kind
    when 'field' then array['use','surface','base_feet','rubber_feet','rubber_nail_down','bases','has_lights','lights_confirmed']
    when 'gear' then array['state','qty','kept_in','checked_on']
    else '{}'::text[] end
$$;

-- What this person may change on a kind of record: their level's keys (fs.edit_keys), and for every board member the
-- field facts and gear. The one list the forms and the edits both read.
create function fs.my_keys(p_person uuid, p_kind text) returns text[] language plpgsql stable as $$
declare v text[] := fs.edit_keys(p_kind, fs.board_edits(p_person));
begin
  if fs.board_reader(p_person) then
    v := v || array(select k from unnest(fs.member_keys(p_kind)) k where not (k = any (v)));
  end if;
  return v;
end $$;

-- 203, replaced: the same refusals, read from fs.my_keys.
create or replace function fs.check_changes(p_person uuid, p_kind text, p_changes jsonb) returns void language plpgsql as $$
declare v_keys text[] := fs.my_keys(p_person, p_kind); v_key text;
begin
  if cardinality(v_keys) = 0 then raise exception 'not_allowed'; end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb then
    raise exception 'nothing_to_change';
  end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key = any (v_keys) then continue; end if;
    if v_key = any (fs.edit_keys(p_kind, 'all')) then raise exception 'not_allowed'; end if;
    raise exception 'bad_change';
  end loop;
end $$;

-- 203's form, kept as it is under a new name; the form a page reads now says what this person may change from
-- fs.my_keys, the same list the edits check.
alter function fs.form(text, uuid, uuid) rename to form_record;
create function fs.form(p_kind text, p_id uuid, p_person uuid) returns jsonb language sql stable as $$
  select fs.form_record(p_kind, p_id, p_person) || jsonb_build_object('can_edit', to_jsonb(fs.my_keys(p_person, p_kind)))
$$;

-- 014's "me", replaced: the same answer, and "facts": whether this person may change field facts, gear and divisions
-- on fields (every board member).
create or replace function fs_api.me(p_token text) returns jsonb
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
           'facts', fs.board_reader(me),
           'tabs', to_jsonb(case when v_roles && array['scheduler','fields_crew','viewer','umpire_lead']
                                 then array['status','fields','owners','needs','more'] else array['more'] end))
    into v from fs.people p where p.id = me;
  return v;
end $$;

-- ---------- reads ----------

-- One field's history as its page lists it, newest first: fact, gear and division changes, each with who and when
-- (and the league day it happened, for "today").
create function fs.field_changes(p_field uuid, p_limit int default 50) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(x.line order by x.at desc, x.id desc), '[]'::jsonb) from (
    select l.at, l.id, jsonb_build_object(
             'at', l.at, 'on', (l.at at time zone coalesce((select g.tz from fs.league g), 'America/Los_Angeles'))::date,
             'by', pe.name, 'action', l.action, 'before', l.detail -> 'before', 'after', l.detail -> 'after',
             'item', l.detail ->> 'item', 'division', l.detail ->> 'division_name') as line
      from fs.log l left join fs.people pe on pe.id = l.person_id
     where l.subject = p_field::text and l.action in ('field_edited','gear_edited','fit_set')
     order by l.at desc, l.id desc limit p_limit) x
$$;

-- The fields in use with their facts and, for every division of the season, the recommendation and any person's
-- choice: the Overview's "The fields" rows, every list, each division's page and the grid read this one call.
create function fs_api.field_views(p_token text, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.board_me(p_token); v_now timestamp := coalesce(p_now, fs.league_now());
  v_season uuid := fs.current_season(); v jsonb;
begin
  with live as (
    select f.* from fs.fields f join fs.sites si on si.id = f.site_id where f.active and si.active),
  cells as (
    select c.*, pe.name as by_name from fs.fit_cells(v_season) c join live l on l.id = c.field_id
      left join fs.people pe on pe.id = c.set_by)
  select jsonb_build_object(
    'today', v_now::date,
    'season', (select jsonb_build_object('id', s.id, 'name', s.name) from fs.seasons s where s.id = v_season),
    'can_change', fs.board_reader(v_me),
    'divisions', (select coalesce(jsonb_agg(fs.division_card(d.id) order by fs.division_order(d.sport, d.sort, d.name)), '[]'::jsonb)
                    from fs.divisions d where d.season_id = v_season),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object('id', si.id, 'key', si.key, 'name', si.name, 'short_name', si.short_name,
                                                           'owner', o.name) order by si.name), '[]'::jsonb)
                from fs.sites si join fs.owners o on o.id = si.owner_id where exists (select 1 from live l where l.site_id = si.id)),
    'fields', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', l.id, 'key', l.key, 'site', l.site_id, 'name', l.name, 'park', l.park, 'use', l.use, 'surface', l.surface,
                 'base_feet', l.base_feet, 'rubber_feet', l.rubber_feet, 'nail_down', l.rubber_nail_down, 'bases', l.bases,
                 'lights', l.has_lights, 'lights_confirmed', l.lights_confirmed, 'lights_known', l.has_lights or l.lights_confirmed,
                 'why', fs.fit_why(l),
                 'rec', (select coalesce(jsonb_object_agg(c.division_id, c.rec), '{}'::jsonb) from cells c where c.field_id = l.id),
                 'mine', (select coalesce(jsonb_object_agg(c.division_id, jsonb_build_object('v', c.mine, 'by', c.by_name, 'at', c.set_at))
                                          filter (where c.mine is not null), '{}'::jsonb) from cells c where c.field_id = l.id))
               order by si.name, l.sort, l.name), '[]'::jsonb)
                 from live l join fs.sites si on si.id = l.site_id))
    into v;
  return v;
end $$;

-- One field's divisions for its page: each division of the season with its recommendation, a person's choice (who,
-- when) and what holds now; why nothing is recommended or games are set by hand; the field's change list.
create function fs_api.field_divisions(p_token text, p_field uuid) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v_season uuid := fs.current_season(); v jsonb;
begin
  select jsonb_build_object(
    'field', jsonb_build_object('id', f.id, 'key', f.key, 'name', f.name, 'park', f.park, 'use', f.use,
                                'base_feet', f.base_feet, 'rubber_feet', f.rubber_feet, 'nail_down', f.rubber_nail_down),
    'why', fs.fit_why(f),
    'season', (select jsonb_build_object('id', s.id, 'name', s.name) from fs.seasons s where s.id = v_season),
    'divisions', (select coalesce(jsonb_agg(fs.division_card(d.id) || jsonb_build_object('rec', c.rec, 'mine', c.mine, 'fit', c.fit,
                                                                                         'by', pe.name, 'at', c.set_at)
                                            order by fs.division_order(d.sport, d.sort, d.name)), '[]'::jsonb)
                    from fs.fit_cells(v_season, f.id) c join fs.divisions d on d.id = c.division_id
                    left join fs.people pe on pe.id = c.set_by),
    'changes', fs.field_changes(f.id),
    'today', fs.league_now()::date,
    'can_change', fs.board_reader(v_me))
    into v
    from fs.fields f where f.id = p_field;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

-- ---------- changes ----------

-- One division on one field: 'no', 'p' (practice only), 'g' (games only), 'both', or 'rec' (back to recommended).
-- Any board member. The recommended answer clears a choice, so the field keeps following its sizes. One log line with
-- who, when, before and after whenever something changed; a repeated tap returns the first answer.
create function fs_api.set_fit(p_token text, p_request uuid, p_field uuid, p_division uuid, p_choice text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.whoami(p_token); v_seen jsonb; f fs.fields; d fs.divisions;
  v_rec text; v_was text; v_mine text;
begin
  if not fs.board_reader(v_me) then raise exception 'not_allowed'; end if;
  if p_choice is null or p_choice not in ('no','p','g','both','rec') then raise exception 'bad_value'; end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into f from fs.fields where id = p_field for update;
  if not found then raise exception 'not_found'; end if;
  select * into d from fs.divisions where id = p_division;
  if not found then raise exception 'not_found'; end if;
  -- only this season's divisions: every read and clear_fits look at this season alone (a page left open over a
  -- season change could otherwise save a choice nobody sees)
  if d.season_id is distinct from fs.current_season() then raise exception 'not_found'; end if;
  v_rec := fs.fit_rec(f, d);
  select fs.fit_of(ff.practice, ff.games) into v_was from fs.field_fits ff where ff.field_id = p_field and ff.division_id = p_division;
  v_mine := case when p_choice = 'rec' or p_choice = v_rec then null else p_choice end;
  if v_mine is null then
    delete from fs.field_fits where field_id = p_field and division_id = p_division;
  elsif v_was is distinct from v_mine then
    insert into fs.field_fits (field_id, division_id, practice, games, confirmed, set_by, set_at)
    values (p_field, p_division, v_mine in ('p','both'), v_mine in ('g','both'), true, v_me, now())
    on conflict (field_id, division_id) do update
      set practice = excluded.practice, games = excluded.games, confirmed = true, set_by = excluded.set_by, set_at = excluded.set_at;
  end if;
  if v_was is distinct from v_mine then
    insert into fs.log (person_id, action, subject, detail)
    values (v_me, 'fit_set', p_field::text, jsonb_build_object(
      'kind', 'fit', 'id', p_field, 'division', p_division, 'division_name', fs.division_name(p_division),
      'before', jsonb_build_object('fit', coalesce(v_was, v_rec), 'set', v_was is not null),
      'after', jsonb_build_object('fit', coalesce(v_mine, v_rec), 'set', v_mine is not null)));
  end if;
  return fs.remember(p_request, jsonb_build_object('changed', v_was is distinct from v_mine, 'fit', coalesce(v_mine, v_rec),
                                                   'rec', v_rec, 'mine', v_mine));
end $$;

-- Back to recommended for every division of the season on one field. One log line per division that had a choice.
create function fs_api.clear_fits(p_token text, p_request uuid, p_field uuid) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.whoami(p_token); v_seen jsonb; f fs.fields; r record; v_rec text; v_out jsonb := '[]'::jsonb;
begin
  if not fs.board_reader(v_me) then raise exception 'not_allowed'; end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into f from fs.fields where id = p_field for update;
  if not found then raise exception 'not_found'; end if;
  for r in delete from fs.field_fits ff using fs.divisions d
            where ff.field_id = p_field and d.id = ff.division_id and d.season_id = fs.current_season()
           returning ff.division_id, ff.practice, ff.games loop
    select fs.fit_rec(f, d) into v_rec from fs.divisions d where d.id = r.division_id;
    insert into fs.log (person_id, action, subject, detail)
    values (v_me, 'fit_set', p_field::text, jsonb_build_object(
      'kind', 'fit', 'id', p_field, 'division', r.division_id, 'division_name', fs.division_name(r.division_id),
      'before', jsonb_build_object('fit', fs.fit_of(r.practice, r.games), 'set', true),
      'after', jsonb_build_object('fit', v_rec, 'set', false)));
    v_out := v_out || jsonb_build_object('division', r.division_id, 'was', fs.fit_of(r.practice, r.games));
  end loop;
  return fs.remember(p_request, jsonb_build_object('cleared', v_out));
end $$;
