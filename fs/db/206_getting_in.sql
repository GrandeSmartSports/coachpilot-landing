-- Getting in (owner's word, Dec 11: "Gates and restrooms may not be known"). To do stops asking for the gate and lot
-- and for the restrooms: they stay on the site page as optional lines, but a site is not "to do" without them. To do
-- keeps the address, parking and storage, and lists an address on file that nobody has checked at the site as one to
-- check (Season setup's "Missing facts" counts addresses the same way). The Overview's site rows carry the site key,
-- so the page can show each site's aerial picture (fields/league/sites/<key>-thumb.jpg). Replaces two functions from
-- 205; no table changes and no row is written.

-- A site's getting-in facts still blank, in the order To do shows them. The gate and lot (access_note) and the
-- restrooms are optional: never blank here. 'address_check': an address is on file but nobody has checked it.
create or replace function fs.site_blanks(p_site uuid) returns text[] language sql stable as $$
  select array_remove(array[
           case when nullif(trim(s.address), '') is null then 'address'
                when not s.address_confirmed then 'address_check' end,
           case when nullif(trim(s.parking_note), '') is null then 'parking' end,
           case when nullif(trim(s.storage_note), '') is null then 'storage' end], null)
    from fs.sites s where s.id = p_site
$$;

-- Overview, as in 205, with each site row's key added.
create or replace function fs_api.league_overview(p_token text, p_now timestamp default null) returns jsonb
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
                    'id', si.id, 'key', si.key, 'name', si.name, 'short_name', si.short_name,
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
