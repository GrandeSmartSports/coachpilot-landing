create table fs.umpires (
  person_id uuid primary key references fs.people,
  cleared_on date,                                             -- no games before this is set
  cleared_by uuid references fs.people,
  active boolean not null default true
);
create table fs.umpire_levels (                                -- which divisions, and plate or base in each
  person_id uuid not null references fs.people,
  division_id uuid not null references fs.divisions,
  plate boolean not null default false,
  base boolean not null default true,
  primary key (person_id, division_id)
);
create table fs.days_off (
  person_id uuid not null references fs.people,
  day date not null,
  primary key (person_id, day)
);

-- Put an umpire on a spot. Two taps in the same second cannot both win, and nobody is on two games at once.
create function fs.take_spot(p_game uuid, p_spot int, p_person uuid, p_by uuid) returns uuid
language plpgsql as $$
declare v uuid;
begin
  if not exists (select 1 from fs.games g join fs.calendar c on c.game_id = g.id and c.state = 'live'
                  where g.id = p_game and g.status = 'posted') then
    raise exception 'game_not_on';
  end if;
  insert into fs.assignments (game_id, spot, person_id, made_by)
  values (p_game, p_spot, p_person, p_by) returning id into v;
  return v;
exception
  when unique_violation then raise exception 'spot_taken';
  when exclusion_violation then raise exception 'umpire_busy';
end $$;
