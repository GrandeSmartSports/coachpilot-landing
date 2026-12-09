-- A practice, game or league event can only sit on time the league holds under an approved request.
create function fs.calendar_needs_held_time() returns trigger language plpgsql as $$
begin
  if new.state <> 'off' and new.kind <> 'closure' and new.field_id is not null then
    perform 1 from fs.held h
      join fs.permits p on p.id = h.permit_id and p.status = 'approved'
     where h.field_id = new.field_id and h.status = 'held'
       and h.during @> tsrange(new.day + new.start_time, new.day + new.end_time)
     for share of h;                         -- holds the window: it cannot be given back in the same instant
    if not found then raise exception 'no_field_time'; end if;
  end if;
  return new;
end $$;
create trigger calendar_held before insert or update of field_id, day, start_time, end_time, state
  on fs.calendar for each row execute function fs.calendar_needs_held_time();

-- Held time cannot be given back, locked for cancelling or shrunk while something still sits on it.
create function fs.held_guard() returns trigger language plpgsql as $$
begin
  if exists (
       select 1 from fs.calendar c
       where c.field_id = old.field_id and c.state <> 'off' and c.kind <> 'closure' and c.during && old.during
         and (tg_op = 'DELETE'
              or not (new.status = 'held' and new.field_id = old.field_id
                      and tsrange(new.day + new.start_time, new.day + new.end_time) @> c.during))) then
    raise exception 'still_in_use';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger held_guard before update or delete on fs.held
  for each row execute function fs.held_guard();

-- Rebuild the "who is where" rows for one calendar row.
create function fs.busy_sync(p_cal uuid) returns void language plpgsql as $$
declare c fs.calendar;
begin
  delete from fs.busy where calendar_id = p_cal;
  select * into c from fs.calendar where id = p_cal;
  if not found or c.state = 'off' or c.kind not in ('practice','game') then return; end if;
  insert into fs.busy (calendar_id, who, is_game, draft, during)
  select c.id, w.who, c.kind = 'game', c.state = 'draft', c.during
  from (
    select c.team_id as who where c.kind = 'practice'
    union select g.team_id from fs.guests g where g.calendar_id = c.id
    union select t.who from fs.games gm cross join lateral (values (gm.home_team_id), (gm.away_team_id)) t(who)
           where gm.id = c.game_id
    union select a.person_id from fs.assignments a
           where a.game_id = c.game_id and a.state = 'on' and c.state = 'live'
  ) w where w.who is not null;
end $$;

create function fs.calendar_changed() returns trigger language plpgsql as $$
begin
  perform fs.busy_sync(new.id);
  return null;
end $$;
create trigger calendar_busy after insert or update on fs.calendar
  for each row execute function fs.calendar_changed();

create function fs.guest_changed() returns trigger language plpgsql as $$
begin
  perform fs.busy_sync(coalesce(new.calendar_id, old.calendar_id));
  return null;
end $$;
create trigger guest_busy after insert or delete on fs.guests
  for each row execute function fs.guest_changed();

create function fs.assignment_changed() returns trigger language plpgsql as $$
begin
  perform fs.busy_sync(c.id) from fs.calendar c where c.game_id = new.game_id and c.state <> 'off';
  return null;
end $$;
create trigger assignment_busy after insert or update on fs.assignments
  for each row execute function fs.assignment_changed();
