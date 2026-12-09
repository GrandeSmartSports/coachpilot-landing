-- Claim messages for one worker run. Two runs can never claim the same row.
create function fs_api.claim_messages(p_limit int default 40) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v jsonb;
begin
  with pick as (
    select o.id from fs.outbox o
     where o.state = 'queued' and o.send_after <= now()
     order by o.id limit p_limit
     for update skip locked),
  mine as (
    update fs.outbox o set state = 'sending', tries = o.tries + 1
      from pick where o.id = pick.id returning o.*)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'kind', m.kind, 'channel', m.channel, 'payload', m.payload,
           -- a season that is not open is always in test mode: only testers get their own mail
           'to', case when s.id is null or s.status = 'open' or p.is_tester
                      then coalesce(p.email, p.adult_email) else a.email end,
           'cc', case when (s.id is null or s.status = 'open') and p.under_18
                           and m.channel = 'email' and p.email is not null
                      then p.adult_email end,                  -- the parent copy, added here and nowhere else
           'would_go_to', case when not (s.id is null or s.status = 'open' or p.is_tester) then p.name end)
         order by m.id), '[]'::jsonb)
    into v
    from mine m
    join fs.people p on p.id = m.person_id
    left join fs.seasons s on s.id = m.season_id
    left join fs.people a on a.id = m.actor_id;
  return v;
end $$;
