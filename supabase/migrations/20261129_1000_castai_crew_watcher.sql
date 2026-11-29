-- Rig Card crew: a third role, "watcher". Watchers see the crew's trips,
-- catches and notes, are not asked if they are going, and get a text when
-- a catch is recorded. Only castai_crew_members is touched.
alter table public.castai_crew_members drop constraint if exists castai_crew_members_role_check;
alter table public.castai_crew_members add constraint castai_crew_members_role_check
  check (role in ('owner', 'member', 'watcher'));
