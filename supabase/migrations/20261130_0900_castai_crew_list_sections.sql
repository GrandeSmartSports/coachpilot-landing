-- Rig Card Crew: the trip list in three sections. Everyone brings it (each
-- person has their own tick), gear (one person brings it, one shared check),
-- and nice to have (gear that never counts toward packed).
-- Additive only: an old phone ignores section, and a done on an everyone line
-- from one toggles that caller's own tick. Safe to run twice.

alter table public.castai_crew_list_items
  add column if not exists section text not null default 'gear';

alter table public.castai_crew_list_items drop constraint if exists castai_crew_list_items_section_check;
alter table public.castai_crew_list_items add constraint castai_crew_list_items_section_check
  check (section in ('everyone', 'gear', 'extra'));

-- One row per person who has an everyone line. Gone with the line or the account.
create table if not exists public.castai_crew_list_ticks (
  item_id uuid not null references public.castai_crew_list_items (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);

alter table public.castai_crew_list_ticks enable row level security;
revoke all on public.castai_crew_list_ticks from anon;
revoke all on public.castai_crew_list_ticks from authenticated;

-- Lines already on trips dated today or later: the same word sort the function
-- uses for a new trip's starting list. Lines that stay gear are left alone.
update public.castai_crew_list_items i
   set section = 'everyone', assigned_to = null
  from public.castai_crew_trips t
 where t.id = i.trip_id
   and t.trip_date >= current_date
   and i.section = 'gear'
   and i.label ~* '\m(clothes|clothing|layers?|boots?|headlamps?|snacks?|food|water|licen[sc]es?|permits?|warm|rain(coat|gear|jacket|shell|pants)?s?)\M';
