create table fs.stretches (                                    -- a run of weeks with one share number and one opening time
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references fs.seasons,
  name text not null,
  first_day date not null,                                     -- a Monday
  last_day date not null check (last_day >= first_day),        -- a Sunday
  share int not null default 1 check (share between 1 and 3),  -- practices a team may hold in a week before leftovers open
  opens_at timestamp not null,                                 -- no date in the stretch can be booked before this
  exclude using gist (season_id with =, daterange(first_day, last_day, '[]') with &&)
);

-- When a week's leftovers open: the latest of the Sunday clock, the stretch opening plus the wait,
-- and the last opening of any division that practises that week plus the wait.
create function fs.extras_open_at(p_season uuid, p_week date) returns timestamp language sql stable as $$
  select greatest(
    (p_week - s.extras_days_before) + s.extras_open_time,
    (select st.opens_at from fs.stretches st
      where st.season_id = s.id and p_week between st.first_day and st.last_day)
      + make_interval(hours => s.extras_wait_hours),
    (select max(coalesce(d.booking_opens_at, 'infinity')) from fs.divisions d
      where d.season_id = s.id and d.first_practice_on is not null and d.first_practice_on <= p_week + 6)
      + make_interval(hours => s.extras_wait_hours))
  from fs.seasons s where s.id = p_season
$$;
