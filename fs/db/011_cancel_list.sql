create function fs.business_days_before(p_day date, p_n int) returns date language sql stable as $$
  select d::date from generate_series((p_day - 1)::timestamp, (p_day - 30)::timestamp, interval '-1 day') d
   where extract(isodow from d) < 6 order by d desc offset p_n - 1 limit 1
$$;

create view fs.cancel_list as
select h.id, p.request_ref, f.owner_name, f.park, f.name as field, h.day, h.start_time, h.end_time, h.status,
       round(extract(epoch from h.end_time - h.start_time) / 3600 * f.rate_cents_per_hour / 100.0, 2) as dollars,
       fs.business_days_before(h.day, s.cancel_business_days) as give_back_by,
       exists (select 1 from fs.calendar c
                where c.field_id = h.field_id and c.kind = 'closure' and c.state = 'live'
                  and c.title = 'Rain' and c.during && h.during) as rained_out,
       not exists (select 1 from fs.open_times(h.season_id, h.day, h.day) o
                    where o.field_id = h.field_id) as no_usable_time
from fs.held h
join fs.permits p on p.id = h.permit_id and p.owner = 'district' and p.status = 'approved'
join fs.fields f on f.id = h.field_id
join fs.seasons s on s.id = h.season_id
where h.status in ('held','cancelling')
  and not exists (select 1 from fs.calendar c                  -- nothing sits on it: no practice, game, draft or league event
                   where c.field_id = h.field_id and c.state <> 'off' and c.kind <> 'closure' and c.during && h.during);
