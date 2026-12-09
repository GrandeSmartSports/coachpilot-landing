-- Safety or can't play reports nobody has taken in 2 hours: every Scheduler, once per report.
create function fs.safety_waiting() returns int language plpgsql as $$
declare n int;
begin
  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, payload)
  select 'safety_waiting', r.person_id, ch.channel, 'safety_waiting:' || i.id, null,   -- no season: never test mode
         jsonb_build_object('issue', i.id, 'ref', i.ref, 'subject', i.subject)
    from fs.issues i
    cross join fs.roles r
    cross join (values ('email'), ('push')) ch(channel)
   where i.kind in ('safety','cannot_play') and i.status = 'open' and i.assigned_to is null
     and i.made_at < now() - interval '2 hours' and r.role = 'scheduler'
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Insurance: 60, 30, 14 and 7 days ahead, on the day, then every Monday until a new certificate is on file.
-- Cover runs across back-to-back certificates, so next year's, entered early, stops the reminders.
create function fs.insurance_due(p_today date) returns int language plpgsql as $$
declare n int;
begin
  with cover as (
    select o.id, o.name, fs.covered_to(o.id, p_today) as covered_to
      from fs.owners o
     where o.needs_insurance
       and exists (select 1 from fs.permits p where p.owner_id = o.id and p.status in ('asked','approved')))
  insert into fs.outbox (kind, person_id, channel, dedupe_key, payload)
  select 'insurance_due', r.person_id, 'email',
         'insurance:' || cover.id || ':' || coalesce(cover.covered_to::text, 'none') || ':' || p_today,
         jsonb_build_object('owner', cover.name, 'covered_to', cover.covered_to)
    from cover cross join fs.roles r
   where r.role = 'scheduler'
     and (cover.covered_to - p_today in (60, 30, 14, 7, 0)
          or (cover.covered_to is null and extract(isodow from p_today) = 1))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Field status (12/9): each Monday, and each day of the 7 before a division's booking opens, what is offered or booked
-- from today on under "Not agreed yet" or "Not covered", one line per owner. A warning only: it changes nothing.
create function fs.status_warnings(p_today date) returns int language plpgsql as $$
declare n int;
begin
  if extract(isodow from p_today) <> 1
     and not exists (select 1 from fs.divisions d where d.booking_opens_at::date between p_today and p_today + 7) then
    return 0;
  end if;
  with warn as (
    select u.field_id, u.not_agreed, u.not_covered, tsrange(u.day + u.start_time, u.day + u.end_time) as w
      from fs.usable_held u
     where u.day >= p_today and (u.not_agreed or u.not_covered)),
  per_owner as (
    select o.name as owner, count(distinct w.field_id) as fields,
           bool_or(w.not_agreed) as not_agreed, bool_or(w.not_covered) as not_covered,
           count(c.id) filter (where c.kind = 'practice') as practices,
           count(c.id) filter (where c.kind = 'game') as games
      from warn w
      join fs.fields f on f.id = w.field_id
      join fs.sites si on si.id = f.site_id
      join fs.owners o on o.id = si.owner_id
      left join fs.calendar c on c.field_id = w.field_id and c.state = 'live' and c.kind in ('practice','game')
                             and c.during && w.w
     group by o.name)
  insert into fs.outbox (kind, person_id, channel, dedupe_key, payload)
  select 'field_status', r.person_id, 'email', 'field_status:' || p_today,
         jsonb_build_object('owners', jsonb_agg(to_jsonb(po) order by po.owner))
    from per_owner po cross join fs.roles r
   where r.role = 'scheduler'
   group by r.person_id
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
