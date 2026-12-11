-- The board pass (owner's request, Dec 11): reads for the Overview, the Fields tab, To do and the league's
-- policies, the open problems at one site and the day each certificate was entered. NEW; nothing in the earlier files
-- changes. Up front the board shows what rarely changes (field facts,
-- getting in, contacts) and what the board keeps current itself (closures, problems); paperwork status moves to
-- Season setup, read there through the earlier calls. To do is worked out from the field and site records each
-- time it is read, so it empties as facts are filled in and never goes stale; the stored needs are not part of it.
-- Board side only (fs.board_me): the Scheduler, the fields crew, viewers and the umpire lead read; coaches, umpires
-- and strangers are refused. Reads only: nothing here changes, adds or deletes a row.

-- ---------- what is still blank ----------

-- A site's getting-in facts still blank, in the order To do shows them.
create function fs.site_blanks(p_site uuid) returns text[] language sql stable as $$
  select array_remove(array[
           case when nullif(trim(s.address), '') is null then 'address' end,
           case when nullif(trim(s.access_note), '') is null then 'access' end,
           case when nullif(trim(s.parking_note), '') is null then 'parking' end,
           case when nullif(trim(s.restrooms), '') is null then 'restrooms' end,
           case when nullif(trim(s.storage_note), '') is null then 'storage' end], null)
    from fs.sites s where s.id = p_site
$$;

-- A field's facts still blank: base distance, pitching rubber (no distance and no nail down rubber, as the field page
-- reads it), bases, lights (no lights and nobody checked), gear (no item known).
create function fs.field_blanks(p_field uuid) returns text[] language sql stable as $$
  select array_remove(array[
           case when f.base_feet is null then 'base_feet' end,
           case when f.rubber_feet is null and not f.rubber_nail_down then 'rubber_feet' end,
           case when f.bases = 'unknown' then 'bases' end,
           case when not f.has_lights and not f.lights_confirmed then 'lights' end,
           case when not exists (select 1 from fs.field_gear g where g.field_id = f.id and g.state <> 'unknown')
                then 'gear' end], null)
    from fs.fields f where f.id = p_field
$$;

-- The sites in use: active, with at least one active field.
create function fs.site_in_use(p_site uuid) returns boolean language sql stable as $$
  select exists (select 1 from fs.sites s join fs.fields f on f.site_id = s.id
                  where s.id = p_site and s.active and f.active)
$$;

-- How much To do holds, counted as the list shows it: sites in use with a blank getting-in fact, fields in use with a
-- blank of their own, and every blank fact once.
create function fs.todo_count() returns jsonb language sql stable as $$
  with s as (select si.id, fs.site_blanks(si.id) as b from fs.sites si where fs.site_in_use(si.id)),
       f as (select fl.id, fl.site_id, fs.field_blanks(fl.id) as b from fs.fields fl join s on s.id = fl.site_id where fl.active)
  select jsonb_build_object(
           'fields', (select count(*) from f where cardinality(f.b) > 0),
           'sites', (select count(*) from s where cardinality(s.b) > 0),
           'items', (select coalesce(sum(cardinality(s.b)), 0) from s) + (select coalesce(sum(cardinality(f.b)), 0) from f))
$$;

-- ---------- words ----------

-- One short facts line with nothing about checks or paperwork; an unknown fact is left out (To do lists it):
-- 'practice only · 60, 70 ft bases · rubber 46 · lights · turf'.
create function fs.facts_short(p_field uuid) returns text language sql stable as $$
  select concat_ws(' · ',
           case when f.use = 'practice' then 'practice only' end,
           case when f.base_feet is null then null
                when cardinality(f.base_feet) = 0 then 'no base pegs'
                else array_to_string(f.base_feet, ', ') || ' ft bases' end,
           case when f.rubber_feet is null then case when f.rubber_nail_down then 'nail down rubber' end
                when cardinality(f.rubber_feet) = 0 then case when f.rubber_nail_down then 'nail down rubber' else 'no rubber' end
                else 'rubber ' || array_to_string(f.rubber_feet, ', ') || case when f.rubber_nail_down then ' or nail down' else '' end end,
           case when f.has_lights then 'lights' end,
           case f.surface when 'turf' then 'turf' when 'grass' then 'grass' else 'grass and dirt' end)
    from fs.fields f where f.id = p_field
$$;

-- The order closing a field at a minute, as the board shows it: its reason, why, from when and until when
-- (to_day empty = until the fields crew reopens it). Empty when the field is open.
create function fs.closed_now(p_field uuid, p_now timestamp) returns jsonb language sql stable as $$
  select jsonb_build_object('closure', k.id, 'reason', k.reason, 'why', k.why, 'from_day', k.from_day,
                            'to_day', k.to_day, 'made_at', k.made_at, 'by', pe.name)
    from fs.closures k left join fs.people pe on pe.id = k.made_by
   where k.id = fs.open_order(p_field, p_now)
$$;

-- The open problems, one definition for every screen: open or in progress field reports (the crew's and coaches'
-- reports about a field or a site) at a site in use. Gear, practice and volunteer requests are not field problems.
create function fs.open_problems() returns setof fs.issues language sql stable as $$
  select i.* from fs.issues i join fs.sites si on si.id = i.site_id
   where si.active and i.category = 'field_issue' and i.status in ('open','in_progress')
$$;

-- One open report as the board lists it: where, what the reporter wrote, its kind and the day it was filed, in the
-- league's own time (a report filed at 5:30 PM is filed that day, not the next).
create function fs.problem_card(p_issue uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('ref', i.ref, 'subject', i.subject, 'kind', i.kind, 'details', nullif(trim(i.details), ''),
                            'status', i.status, 'field', i.field_id, 'site', i.site_id,
                            'where', coalesce(f.park || ' ' || f.name, si.name),
                            'since', (i.made_at at time zone coalesce((select l.tz from fs.league l), 'America/Los_Angeles'))::date,
                            'with_owner', i.with_owner_on)
    from fs.issues i join fs.sites si on si.id = i.site_id left join fs.fields f on f.id = i.field_id
   where i.id = p_issue
$$;

-- ---------- reads ----------

-- Overview: the season and its first and last day, how many fields and sites are in use, what is closed now and
-- the open problems (each only when there are any), a league picture that does not go stale (base distances,
-- pitching rubbers, lights, games or practice), the sites by name, and how much To do holds.
create function fs_api.league_overview(p_token text, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.board_me(p_token);
  v_now timestamp := coalesce(p_now, fs.league_now());
  v_season fs.seasons; v jsonb;
begin
  select * into v_season from fs.seasons where id = fs.current_season();
  with live as (
    select f.* from fs.fields f join fs.sites si on si.id = f.site_id where f.active and si.active),
  closed as (
    select l.id, l.park, l.name, l.site_id, l.sort, fs.closed_now(l.id, v_now) as k from live l)
  select jsonb_build_object(
    'today', v_now::date,
    'season', case when v_season.id is not null then jsonb_build_object(
                'id', v_season.id, 'name', v_season.name, 'status', v_season.status,
                'first_day', v_season.first_day, 'last_day', v_season.last_day) end,
    'fields', (select count(*) from live),
    'sites', (select count(distinct site_id) from live),
    'closed', (select coalesce(jsonb_agg(jsonb_build_object('field', c.id, 'name', c.park || ' ' || c.name, 'site', c.site_id)
                                         || c.k order by (c.k ->> 'from_day'), c.park, c.sort, c.name), '[]'::jsonb)
                 from closed c where c.k is not null),
    'problems', (select coalesce(jsonb_agg(fs.problem_card(i.id) order by i.made_at desc), '[]'::jsonb)
                   from fs.open_problems() i),
    'picture', jsonb_build_object(
       'bases', (select coalesce(jsonb_agg(jsonb_build_object('feet', b.feet, 'fields', b.n) order by b.feet), '[]'::jsonb)
                   from (select unnest(l.base_feet) as feet, count(*) as n from live l group by 1) b),
       'no_pegs', (select count(*) from live l where cardinality(l.base_feet) = 0),
       'multi_bases', (select count(*) from live l where cardinality(l.base_feet) > 1),
       'rubber', (select count(*) from live l where cardinality(l.rubber_feet) > 0),
       'rubber_feet', (select coalesce(jsonb_agg(r.feet order by r.feet), '[]'::jsonb)
                         from (select distinct unnest(l.rubber_feet) as feet from live l) r),
       'nail_down', (select count(*) from live l where l.rubber_nail_down),
       'lights', (select count(*) from live l where l.has_lights),
       'games', (select count(*) from live l where l.use = 'game_practice'),
       'practice', (select count(*) from live l where l.use = 'practice'),
       'turf', (select count(*) from live l where l.surface = 'turf')),
    'site_rows', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', si.id, 'name', si.name, 'short_name', si.short_name,
                    'owner', jsonb_build_object('id', o.id, 'name', o.name),
                    'fields', (select count(*) from live l where l.site_id = si.id))
                  order by si.name), '[]'::jsonb)
                    from fs.sites si join fs.owners o on o.id = si.owner_id
                   where exists (select 1 from live l where l.site_id = si.id)),
    'todo', fs.todo_count(),
    'can_edit', fs.board_edits(v_me) <> 'none')
    into v;
  return v;
end $$;

-- Fields: every site with its fields, in use or not, each with its short facts line and only the status the board
-- sets itself: closed now, open problems (a report on the whole site counts on the site).
create function fs_api.fields_page(p_token text, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v_now timestamp := coalesce(p_now, fs.league_now()); v jsonb;
begin
  select jsonb_build_object(
    'today', v_now::date,
    'sites', coalesce(jsonb_agg(jsonb_build_object(
       'id', si.id, 'key', si.key, 'name', si.name, 'short_name', si.short_name, 'active', si.active,
       'owner', jsonb_build_object('id', o.id, 'name', o.name),
       'problems', (select count(*) from fs.open_problems() i where i.site_id = si.id and i.field_id is null),
       'fields', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', f.id, 'key', f.key, 'name', f.name, 'park', f.park, 'active', f.active and si.active,
                    'use', f.use, 'surface', f.surface, 'base_feet', f.base_feet, 'rubber_feet', f.rubber_feet,
                    'nail_down', f.rubber_nail_down, 'bases', f.bases, 'lights', f.has_lights,
                    'lights_known', f.has_lights or f.lights_confirmed, 'facts', fs.facts_short(f.id),
                    'closed', fs.closed_now(f.id, v_now),
                    'problems', (select count(*) from fs.open_problems() i where i.field_id = f.id))
                  order by f.sort, f.name), '[]'::jsonb)
                    from fs.fields f where f.site_id = si.id))
     order by si.sort, si.name), '[]'::jsonb),
    'can_edit', fs.board_edits(v_me) <> 'none')
    into v
    from fs.sites si join fs.owners o on o.id = si.owner_id;
  return v;
end $$;

-- To do: only field information still blank, worked out from the records each time: per site in use, its blank
-- getting-in facts, then each field in use with its blank facts. A site or field with nothing blank is left out.
create function fs_api.todo_list(p_token text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v jsonb;
begin
  with s as (
    select si.id, si.name, si.short_name, si.sort, o.id as owner_id, o.name as owner_name, fs.site_blanks(si.id) as b
      from fs.sites si join fs.owners o on o.id = si.owner_id
     where fs.site_in_use(si.id)),
  f as (
    select fl.id, fl.site_id, fl.name, fl.park, fl.sort, fs.field_blanks(fl.id) as b
      from fs.fields fl join s on s.id = fl.site_id
     where fl.active)
  select jsonb_build_object(
    'sites', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', s.id, 'name', s.name, 'short_name', s.short_name,
                 'owner', jsonb_build_object('id', s.owner_id, 'name', s.owner_name),
                 'blanks', to_jsonb(s.b),
                 'fields', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'park', f.park,
                                                                         'blanks', to_jsonb(f.b))
                                                      order by f.sort, f.name), '[]'::jsonb)
                              from f where f.site_id = s.id and cardinality(f.b) > 0))
               order by s.sort, s.name)
          from s
         where cardinality(s.b) > 0 or exists (select 1 from f where f.site_id = s.id and cardinality(f.b) > 0)), '[]'::jsonb),
    'counts', fs.todo_count(),
    'can_edit', fs.board_edits(v_me) <> 'none')
    into v;
  return v;
end $$;

-- The league's own policies, newest first, with where each was read ('Little League Data Center, read Dec 9'): one
-- line per year on More, the full rows on Season setup.
create function fs_api.league_policies(p_token text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v jsonb;
begin
  select jsonb_build_object(
    'policies', coalesce(jsonb_agg(fs.policy_card(pol.id) || jsonb_build_object('source', pol.source, 'note', pol.note)
                                   order by pol.year desc), '[]'::jsonb))
    into v
    from fs.insurance_policies pol;
  return v;
end $$;

-- The open problems at one site (its fields' and its own), newest first, as the Overview lists them. The Field and
-- Site pages read this, so every screen counts and words a problem the same way.
create function fs_api.site_problems(p_token text, p_site uuid, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v_now timestamp := coalesce(p_now, fs.league_now()); v jsonb;
begin
  if not exists (select 1 from fs.sites s where s.id = p_site) then raise exception 'not_found'; end if;
  select jsonb_build_object(
    'today', v_now::date,
    'problems', coalesce(jsonb_agg(fs.problem_card(i.id) order by i.made_at desc), '[]'::jsonb))
    into v
    from fs.open_problems() i where i.site_id = p_site;
  return v;
end $$;

-- The day each certificate was entered (league time), so a certificate not delivered yet still shows a date.
create function fs_api.cert_dates(p_token text) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v jsonb;
begin
  select jsonb_build_object(
    'certs', coalesce(jsonb_agg(jsonb_build_object(
               'id', c.id, 'owner', c.owner_id,
               'entered_on', (c.entered_at at time zone coalesce((select l.tz from fs.league l), 'America/Los_Angeles'))::date)
             order by c.entered_at), '[]'::jsonb))
    into v
    from fs.insurance_certs c;
  return v;
end $$;
