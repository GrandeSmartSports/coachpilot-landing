create function fs.open_times(p_season uuid, p_from date, p_to date)
returns table (field_id uuid, day date, start_time time, end_time time)
language sql stable as $$
  with rule as (
    select practice_minutes as pm, practice_min_minutes as mm, light_minutes as lm
    from fs.seasons where id = p_season
  ),
  win as (       -- each held window under an approved request, cut off at last light on fields with no lights
    select h.field_id, h.day,
           tsrange(h.day + h.start_time,
                   h.day + case when f.has_lights then h.end_time
                                else greatest(h.start_time, least(h.end_time, d.sunset + make_interval(mins => r.lm))) end) as w
    from fs.held h
    join fs.permits p on p.id = h.permit_id and p.status = 'approved'
    join fs.fields f on f.id = h.field_id and f.active
    join fs.daylight d on d.day = h.day
    cross join rule r
    where h.season_id = p_season and h.status = 'held' and h.day between p_from and p_to
  ),
  gap as (       -- minus everything that sits on it, draft games included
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
