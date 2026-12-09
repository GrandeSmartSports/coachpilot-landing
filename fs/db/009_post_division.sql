create function fs.post_game(p_game uuid, p_by uuid, p_batch uuid) returns int language plpgsql as $$
declare c fs.calendar; n int;
begin
  select * into strict c from fs.calendar where game_id = p_game and state = 'draft' for update;
  with gone as (                                               -- practices on the field, and the two teams' own practices
    update fs.calendar x
       set state = 'off', off_why = 'game', batch_id = p_batch, off_by = p_by, off_at = now()
     where x.kind = 'practice' and x.state = 'live' and x.during && c.during
       and (x.field_id = c.field_id
            or x.team_id in (select b.who from fs.busy b where b.calendar_id = c.id))
    returning 1)
  select count(*) into n from gone;
  delete from fs.guests g using fs.calendar x                  -- a guest team with a game leaves the shared practice
   where g.calendar_id = x.id and x.state = 'live' and x.during && c.during
     and g.team_id in (select b.who from fs.busy b where b.calendar_id = c.id);
  update fs.calendar set state = 'live', batch_id = p_batch where id = c.id;
  update fs.games set status = 'posted', version = version + 1 where id = p_game;
  return n;
exception when exclusion_violation then
  raise exception 'cannot_post %', p_game;                     -- stops the whole posting and names the game
end $$;

create function fs_api.post_division(p_token text, p_request uuid, p_division uuid)
returns jsonb language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  me uuid := fs.whoami(p_token);
  v_batch uuid := gen_random_uuid(); v_seen jsonb; v_season uuid;
  g record; n_games int := 0; n_lost int := 0;
begin
  if not fs.has_role(me, 'scheduler') then raise exception 'not_allowed'; end if;
  v_seen := fs.seen_before(p_request, me);
  if v_seen is not null then return v_seen; end if;
  perform pg_advisory_xact_lock(hashtext('fs_bulk'));          -- one bulk action at a time
  select season_id into strict v_season from fs.divisions where id = p_division;
  for g in select gm.id from fs.games gm join fs.calendar c on c.game_id = gm.id and c.state = 'draft'
            where gm.division_id = p_division and gm.status = 'draft' order by c.day, c.start_time
  loop
    n_lost := n_lost + fs.post_game(g.id, me, v_batch);
    n_games := n_games + 1;
  end loop;
  update fs.divisions set posted_at = now() where id = p_division;
  -- one message per coach for the whole posting, listing every date lost; held 2 minutes for Undo
  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, send_after, payload)
  select 'practice_taken', tc.person_id, 'email', 'practice_taken:' || v_batch || ':' || x.team_id,
         v_season, me, v_batch, now() + interval '2 minutes',
         jsonb_build_object('team', x.team_id, 'days', jsonb_agg(x.day order by x.day))
    from fs.calendar x join fs.team_coaches tc on tc.team_id = x.team_id
   where x.batch_id = v_batch and x.kind = 'practice' and x.state = 'off'
   group by tc.person_id, x.team_id;
  insert into fs.outbox (kind, person_id, channel, dedupe_key, season_id, actor_id, batch_id, send_after, payload)
  select distinct 'games_posted', tc.person_id, 'email', 'games_posted:' || v_batch || ':' || t.id,
         v_season, me, v_batch, now() + interval '2 minutes', jsonb_build_object('team', t.id)
    from fs.teams t join fs.team_coaches tc on tc.team_id = t.id
   where t.division_id = p_division and t.active;
  insert into fs.log (person_id, action, subject, batch_id, detail)
  values (me, 'division_posted', p_division::text, v_batch,
          jsonb_build_object('games', n_games, 'practices_lost', n_lost));
  return fs.remember(p_request, jsonb_build_object('batch', v_batch, 'games', n_games, 'practices_lost', n_lost));
end $$;
