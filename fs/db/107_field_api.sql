create function fs.coach_team(p_person uuid) returns uuid language sql stable as $$
  select t.id from fs.team_coaches tc
    join fs.teams t on t.id = tc.team_id and t.active
    join fs.seasons s on s.id = t.season_id and s.status <> 'archived'
   where tc.person_id = p_person
   order by s.status = 'open' desc limit 1
$$;

-- One site's codes (12/9): the fields crew, Schedulers, and coaches whose team is booked at that site this week
-- or later: a practice it holds or shares as a guest, or a posted game, home or away.
create function fs.may_see_codes(p_person uuid, p_site uuid, p_today date) returns boolean language sql stable as $$
  select fs.has_role(p_person, 'fields_crew') or fs.has_role(p_person, 'scheduler')
      or exists (
        select 1 from fs.team_coaches tc
          join fs.teams t on t.id = tc.team_id and t.active
          join fs.calendar c on c.state = 'live' and c.kind in ('practice','game')
          join fs.fields f on f.id = c.field_id and f.site_id = p_site
          left join fs.games g on g.id = c.game_id
         where tc.person_id = p_person
           and c.day >= date_trunc('week', p_today)::date            -- Monday of this week, then everything ahead
           and (c.team_id = t.id
                or t.id in (g.home_team_id, g.away_team_id)
                or exists (select 1 from fs.guests gu where gu.calendar_id = c.id and gu.team_id = t.id)))
$$;

create function fs.current_season() returns uuid language sql stable as $$
  select id from fs.seasons where status <> 'archived' order by status = 'open' desc, first_day desc limit 1
$$;

-- The Site page and the Field page read this one call. The owner, insurance and request status go to the board side only.
create function fs_api.site_page(p_token text, p_site uuid, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_now timestamp := coalesce(p_now, fs.league_now());         -- the router never passes p_now; tests do
  v_crew boolean := fs.has_role(me, 'fields_crew') or fs.has_role(me, 'scheduler');
  v_board boolean := v_crew or fs.has_role(me, 'viewer') or fs.has_role(me, 'umpire_lead');
  v_reporter boolean; v jsonb;
begin
  v_reporter := v_crew or fs.coach_team(me) is not null
             or exists (select 1 from fs.umpires u where u.person_id = me and u.active);
  if not (v_reporter or v_board) then raise exception 'not_allowed'; end if;
  select jsonb_build_object(
    'site', jsonb_build_object('id', s.id, 'name', s.name, 'address', s.address,
                               'address_confirmed', s.address_confirmed, 'lat', s.lat, 'lng', s.lng,
                               'pin_confirmed', s.pin_confirmed, 'access', s.access_note, 'parking', s.parking_note,
                               'restrooms', s.restrooms, 'storage', s.storage_note,
                               'owner_contact', case when v_crew then s.owner_contact end)
            || case when v_board then jsonb_build_object(        -- board side only: never on the coach side (12/9)
                 'owner', o.name,
                 'insurance', jsonb_build_object('needed', o.needs_insurance, 'rule_confirmed', o.insurance_rule_confirmed,
                                                 'covered_to', fs.covered_to(o.id, v_now::date)))
               else '{}'::jsonb end,
    'fields', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', f.id, 'key', f.key, 'name', f.name, 'use', f.use, 'surface', f.surface,
                 'lights', f.has_lights, 'base_feet', f.base_feet, 'rubber_feet', f.rubber_feet,
                 'nail_down', f.rubber_nail_down, 'bases', f.bases, 'size_confirmed', f.size_confirmed,
                 'closure', fs.open_order(f.id, v_now),         -- set: the screen draws Reopen and "Change reason or extend"
                 'closed', (select k.reason from fs.closures k where k.id = fs.open_order(f.id, v_now)),
                 'gear', (select coalesce(jsonb_object_agg(g.item, jsonb_build_object('state', g.state, 'where', g.kept_in)), '{}')
                            from fs.field_gear g where g.field_id = f.id),
                 'photos', (select coalesce(jsonb_agg(ph.thumb_path order by ph.made_at desc), '[]')
                              from fs.photos ph where ph.field_id = f.id and ph.state = 'ready' and ph.on_field_page))
                 -- board side only: the status of each request on this field this season ("Not agreed yet" if any is not Agreed)
                 || case when v_board then jsonb_build_object('requests',
                      (select coalesce(jsonb_agg(distinct p.status), '[]') from fs.permits p
                        where p.season_id = fs.current_season()
                          and p.id in (select pf.permit_id from fs.permit_fields pf where pf.field_id = f.id
                                       union select h.permit_id from fs.held h where h.field_id = f.id)))
                    else '{}'::jsonb end
               order by f.sort, f.name), '[]') from fs.fields f where f.site_id = s.id and f.active),
    -- the crew and board see every open report; coaches and umpires see one once the crew has warned or closed, and their own
    'problems', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', case when v_crew then i.id end, 'ref', i.ref, 'field', i.field_id, 'kind', i.kind,
                   'subject', i.subject, 'status', i.status, 'since', i.made_at::date, 'with_owner', i.with_owner_on,
                   'by', case when v_crew then case when p.under_18 then split_part(p.name, ' ', 1) || ' (Umpire)'
                                                    else p.name end end) order by i.made_at desc), '[]')
                   from fs.issues i join fs.people p on p.id = i.reported_by
                  where i.site_id = s.id and i.status in ('open','in_progress')
                    and (v_board or i.reported_by = me or i.closure_id is not null
                         or exists (select 1 from fs.issue_events e where e.issue_id = i.id and e.what = 'warned'))),
    'actions', to_jsonb(array_remove(array[
                 case when v_reporter then 'report' end,
                 case when fs.may_see_codes(me, s.id, v_now::date)
                       and exists (select 1 from fs.lock_codes lc where lc.site_id = s.id)
                      then 'show_codes' end,
                 case when v_crew then 'edit' end,
                 case when v_crew then 'close_field' end,
                 case when v_crew then 'rain_out_today' end], null)))
    into v
    from fs.sites s join fs.owners o on o.id = s.owner_id
   where s.id = p_site and s.active;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

-- Lock codes leave the database only here, and every showing is logged.
create function fs_api.show_codes(p_token text, p_site uuid, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare me uuid := fs.whoami(p_token); v jsonb;
begin
  if not fs.may_see_codes(me, p_site, coalesce(p_now, fs.league_now())::date) then raise exception 'not_allowed'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('label', lc.label, 'field', lc.field_id, 'kind', lc.kind,
                                               'code', lc.code, 'key_at', lc.held_by)
                            order by lc.label), '[]')
    into v from fs.lock_codes lc where lc.site_id = p_site;
  insert into fs.log (person_id, action, subject) values (me, 'codes_shown', p_site::text);
  return jsonb_build_object('codes', v);
end $$;

-- Report a problem: three taps on the phone, one call here.
create function fs_api.report_problem(p_token text, p_request uuid, p_kind text,
                                      p_field uuid default null, p_site uuid default null,
                                      p_note text default null, p_same uuid default null,
                                      p_now timestamp default null)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_now timestamp := coalesce(p_now, fs.league_now());
  v_seen jsonb; v_team uuid := fs.coach_team(me); v_as text; v_label text; v_site uuid; v_name text;
  v_note text := nullif(trim(p_note), ''); i fs.issues; v_call text; v_urgent boolean;
begin
  v_as := case when fs.has_role(me, 'fields_crew') then 'fields_crew'
               when fs.has_role(me, 'scheduler') then 'scheduler'
               when v_team is not null then 'coach'
               when exists (select 1 from fs.umpires u where u.person_id = me and u.active) then 'umpire' end;
  if v_as is null then raise exception 'not_allowed'; end if;
  v_label := case p_kind when 'safety' then 'Safety' when 'cannot_play' then 'Can''t play'
                         when 'equipment' then 'Equipment' when 'supplies' then 'Supplies' end;
  if v_label is null then raise exception 'pick_a_kind'; end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  if p_field is not null then
    select f.site_id, f.park || ' ' || f.name into v_site, v_name from fs.fields f where f.id = p_field and f.active;
  else
    select s.id, s.short_name into v_site, v_name from fs.sites s where s.id = p_site and s.active;
  end if;
  if v_site is null then raise exception 'pick_a_field'; end if;

  if p_same is not null then                                   -- "Same thing?" "Yes, add me": no second report, no second alert
    select * into i from fs.issues
     where id = p_same and site_id = v_site and kind = p_kind and status in ('open','in_progress')
       and (p_field is null or field_id is null or field_id = p_field);   -- the same field, or a report on the whole site
    if found then
      insert into fs.issue_events (issue_id, person_id, what, note) values (i.id, me, 'me_too', v_note);
      insert into fs.log (person_id, action, subject) values (me, 'report_same', i.id::text);
      return fs.remember(p_request, jsonb_build_object('issue', i.id, 'ref', i.ref, 'same', true));
    end if;
  end if;

  -- urgent: Safety, Can't play, or any kind on a field with a practice or game running or starting within 2 hours
  v_urgent := p_kind in ('safety','cannot_play') or exists (
    select 1 from fs.calendar c join fs.fields f on f.id = c.field_id
     where c.state = 'live' and c.kind in ('practice','game')
       and (f.id = p_field or (p_field is null and f.site_id = v_site))
       and c.during && tsrange(v_now, v_now + interval '2 hours'));

  insert into fs.issues (season_id, category, kind, site_id, field_id, subject, details, team_id, reported_by, reported_as)
  values (fs.current_season(), 'field_issue', p_kind, v_site, p_field, v_label || ': ' || v_name, v_note, v_team, me, v_as)
  returning * into i;
  insert into fs.issue_events (issue_id, person_id, what, status, note) values (i.id, me, 'filed', 'open', v_note);

  -- the crew and the board mailboxes; urgent ones also by phone alert. No season: fields work is never in test mode.
  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, payload)
  select case when v_urgent then 'field_problem_urgent' else 'field_problem' end,
         who.person_id, ch.channel, 'issue:' || i.id || ':filed', null, me,
         jsonb_build_object('issue', i.id, 'ref', i.ref, 'subject', i.subject, 'note', v_note, 'as', v_as,
                            'in_use', v_urgent and p_kind not in ('safety','cannot_play'))
    from (select r.person_id from fs.roles r where r.role = 'fields_crew'
          union
          select bc.person_id from fs.board_contacts bc
           where bc.active and (bc.role = 'Fields' or (bc.role = 'Safety' and p_kind = 'safety'))) who
    cross join (values ('email'), ('push')) ch(channel)
   where who.person_id <> me
     and (ch.channel = 'email' or v_urgent)
  on conflict do nothing;

  if v_urgent then
    select p.phone into v_call from fs.roles r join fs.people p on p.id = r.person_id
     where r.role = 'fields_crew' and r.on_call and p.active;
  end if;
  insert into fs.log (person_id, action, subject, detail)
  values (me, 'report_filed', i.id::text, jsonb_build_object('ref', i.ref, 'kind', p_kind, 'field', p_field, 'urgent', v_urgent));
  return fs.remember(p_request, jsonb_build_object('issue', i.id, 'ref', i.ref, 'call', v_call));
end $$;

-- The crew works a report. Each step is one history line; the reporter hears replies and endings.
create function fs_api.work_issue(p_token text, p_request uuid, p_issue uuid, p_action text,
                                  p_note text default null, p_to uuid default null)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_seen jsonb; i fs.issues; v_note text := nullif(trim(p_note), ''); v_ev bigint; v_tell boolean := false;
begin
  select * into i from fs.issues where id = p_issue for update;
  if not found then raise exception 'not_found'; end if;
  if not (fs.has_role(me, 'scheduler') or (i.category = 'field_issue' and fs.has_role(me, 'fields_crew'))) then
    raise exception 'not_allowed';
  end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  if p_action in ('take','assign','fixed','owner_job','not_ours') and i.status not in ('open','in_progress') then
    raise exception 'not_open';                                -- the screen offers "Open again" first
  end if;
  if p_action = 'open_again' and i.status in ('open','in_progress') then raise exception 'still_open'; end if;
  case p_action
    when 'take' then
      update fs.issues set assigned_to = me, status = 'in_progress', updated_at = now() where id = i.id;
    when 'assign' then
      if not (fs.has_role(p_to, 'fields_crew') or fs.has_role(p_to, 'scheduler')) then raise exception 'not_crew'; end if;
      update fs.issues set assigned_to = p_to, status = 'in_progress', updated_at = now() where id = i.id;
      insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, payload)
      values ('field_problem', p_to, 'email', 'issue:' || i.id || ':assigned:' || p_to, null, me,
              jsonb_build_object('issue', i.id, 'ref', i.ref, 'subject', i.subject, 'assigned', true))
      on conflict do nothing;
    when 'reply' then
      if v_note is null then raise exception 'say_something'; end if;
      update fs.issues set response = v_note, updated_at = now() where id = i.id;
      v_tell := true;
    when 'fixed' then
      update fs.issues set status = 'resolved', resolved_at = now(), response = coalesce(v_note, 'Fixed.'), updated_at = now()
       where id = i.id;
      v_tell := true;
    when 'owner_job' then                                      -- the school or city must fix it: stays In progress, "With owners"
      if v_note is null then raise exception 'say_who'; end if;
      update fs.issues set status = 'in_progress', with_owner_on = fs.league_now()::date, response = v_note,
             assigned_to = coalesce(assigned_to, me), updated_at = now()
       where id = i.id;
      v_tell := true;
    when 'not_ours' then
      if v_note is null then raise exception 'say_why'; end if;
      update fs.issues set status = 'closed', resolved_at = now(), response = v_note, updated_at = now() where id = i.id;
      v_tell := true;
    when 'open_again' then
      update fs.issues set status = 'open', resolved_at = null, assigned_to = null, with_owner_on = null, updated_at = now()
       where id = i.id;
    when 'note' then
      if v_note is null then raise exception 'say_something'; end if;
    else raise exception 'bad_action';
  end case;
  insert into fs.issue_events (issue_id, person_id, what, status, note, to_reporter)
  select i.id, me,
         case p_action when 'take' then 'taken' when 'assign' then 'assigned' when 'reply' then 'reply'
                       when 'owner_job' then 'owner_job' when 'note' then 'note' else 'status' end,
         x.status, coalesce(v_note, case when p_action = 'fixed' then 'Fixed.' end), v_tell
    from fs.issues x where x.id = i.id
  returning id into v_ev;
  if v_tell and i.reported_by <> me then
    insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, payload)
    select 'report_answered', x.reported_by, 'email', 'issue:' || x.id || ':ev:' || v_ev, null, me,
           jsonb_build_object('issue', x.id, 'ref', x.ref, 'subject', x.subject, 'status', x.status, 'says', x.response)
      from fs.issues x where x.id = i.id;
  end if;
  insert into fs.log (person_id, action, subject, detail)
  values (me, 'report_' || p_action, i.id::text, jsonb_build_object('ref', i.ref, 'to', p_to));
  return fs.remember(p_request, jsonb_build_object('issue', i.id,
                                                   'status', (select status from fs.issues where id = i.id)));
end $$;

-- Warn the teams booked there in the next 7 days, and the umpires on those games, without closing the field.
create function fs_api.warn_teams(p_token text, p_request uuid, p_issue uuid, p_text text,
                                  p_now timestamp default null)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_now timestamp := coalesce(p_now, fs.league_now()); v_seen jsonb; i fs.issues; n int;
begin
  if not (fs.has_role(me, 'fields_crew') or fs.has_role(me, 'scheduler')) then raise exception 'not_allowed'; end if;
  select * into strict i from fs.issues where id = p_issue;
  if i.field_id is null then raise exception 'pick_a_field'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'say_something'; end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  with hit as (
    select c.* from fs.calendar c
     where c.field_id = i.field_id and c.state = 'live' and c.kind in ('practice','game')
       and c.day + c.start_time between v_now and v_now + interval '7 days'),
  teams as (
    select team_id as t from hit where kind = 'practice'
    union select gu.team_id from fs.guests gu join hit on hit.id = gu.calendar_id
    union select unnest(array[gm.home_team_id, gm.away_team_id]) from fs.games gm join hit on hit.game_id = gm.id),
  who as (
    select tc.person_id from teams join fs.team_coaches tc on tc.team_id = teams.t
    union
    select a.person_id from fs.assignments a join hit on hit.game_id = a.game_id where a.state = 'on')
  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, payload)
  select 'field_warning', who.person_id, ch.channel, 'warn:' || i.id || ':' || p_request, i.season_id, me,
         jsonb_build_object('field', i.field_id, 'says', trim(p_text))
    from who cross join (values ('email'), ('push')) ch(channel)
  on conflict do nothing;
  get diagnostics n = row_count;
  insert into fs.issue_events (issue_id, person_id, what, note) values (i.id, me, 'warned', trim(p_text));
  insert into fs.log (person_id, action, subject, detail) values (me, 'teams_warned', i.id::text, jsonb_build_object('messages', n));
  return fs.remember(p_request, jsonb_build_object('messages', n));
end $$;

-- Close a field, or every field at its site. With p_preview it only counts, for the screen before "Close it".
-- The crew's "Rain out today" is this call with p_why 'rain', p_to_day today and p_whole_site as picked.
create function fs_api.close_field(p_token text, p_request uuid, p_field uuid, p_reason text,
                                   p_from timestamp default null, p_to_day date default null,
                                   p_issue uuid default null, p_why text default null,
                                   p_preview boolean default false, p_now timestamp default null,
                                   p_whole_site boolean default false)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_from timestamp := coalesce(p_from, p_now, fs.league_now());
  v_seen jsonb; v_season uuid; v_last date; v_through date; v_span tsrange; v_batch uuid := gen_random_uuid();
  v_fields uuid[]; f uuid; r jsonb; v jsonb; v_main uuid; v_ids uuid[] := '{}';
  n_prac int := 0; n_games int := 0; n_drafts int := 0; n_events int := 0; n_umps int := 0;
begin
  if not (fs.has_role(me, 'fields_crew') or fs.has_role(me, 'scheduler')) then raise exception 'not_allowed'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'say_why'; end if;
  -- the season the date falls in, or the next one: a field can be closed in January for the Warm Up or a dry run
  select id, last_day into v_season, v_last from fs.seasons
   where status <> 'archived' and v_from::date <= last_day
   order by status = 'open' desc, first_day limit 1;
  if v_season is null then raise exception 'no_season'; end if;
  v_through := least(coalesce(p_to_day, v_from::date + 1), v_last);
  -- one field, or every active field at its site that is not already closed then
  if not p_whole_site then
    if fs.open_order(p_field, v_from) is not null then raise exception 'already_closed'; end if;
    v_fields := array[p_field];
  else
    select array_agg(x.id order by x.sort, x.name) into v_fields from fs.fields x
     where x.active and x.site_id = (select site_id from fs.fields where id = p_field)
       and fs.open_order(x.id, v_from) is null;
    if v_fields is null then raise exception 'already_closed'; end if;
  end if;
  if p_preview then
    v_span := tsrange(v_from, (v_through + 1)::timestamp);
    with hit as (
      select c.* from fs.calendar c
       where c.field_id = any (v_fields) and c.state in ('live','draft') and c.kind <> 'closure' and c.during && v_span),
    teams as (
      select team_id as t from hit where kind = 'practice'
      union select gu.team_id from fs.guests gu join hit on hit.id = gu.calendar_id
      union select unnest(array[gm.home_team_id, gm.away_team_id]) from fs.games gm
              join hit on hit.game_id = gm.id and hit.state = 'live')
    select jsonb_build_object(
      'through',   v_through,
      'fields',    cardinality(v_fields),
      'practices', (select count(*) from hit where kind = 'practice'),
      'games',     (select count(*) from hit where kind = 'game' and state = 'live'),
      'drafts',    (select count(*) from hit where kind = 'game' and state = 'draft'),
      'events',    (select count(*) from hit where kind = 'league'),
      'umpires',   (select count(*) from fs.assignments a join hit on hit.game_id = a.game_id and hit.state = 'live'
                     where a.state = 'on'),
      'coaches',   (select count(distinct tc.person_id) from fs.team_coaches tc join teams on teams.t = tc.team_id))
      into v;
    return v;
  end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  if p_issue is not null and not exists (select 1 from fs.issues where id = p_issue and field_id = p_field) then
    raise exception 'wrong_report';
  end if;
  perform pg_advisory_xact_lock(hashtext('fs_bulk'));          -- one bulk action at a time, as in the design
  foreach f in array v_fields loop
    r := fs.close_field(v_season, f, v_from, p_to_day, trim(p_reason),
                        coalesce(p_why, case when p_issue is null then 'other' else 'problem' end),
                        case when f = p_field then p_issue end, me, v_batch);
    v_ids := v_ids || (r->>'closure')::uuid;
    if f = p_field then v_main := (r->>'closure')::uuid; end if;
    n_prac := n_prac + (r->>'practices')::int; n_games := n_games + (r->>'games')::int;
    n_drafts := n_drafts + (r->>'drafts')::int; n_events := n_events + (r->>'events')::int;
    n_umps := n_umps + (r->>'umpires')::int;
  end loop;
  perform fs.queue_closure_messages(v_batch, me);              -- once, after every field is done
  if p_issue is not null then
    update fs.issues set closure_id = v_main, updated_at = now() where id = p_issue;
    insert into fs.issue_events (issue_id, person_id, what, note, to_reporter)
    values (p_issue, me, 'closed_field', trim(p_reason), true);
    insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, send_after, payload)
    select 'report_answered', x.reported_by, 'email', 'issue:' || x.id || ':closed:' || v_batch, null, me, v_batch,
           now() + interval '2 minutes', jsonb_build_object('issue', x.id, 'ref', x.ref, 'says', 'Field closed. ' || trim(p_reason))
      from fs.issues x where x.id = p_issue and x.reported_by <> me;
  end if;
  v := jsonb_build_object('closure', v_main, 'closures', to_jsonb(v_ids), 'through', v_through,
                          'practices', n_prac, 'games', n_games, 'drafts', n_drafts, 'events', n_events, 'umpires', n_umps);
  insert into fs.log (person_id, action, subject, batch_id, detail) values (me, 'field_closed', p_field::text, v_batch, v);
  return fs.remember(p_request, v || jsonb_build_object('batch', v_batch));
end $$;

-- Reopen a closed field from a time. Coaches who lost dates still ahead hear first.
create function fs_api.reopen_field(p_token text, p_request uuid, p_closure uuid,
                                    p_from timestamp default null, p_fixed boolean default false,
                                    p_now timestamp default null)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_from timestamp := coalesce(p_from, p_now, fs.league_now());
  v_seen jsonb; k fs.closures; n_rows int; n_told int; v_batch uuid := gen_random_uuid(); v_ev bigint;
begin
  if not (fs.has_role(me, 'fields_crew') or fs.has_role(me, 'scheduler')) then raise exception 'not_allowed'; end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  select * into strict k from fs.closures where id = p_closure for update;
  if k.reopened_from is not null then raise exception 'already_open'; end if;
  if k.undone_at is not null then raise exception 'undone'; end if;
  update fs.calendar set state = 'off', off_why = 'reopened', batch_id = v_batch, off_by = me, off_at = now()
   where closure_id = k.id and state = 'live' and lower(during) >= v_from;
  get diagnostics n_rows = row_count;
  update fs.calendar set end_time = v_from::time, batch_id = v_batch
   where closure_id = k.id and state = 'live' and during @> v_from and v_from::time > start_time;
  update fs.closures set reopened_from = v_from, reopened_by = me where id = k.id;   -- the evening job stops growing it

  -- every batch of this order: the close and each evening's extension
  with b as (select batch_id from fs.closure_batches where closure_id = k.id),
  lost as (
    select x.team_id as team, x.day from fs.calendar x join b on b.batch_id = x.batch_id
     where x.field_id = k.field_id and x.kind = 'practice' and x.state = 'off' and x.off_why in ('closure','rain')
       and x.day + x.start_time >= v_from
    union all
    select gu.team_id, x.day from fs.calendar x join b on b.batch_id = x.batch_id join fs.guests gu on gu.calendar_id = x.id
     where x.field_id = k.field_id and x.kind = 'practice' and x.state = 'off' and x.off_why in ('closure','rain')
       and x.day + x.start_time >= v_from)
  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, payload)
  select 'field_reopened', tc.person_id, ch.channel, 'reopened:' || k.id || ':' || l.team, k.season_id, me, v_batch,
         jsonb_build_object('field', k.field_id, 'team', l.team, 'from', v_from, 'days', jsonb_agg(l.day order by l.day))
    from lost l join fs.team_coaches tc on tc.team_id = l.team
    cross join (values ('email'), ('push')) ch(channel)
   group by tc.person_id, l.team, ch.channel;
  get diagnostics n_told = row_count;

  if k.issue_id is not null then
    if p_fixed then
      update fs.issues set status = 'resolved', resolved_at = now(), response = 'Fixed. The field is open again.',
             updated_at = now()
       where id = k.issue_id and status in ('open','in_progress');
    end if;
    insert into fs.issue_events (issue_id, person_id, what, status, note, to_reporter)
    select k.issue_id, me, 'reopened', x.status, 'The field is open again.', true from fs.issues x where x.id = k.issue_id
    returning id into v_ev;
    insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, payload)
    select 'report_answered', x.reported_by, 'email', 'issue:' || x.id || ':ev:' || v_ev, null, me, v_batch,
           jsonb_build_object('issue', x.id, 'ref', x.ref, 'status', x.status, 'says', 'The field is open again.')
      from fs.issues x where x.id = k.issue_id and x.reported_by <> me;
  end if;
  insert into fs.log (person_id, action, subject, batch_id, detail)
  values (me, 'field_reopened', k.field_id::text, v_batch, jsonb_build_object('closure', k.id, 'from', v_from, 'rows', n_rows));
  return fs.remember(p_request, jsonb_build_object('rows_ended', n_rows, 'messages', n_told));
end $$;

-- A photo: the database checks who and how many; the router hands out the one-time upload address.
create function fs_api.photo_ticket(p_token text, p_request uuid, p_bytes int,
                                    p_issue uuid default null, p_field uuid default null)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_crew boolean := fs.has_role(me, 'fields_crew') or fs.has_role(me, 'scheduler');
  v_seen jsonb; i fs.issues; v_id uuid := gen_random_uuid(); v_path text;
begin
  if num_nonnulls(p_issue, p_field) <> 1 then raise exception 'one_place'; end if;
  if p_bytes > 700000 then raise exception 'photo_too_big'; end if;
  if p_issue is not null then
    select * into i from fs.issues where id = p_issue;
    -- the reporter, or someone who said "Same thing", for 24 hours
    if not found or not (v_crew
         or (i.reported_by = me and i.made_at > now() - interval '24 hours')
         or exists (select 1 from fs.issue_events e where e.issue_id = i.id and e.person_id = me
                       and e.what = 'me_too' and e.at > now() - interval '24 hours')) then
      raise exception 'not_allowed';
    end if;
    if (select count(*) from fs.photos where issue_id = p_issue and state <> 'removed') >= 3 then
      raise exception 'photo_limit';
    end if;
  else
    if not v_crew then raise exception 'not_allowed'; end if;
    if (select count(*) from fs.photos where field_id = p_field and state <> 'removed') >= 12 then
      raise exception 'photo_limit';
    end if;
  end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  v_path := case when p_issue is not null then 'reports/' || p_issue else 'fields/' || p_field end || '/' || v_id;
  insert into fs.photos (id, path, thumb_path, field_id, issue_id, bytes, made_by)
  values (v_id, v_path || '.jpg', v_path || '-t.jpg', p_field, p_issue, p_bytes, me);
  if p_issue is not null then
    insert into fs.issue_events (issue_id, person_id, what) values (p_issue, me, 'photo');
  end if;
  return fs.remember(p_request, jsonb_build_object('photo', v_id, 'path', v_path || '.jpg', 'thumb', v_path || '-t.jpg'));
end $$;

create function fs_api.photo_ready(p_token text, p_photo uuid) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare me uuid := fs.whoami(p_token);
begin
  update fs.photos set state = 'ready' where id = p_photo and made_by = me and state = 'pending';
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ready', true);
end $$;

-- One prep tick. "Problem" opens a report so it lands on the crew list. No item and 'done' is "All good".
create function fs_api.prep_check(p_token text, p_request uuid, p_field uuid, p_item uuid, p_state text,
                                  p_kind text default 'equipment', p_note text default null)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare me uuid := fs.whoami(p_token); v_seen jsonb; v_issue uuid; r jsonb; n int;
begin
  if not (fs.has_role(me, 'fields_crew') or fs.has_role(me, 'scheduler')) then raise exception 'not_allowed'; end if;
  if p_state not in ('not_yet','done','problem','not_needed') then raise exception 'bad_state'; end if;
  if p_item is null and p_state <> 'done' then raise exception 'pick_an_item'; end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  if p_item is null then                                       -- "All good": every item that fits this field and is not ticked yet
    insert into fs.prep_checks (season_id, field_id, item_id, state, by_person, at)
    select fs.current_season(), f.id, it.id, 'done', me, now()
      from fs.prep_items it cross join fs.fields f
     where f.id = p_field and it.active
       and (it.applies_to = 'all'
            or (it.applies_to = 'games' and f.use = 'game_practice')
            or (it.applies_to = 'dirt' and f.surface <> 'turf')
            or (it.applies_to = 'job_box' and exists (select 1 from fs.field_gear g where g.field_id = f.id
                                                       and g.item = 'job_box' and g.state in ('yes','shared'))))
    on conflict (season_id, field_id, item_id) do update
      set state = 'done', by_person = excluded.by_person, at = excluded.at
      where fs.prep_checks.state = 'not_yet';
    get diagnostics n = row_count;
    return fs.remember(p_request, jsonb_build_object('state', 'done', 'ticked', n));
  end if;
  if p_state = 'problem' then
    r := fs_api.report_problem(p_token, gen_random_uuid(), p_kind, p_field, null,
                               coalesce(nullif(trim(p_note), ''), (select label from fs.prep_items where id = p_item)));
    v_issue := (r->>'issue')::uuid;
  end if;
  insert into fs.prep_checks (season_id, field_id, item_id, state, issue_id, by_person, at)
  values (fs.current_season(), p_field, p_item, p_state, v_issue, me, now())
  on conflict (season_id, field_id, item_id) do update
    set state = excluded.state, issue_id = coalesce(excluded.issue_id, fs.prep_checks.issue_id),
        by_person = excluded.by_person, at = excluded.at;
  return fs.remember(p_request, jsonb_build_object('state', p_state, 'issue', v_issue));
end $$;
