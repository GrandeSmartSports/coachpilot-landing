-- The one read every booking and game screen starts from: held time the league may offer.
-- Two warnings ride along for the board side only; neither removes time (12/9). fs.open_times does not pass them on.
create view fs.usable_held as
select h.id, h.season_id, h.permit_id, h.field_id, h.day,
       greatest(h.start_time, coalesce(r.earliest, h.start_time)) as start_time,
       least(h.end_time, coalesce(r.latest, h.end_time)) as end_time,
       p.status <> 'approved' as not_agreed,                    -- To confirm or Asked: "Not agreed yet"
       o.needs_insurance and not fs.covered(o.id, h.day) as not_covered   -- "Not covered": red if the rule is confirmed, else amber
  from fs.held h
  join fs.permits p on p.id = h.permit_id and fs.offered(p.status)
  join fs.fields f on f.id = h.field_id and f.active
  join fs.sites s on s.id = f.site_id and s.active
  join fs.owners o on o.id = s.owner_id
  cross join lateral (
    select max(x.at_time) filter (where x.rule = 'earliest_start') as earliest,
           min(x.at_time) filter (where x.rule = 'latest_end') as latest,
           bool_or(x.rule = 'nothing_after' and h.day > x.from_day) as too_late
      from fs.owner_rules x
     where x.owner_id = o.id and (x.site_id is null or x.site_id = s.id)
       and (x.dows is null or extract(isodow from h.day)::int = any (x.dows))) r
 where h.status = 'held'
   and not coalesce(r.too_late, false)                          -- owner hours and last dates still trim (question 7)
   and greatest(h.start_time, coalesce(r.earliest, h.start_time)) < least(h.end_time, coalesce(r.latest, h.end_time));

-- The design's calendar guard, reading the same rule as fs.usable_held, so a practice or game can sit on
-- To confirm and Asked time as well as Agreed. Everything else in it is unchanged.
create or replace function fs.calendar_needs_held_time() returns trigger language plpgsql as $$
begin
  if new.state <> 'off' and new.kind <> 'closure' and new.field_id is not null then
    perform 1 from fs.held h
      join fs.permits p on p.id = h.permit_id and fs.offered(p.status)
     where h.field_id = new.field_id and h.status = 'held'
       and h.during @> tsrange(new.day + new.start_time, new.day + new.end_time)
     for share of h;                         -- holds the window: it cannot be given back in the same instant
    if not found then raise exception 'no_field_time'; end if;
  end if;
  return new;
end $$;

-- The design's fs.open_times, with its first step reading fs.usable_held. Everything after it is unchanged.
create or replace function fs.open_times(p_season uuid, p_from date, p_to date)
returns table (field_id uuid, day date, start_time time, end_time time)
language sql stable as $$
  with rule as (
    select practice_minutes as pm, practice_min_minutes as mm, light_minutes as lm
    from fs.seasons where id = p_season
  ),
  win as (
    select u.field_id, u.day,
           tsrange(u.day + u.start_time,
                   u.day + case when f.has_lights then u.end_time
                                else greatest(u.start_time, least(u.end_time, d.sunset + make_interval(mins => r.lm))) end) as w
    from fs.usable_held u
    join fs.fields f on f.id = u.field_id
    join fs.daylight d on d.day = u.day
    cross join rule r
    where u.season_id = p_season and u.day between p_from and p_to
  ),
  gap as (
    select w.field_id, w.day, g.free
    from win w
    cross join lateral unnest(
      tsmultirange(w.w) - coalesce((select range_agg(c.during) from fs.calendar c
                                    where c.field_id = w.field_id and c.state <> 'off' and c.during && w.w),
                                   '{}'::tsmultirange)) as g(free)
    where not isempty(w.w)
  ),
  cut as (
    select g.field_id, g.day, lower(g.free) as s, upper(g.free) as e, r.pm, r.mm,
           floor(extract(epoch from upper(g.free) - lower(g.free)) / 60 / r.pm)::int as n
    from gap g cross join rule r
  )
  select c.field_id, c.day, b.s::time, b.e::time
  from cut c
  cross join lateral (
    select c.s + make_interval(mins => i * c.pm) as s,
           case when i = c.n - 1 and c.e - (c.s + make_interval(mins => c.n * c.pm)) < make_interval(mins => c.mm)
                then c.e else c.s + make_interval(mins => (i + 1) * c.pm) end as e
    from generate_series(0, c.n - 1) as i
    union all
    select c.s + make_interval(mins => c.n * c.pm), c.e
    where c.e - (c.s + make_interval(mins => c.n * c.pm)) >= make_interval(mins => c.mm)
  ) b
$$;

-- The design's cancel list, with the owner's notice rule, rain read from the order's reason code, and a "not covered" column at the end.
create or replace view fs.cancel_list as
select h.id, p.request_ref, f.owner_name, f.park, f.name as field, h.day, h.start_time, h.end_time, h.status,
       round(extract(epoch from h.end_time - h.start_time) / 3600 * f.rate_cents_per_hour / 100.0, 2) as dollars,
       fs.business_days_before(h.day, coalesce(
         (select max(r.days) from fs.owner_rules r
           where r.owner_id = si.owner_id and r.rule = 'cancel_notice' and (r.site_id is null or r.site_id = si.id)),
         s.cancel_business_days)) as give_back_by,
       exists (select 1 from fs.calendar c join fs.closures k on k.id = c.closure_id
                where c.field_id = h.field_id and c.kind = 'closure' and c.state = 'live'
                  and k.why = 'rain' and c.during && h.during) as rained_out,
       not exists (select 1 from fs.open_times(h.season_id, h.day, h.day) o
                    where o.field_id = h.field_id) as no_usable_time,
       o.needs_insurance and not fs.covered(o.id, h.day) as not_covered
from fs.held h
join fs.permits p on p.id = h.permit_id and p.owner = 'district' and p.status = 'approved'
join fs.fields f on f.id = h.field_id
join fs.sites si on si.id = f.site_id
join fs.owners o on o.id = si.owner_id
join fs.seasons s on s.id = h.season_id
where h.status in ('held','cancelling')
  and not exists (select 1 from fs.calendar c
                   where c.field_id = h.field_id and c.state <> 'off' and c.kind <> 'closure' and c.during && h.during);

-- "Propose from sizes": fill empty fit cells from the field's distances and the division's sizes. Never overwrites a cell.
-- An unknown size (empty) proposes practice only; the grid shows the cell "size not confirmed".
alter table fs.divisions
  add column base_feet int,                                    -- the division's base distance; empty = any
  add column rubber_feet int;                                  -- its pitching distance; empty = no pitcher (Tee Ball, Coach Pitch)
create function fs.propose_fits(p_season uuid) returns int language plpgsql as $$
declare n int;
begin
  insert into fs.field_fits (field_id, division_id, practice, games, confirmed)
  select f.id, d.id, true,
         coalesce(f.use = 'game_practice'
                  and (d.base_feet is null or d.base_feet = any (f.base_feet))
                  and (d.rubber_feet is null or d.rubber_feet = any (f.rubber_feet) or f.rubber_nail_down), false),
         false
    from fs.fields f cross join fs.divisions d
   where d.season_id = p_season and f.active
  on conflict (field_id, division_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
