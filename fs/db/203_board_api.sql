-- The board side of Fields (preseason P1): the status board, the field list, one field's board view, the owners
-- board, the needs list, the edit forms and the edits. NEW; nothing in the design's files changes. The Field and
-- Site pages also read the design's own fs_api.site_page, unchanged (it opens active sites only; inactive ones are
-- read here through fs_api.field_board and fs_api.edit_form).
--
-- Rights, final from day one, so P2 is a grant and not new code:
--   Scheduler       reads everything, edits everything.
--   fields crew     reads everything, edits fields, sites, gear and needs; owners, requests and insurance read only.
--   viewer, umpire lead   read only.
--   coaches, umpires, strangers   refused on every call here: owners, requests and insurance never reach the coach side.
-- Every edit: fs.whoami, the role check, the request number (fs.seen_before, fs.remember), one fs.log line with
-- before and after, and the fresh record with what this person may change (pages draw only those buttons).
-- Warnings only: nothing here removes held time, takes a booking off or deletes a row.

-- ---------- who may read and change the board ----------

create function fs.board_reader(p_person uuid) returns boolean language sql stable as $$
  select exists (select 1 from fs.roles r where r.person_id = p_person
                  and r.role in ('scheduler','fields_crew','viewer','umpire_lead'))
$$;

create function fs.board_me(p_token text) returns uuid language plpgsql as $$
declare v_me uuid := fs.whoami(p_token);
begin
  if not fs.board_reader(v_me) then raise exception 'not_allowed'; end if;
  return v_me;
end $$;

-- 'all' (Scheduler), 'fields' (fields crew), 'none' (everyone else).
create function fs.board_edits(p_person uuid) returns text language sql stable as $$
  select case when fs.has_role(p_person, 'scheduler') then 'all'
              when fs.has_role(p_person, 'fields_crew') then 'fields'
              else 'none' end
$$;

-- What each level may change on each kind of record. The one list both the forms and the edits read.
create function fs.edit_keys(p_kind text, p_level text) returns text[] language sql immutable as $$
  select case
    when p_level not in ('all','fields') then '{}'::text[]
    when p_kind = 'field' then
      array['use','surface','base_feet','rubber_feet','rubber_nail_down','bases','has_lights','lights_confirmed',
            'size_confirmed','all_weather','notes','sort']
      || case when p_level = 'all' then array['name','active','owner_name','rate_cents_per_hour','site_id'] else '{}'::text[] end
    when p_kind = 'site' then
      array['address','address_confirmed','lat','lng','pin_confirmed','owner_contact','access_note','parking_note',
            'restrooms','storage_note','sort']
      || case when p_level = 'all' then array['name','short_name','owner_id','active'] else '{}'::text[] end
    when p_kind = 'gear' then array['state','qty','kept_in','checked_on']
    when p_kind = 'need' then array['title','kind','owner_id','site_id','permit_id','fields','due_on','assigned_to','note']
    when p_level <> 'all' then '{}'::text[]
    when p_kind = 'owner' then
      array['name','kind','confirmed','how_to_book','contact_name','contact_email','contact_phone',
            'needs_insurance','insurance_rule_confirmed','notes']
    when p_kind = 'permit' then array['status','title','covers','next_step','note','request_ref','fields']
    when p_kind = 'insured_name' then
      array['status','legal_name','owner_id','site_id','note','requested_on','approved_on','delivered_on']
    when p_kind = 'certificate' then array['covers_from','covers_to','delivered_on','file_path']
    else '{}'::text[] end
$$;

-- Refuses a change this person may not make ('not_allowed') or a key that is not a fact here ('bad_change').
create function fs.check_changes(p_person uuid, p_kind text, p_changes jsonb) returns void language plpgsql as $$
declare v_keys text[] := fs.edit_keys(p_kind, fs.board_edits(p_person)); v_key text;
begin
  if cardinality(v_keys) = 0 then raise exception 'not_allowed'; end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb then
    raise exception 'nothing_to_change';
  end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key = any (v_keys) then continue; end if;
    if v_key = any (fs.edit_keys(p_kind, 'all')) then raise exception 'not_allowed'; end if;
    raise exception 'bad_change';
  end loop;
end $$;

-- Before and after, for the keys that changed only.
create function fs.diff(p_old jsonb, p_new jsonb, p_keys text[]) returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'before', coalesce(jsonb_object_agg(k, coalesce(p_old -> k, 'null'::jsonb))
                         filter (where (p_old -> k) is distinct from (p_new -> k)), '{}'::jsonb),
    'after',  coalesce(jsonb_object_agg(k, coalesce(p_new -> k, 'null'::jsonb))
                         filter (where (p_old -> k) is distinct from (p_new -> k)), '{}'::jsonb))
  from unnest(p_keys) as k
$$;

-- One log line per edit that changed something.
create function fs.log_edit(p_person uuid, p_action text, p_kind text, p_id uuid, p_diff jsonb) returns void
language sql as $$
  insert into fs.log (person_id, action, subject, detail)
  select p_person, p_action, p_id::text, jsonb_build_object('kind', p_kind, 'id', p_id) || p_diff
   where p_diff -> 'after' <> '{}'::jsonb
$$;

-- ---------- words the screens show ----------

create function fs.day_words(p_day date) returns text language sql stable as $$
  select to_char(p_day, 'Dy Mon FMDD')                         -- 'Fri Jan 1'
$$;

create function fs.date_words(p_day date) returns text language sql stable as $$
  select to_char(p_day, 'Mon FMDD YYYY')                       -- 'Jan 1 2027'
$$;

create function fs.span_words(p_from date, p_to date) returns text language sql stable as $$
  select to_char(p_from, 'Mon FMDD') || ' to '
         || case when date_trunc('month', p_from) = date_trunc('month', p_to) then to_char(p_to, 'FMDD')
                 else to_char(p_to, 'Mon FMDD') end           -- 'Jan 1 to 31', 'Jan 25 to Feb 5'
$$;

create function fs.in_days(p_days int) returns text language sql immutable as $$
  select case when p_days = 0 then 'today' when p_days = 1 then 'in 1 day' else 'in ' || p_days || ' days' end
$$;

create function fs.plural(p_n bigint, p_one text, p_many text) returns text language sql immutable as $$
  select p_n || ' ' || case when p_n = 1 then p_one else p_many end
$$;

create function fs.money_words(p_cents int) returns text language sql immutable as $$
  select '$' || case when p_cents % 100 = 0 then (p_cents / 100)::text else to_char(p_cents / 100.0, 'FM999990.00') end
$$;

create function fs.sentence(p_text text) returns text language sql immutable as $$
  select case when trim(p_text) ~ '[.!?]$' then trim(p_text) else trim(p_text) || '.' end
$$;

create function fs.permit_word(p_status text) returns text language sql immutable as $$
  select case p_status when 'to_confirm' then 'To confirm' when 'asked' then 'Asked' when 'approved' then 'Agreed'
                       when 'denied' then 'Denied' when 'cancelled' then 'Cancelled' when 'what_if' then 'What-if' end
$$;

create function fs.permit_order(p_status text) returns int language sql immutable as $$
  select array_position(array['approved','asked','to_confirm','denied','cancelled','what_if'], p_status)
$$;

create function fs.name_word(p_status text) returns text language sql immutable as $$
  select case p_status when 'to_decide' then 'To decide' when 'add' then 'Add' when 'requested' then 'Requested'
                       when 'approved' then 'Approved' when 'delivered' then 'Delivered' when 'rejected' then 'Rejected'
                       when 'not_needed' then 'Not needed' end
$$;

create function fs.need_kind_word(p_kind text) returns text language sql immutable as $$
  select case p_kind when 'insurance' then 'Insurance' when 'paperwork' then 'Paperwork' when 'access' then 'Access'
                     when 'gear' then 'Gear' when 'field_facts' then 'Field facts' when 'decision' then 'Decisions'
                     when 'project' then 'Projects' when 'upkeep' then 'Upkeep' end
$$;

create function fs.need_kind_order(p_kind text) returns int language sql immutable as $$
  select array_position(array['insurance','paperwork','access','gear','field_facts','decision','project','upkeep'], p_kind)
$$;

create function fs.need_word(p_status text) returns text language sql immutable as $$
  select case p_status when 'open' then 'Open' when 'doing' then 'Doing' when 'done' then 'Done' when 'dropped' then 'Dropped' end
$$;

create function fs.gear_order(p_item text) returns int language sql immutable as $$
  select array_position(array['bases','pitching_rubber','home_plate','drag','chalker','chalk','dig_out_tool','job_box'], p_item)
$$;

-- 'Chalk: shared, job box 2, West field'
create function fs.gear_words(p_item text, p_state text, p_qty int, p_kept_in text) returns text language sql immutable as $$
  select case p_item when 'drag' then 'Drag' when 'chalker' then 'Chalker' when 'chalk' then 'Chalk'
                     when 'dig_out_tool' then 'Dig out tool' when 'bases' then 'Bases' when 'pitching_rubber' then 'Pitching rubber'
                     when 'home_plate' then 'Home plate' when 'job_box' then 'Job box' end
         || ': '
         || coalesce(nullif(concat_ws(', ',
              case p_state when 'yes' then case when p_qty is null and p_kept_in is null then 'yes' end
                           when 'no' then 'no' when 'shared' then 'shared' else 'not known' end,
              case when p_qty is not null then
                case when p_item = 'chalk' then fs.plural(p_qty, 'bag', 'bags') else p_qty::text end end,
              p_kept_in), ''), 'not known')
$$;

-- One line for a status board, a chip or a warning.
create function fs.status_line(p_key text, p_level text, p_text text, p_opens text, p_ref uuid default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('key', p_key, 'level', p_level, 'text', p_text, 'opens', p_opens, 'ref', p_ref)
$$;

-- ---------- the rules behind the warnings (read the design's tables; change nothing) ----------

-- The requests on a field this season: named on the request, or holding time on it.
create function fs.field_permits(p_field uuid, p_season uuid) returns setof fs.permits language sql stable as $$
  select p.* from fs.permits p
   where p.season_id = p_season
     and (exists (select 1 from fs.permit_fields pf where pf.permit_id = p.id and pf.field_id = p_field)
          or exists (select 1 from fs.held h where h.permit_id = p.id and h.field_id = p_field))
$$;

-- "Not agreed yet": nothing Agreed on the field, or a request on it still To confirm or Asked (the design's site
-- page rule: "Not agreed yet" if any is not Agreed).
create function fs.not_agreed(p_field uuid, p_season uuid) returns boolean language sql stable as $$
  select not exists (select 1 from fs.field_permits(p_field, p_season) p where p.status = 'approved')
      or exists (select 1 from fs.field_permits(p_field, p_season) p where p.status in ('to_confirm','asked'))
$$;

-- The fields a request covers, by site name: 'Allan Yorke Park'.
create function fs.permit_sites(p_permit uuid, p_short boolean default false) returns text language sql stable as $$
  select string_agg(distinct case when p_short then si.short_name else si.name end, ', '
                    order by case when p_short then si.short_name else si.name end)
    from fs.sites si join fs.fields f on f.site_id = si.id
   where f.id in (select pf.field_id from fs.permit_fields pf where pf.permit_id = p_permit
                  union select h.field_id from fs.held h where h.permit_id = p_permit)
$$;

-- Is any day from p_from to p_to covered by a delivered certificate?
create function fs.any_cover(p_owner uuid, p_from date, p_to date) returns boolean language sql stable as $$
  select exists (select 1 from fs.insurance_certs c
                  where c.owner_id = p_owner and c.delivered_on is not null
                    and c.covers_from <= p_to and c.covers_to >= p_from)
$$;

-- The first day, up to p_until, that the league may use an owner's fields and no delivered certificate covers
-- (the design's fs.covered_to, across back-to-back certificates). Empty = covered all the way.
-- While a certificate covers today, the gap is the day after it ends ('Not covered from Sat Jan 2'). When nothing
-- covers today, days before the league's first use (the season's first day, or earlier held time) do not count,
-- so a 2027 certificate delivered in December clears the warning even though Dec 13 itself is not covered.
create function fs.cover_gap(p_owner uuid, p_today date, p_until date) returns date language plpgsql stable as $$
declare v_day date; v_to date; v_first date;
begin
  if fs.covered(p_owner, p_today) then
    v_day := p_today;
  else
    select least((select s.first_day from fs.seasons s where s.id = fs.current_season()),
                 (select min(h.day) from fs.held h join fs.fields f on f.id = h.field_id join fs.sites si on si.id = f.site_id
                   where si.owner_id = p_owner and h.status = 'held' and h.day >= p_today))
      into v_first;
    v_day := greatest(p_today, coalesce(v_first, p_today));
  end if;
  loop
    if v_day > p_until then return null; end if;
    v_to := fs.covered_to(p_owner, v_day);
    if v_to is null then return v_day; end if;
    v_day := v_to + 1;
  end loop;
end $$;

-- The insurance chip for an owner: 'Covered to Fri Jan 1' (amber inside 30 days), 'Covered from Fri Jan 1 to
-- Sat Jan 1', 'Not covered' (red), 'Insurance not confirmed' (amber, a stand-in rule), 'Not needed'.
create function fs.insurance_chip(p_owner uuid, p_today date, p_until date) returns jsonb language plpgsql stable as $$
declare v_o fs.owners; v_to date; v_gap date; v_from date;
begin
  select * into strict v_o from fs.owners where id = p_owner;
  if not v_o.needs_insurance then
    return jsonb_build_object('state', 'not_needed', 'level', 'info', 'text', 'Not needed');
  end if;
  v_to := fs.covered_to(v_o.id, p_today);
  v_gap := fs.cover_gap(v_o.id, p_today, p_until);
  if v_to is not null then
    return jsonb_build_object('state', 'covered', 'covered_to', v_to, 'gap_from', v_gap,
                              'level', case when v_gap is not null and v_to - p_today <= 30 then 'amber' else 'info' end,
                              'text', 'Covered to ' || fs.day_words(v_to));
  end if;
  select min(c.covers_from) into v_from from fs.insurance_certs c
   where c.owner_id = v_o.id and c.delivered_on is not null and c.covers_from > p_today and c.covers_from <= p_until;
  if v_gap is null and v_from is not null then                 -- covered for every day the league uses it, starting later
    return jsonb_build_object('state', 'covered_later', 'covered_from', v_from, 'covered_to', fs.covered_to(v_o.id, v_from),
                              'level', 'info',
                              'text', 'Covered from ' || fs.day_words(v_from) || ' to ' || fs.day_words(fs.covered_to(v_o.id, v_from)));
  end if;
  return case when v_o.insurance_rule_confirmed
              then jsonb_build_object('state', 'not_covered', 'level', 'red', 'text', 'Not covered', 'gap_from', v_gap)
              else jsonb_build_object('state', 'not_confirmed', 'level', 'amber', 'text', 'Insurance not confirmed', 'gap_from', v_gap) end;
end $$;

-- The red Status line for an owner whose certificate rule is confirmed (the district), or empty when all is well:
-- cover running out within 30 days, no cover at all, or a gap starting within 30 days.
create function fs.insurance_alarm(p_owner uuid, p_today date, p_until date) returns text language plpgsql stable as $$
declare v_o fs.owners; v_to date; v_gap date;
begin
  select * into strict v_o from fs.owners where id = p_owner;
  if not (v_o.needs_insurance and v_o.insurance_rule_confirmed) then return null; end if;
  v_gap := fs.cover_gap(p_owner, p_today, p_until);
  if v_gap is null then return null; end if;
  v_to := fs.covered_to(p_owner, p_today);
  if v_to is not null then
    return case when v_to - p_today <= 30 then v_o.name || ': certificate runs out ' || fs.day_words(v_to) || '.' end;
  end if;
  if not fs.any_cover(p_owner, p_today, p_until) then return v_o.name || ': not covered.'; end if;
  return case when v_gap - p_today <= 30 then v_o.name || ': not covered from ' || fs.day_words(v_gap) || '.' end;
end $$;

-- A request window in words: 'Requests Jan 1 to 31 (opens in 19 days).'
create function fs.window_words(p_from date, p_to date, p_today date) returns jsonb language sql stable as $$
  select case
    when p_today < p_from then jsonb_build_object('state', 'opens', 'level', case when p_from - p_today <= 30 then 'amber' else 'info' end,
           'text', 'Requests ' || fs.span_words(p_from, p_to) || ' (opens ' || fs.in_days(p_from - p_today) || ').')
    when p_today <= p_to then jsonb_build_object('state', 'open', 'level', case when p_to - p_today <= 3 then 'red' else 'amber' end,
           'text', 'Requests ' || fs.span_words(p_from, p_to) || ' (closes ' || fs.in_days(p_to - p_today) || ').')
    else jsonb_build_object('state', 'closed', 'level', 'info',
           'text', 'Requests ' || fs.span_words(p_from, p_to) || ' (closed).') end
$$;

-- The board-side warnings on one field. Never on the coach side; never removes time.
create function fs.field_warnings(p_field uuid, p_today date) returns jsonb language plpgsql stable as $$
declare v_f fs.fields; v_o fs.owners; v_season fs.seasons; v_until date; v_gap date; v_words text; v jsonb := '[]';
begin
  select * into strict v_f from fs.fields where id = p_field;
  select o.* into strict v_o from fs.owners o join fs.sites si on si.owner_id = o.id where si.id = v_f.site_id;
  select * into v_season from fs.seasons where id = fs.current_season();
  v_until := coalesce(v_season.last_day, p_today + 365);
  if fs.not_agreed(v_f.id, v_season.id) then
    select string_agg(x.word, ', ' order by x.pos) into v_words
      from (select distinct fs.permit_word(p.status) as word, fs.permit_order(p.status) as pos
              from fs.field_permits(v_f.id, v_season.id) p where p.status <> 'approved') x;
    v := v || fs.status_line('not_agreed', 'amber', 'Not agreed yet: ' || v_o.name || ', ' || coalesce(v_words, 'no request'),
                             'owners', v_o.id);
  end if;
  if v_o.needs_insurance then
    v_gap := fs.cover_gap(v_o.id, p_today, v_until);
    if v_gap is not null then
      v := v || (fs.status_line('not_covered', case when v_o.insurance_rule_confirmed then 'red' else 'amber' end,
                                case when v_o.insurance_rule_confirmed then 'Not covered' else 'Insurance not confirmed' end
                                || case when fs.any_cover(v_o.id, p_today, v_until) then ' from ' || fs.day_words(v_gap) else '' end,
                                'owners', v_o.id)
                 || jsonb_build_object('from', v_gap));
    end if;
  end if;
  return v;
end $$;

-- Facts still unknown on a field (its site's address included).
create function fs.field_missing(p_field uuid) returns text[] language sql stable as $$
  select array_remove(array[
           case when si.address is null or not si.address_confirmed then 'address' end,
           case when f.base_feet is null or f.rubber_feet is null then 'sizes' end,
           case when not f.lights_confirmed and not f.has_lights then 'lights' end,
           case when f.bases = 'unknown' then 'bases' end], null)
    from fs.fields f join fs.sites si on si.id = f.site_id
   where f.id = p_field
$$;

-- One facts line: '60 ft bases · rubber 46 (not confirmed) · lights unknown · grass and dirt'.
create function fs.facts_line(p_field uuid) returns text language sql stable as $$
  select concat_ws(' · ',
           case when f.use = 'practice' then 'practice only' end,
           case when f.base_feet is null and f.rubber_feet is null then 'size not confirmed'
                else concat_ws(' · ',
                       case when f.base_feet is null then 'base size unknown'
                            when cardinality(f.base_feet) = 0 then 'no base pegs'
                            else array_to_string(f.base_feet, ', ') || ' ft bases' end,
                       case when f.rubber_feet is null then 'rubber unknown'
                            when cardinality(f.rubber_feet) = 0 and f.rubber_nail_down then 'nail down rubber'
                            when cardinality(f.rubber_feet) = 0 then 'no rubber'
                            else 'rubber ' || array_to_string(f.rubber_feet, ', ')
                                 || case when f.rubber_nail_down then ' or nail down' else '' end end)
                     || case when f.size_confirmed then '' else ' (not confirmed)' end end,
           case when f.has_lights then 'lights' || case when f.lights_confirmed then '' else ' (not confirmed)' end
                when f.lights_confirmed then 'no lights'
                else 'lights unknown' end,
           case f.surface when 'grass_dirt' then 'grass and dirt' when 'turf' then 'turf' else 'grass' end)
    from fs.fields f where f.id = p_field
$$;

-- One field as the board lists it.
create function fs.field_card(p_field uuid, p_today date) returns jsonb language sql stable as $$
  select jsonb_build_object(
           'id', f.id, 'key', f.key, 'name', f.name, 'park', f.park, 'site', f.site_id, 'active', f.active,
           'use', f.use, 'surface', f.surface, 'base_feet', f.base_feet, 'rubber_feet', f.rubber_feet,
           'nail_down', f.rubber_nail_down, 'bases', f.bases, 'lights', f.has_lights,
           'lights_confirmed', f.lights_confirmed, 'size_confirmed', f.size_confirmed,
           'facts', fs.facts_line(f.id), 'warnings', fs.field_warnings(f.id, p_today),
           'missing', to_jsonb(fs.field_missing(f.id)),
           'needs', (select count(*) from fs.needs n join fs.need_fields nf on nf.need_id = n.id
                      where nf.field_id = f.id and n.status in ('open','doing')),
           'problems', (select count(*) from fs.issues i where i.field_id = f.id and i.status in ('open','in_progress')))
    from fs.fields f where f.id = p_field
$$;

-- ---------- cards the board reads ----------

create function fs.permit_card(p_permit uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
           'id', p.id, 'key', p.key, 'title', p.title, 'owner', p.owner, 'status', p.status,
           'word', fs.permit_word(p.status), 'covers', p.covers, 'request_ref', p.request_ref,
           'next_step', p.next_step, 'note', p.note, 'status_on', p.status_on,
           'sites', fs.permit_sites(p.id),
           'fields', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'park', f.park, 'active', f.active)
                                                order by f.park, f.sort, f.name), '[]'::jsonb)
                        from fs.fields f
                       where f.id in (select pf.field_id from fs.permit_fields pf where pf.permit_id = p.id
                                      union select h.field_id from fs.held h where h.permit_id = p.id)))
    from fs.permits p where p.id = p_permit
$$;

create function fs.name_card(p_name uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
           'id', n.id, 'year', pol.year, 'legal_name', n.legal_name, 'status', n.status, 'word', fs.name_word(n.status),
           'owner', case when o.id is not null then jsonb_build_object('id', o.id, 'name', o.name) end,
           'site', case when si.id is not null then jsonb_build_object('id', si.id, 'name', si.name) end,
           'requested_on', n.requested_on, 'approved_on', n.approved_on, 'delivered_on', n.delivered_on, 'note', n.note,
           'choices', to_jsonb(array_remove(array['add','not_needed','requested','approved','delivered','to_decide','rejected'], n.status)))
    from fs.insured_names n
    join fs.insurance_policies pol on pol.id = n.policy_id
    left join fs.owners o on o.id = n.owner_id
    left join fs.sites si on si.id = n.site_id
   where n.id = p_name
$$;

create function fs.policy_card(p_policy uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
           'id', pol.id, 'year', pol.year, 'policy_ref', pol.policy_ref, 'status', pol.status,
           'covers_from', pol.covers_from, 'covers_to', pol.covers_to, 'fee_cents', pol.fee_cents_per_name,
           'text', 'League policy ' || pol.year || ': '
                   || case pol.status when 'approved' then 'approved' when 'applied' then 'applied, not approved yet'
                                      when 'to_buy' then 'not bought yet' else 'lapsed' end
                   || ', ' || fs.date_words(pol.covers_from) || ' to ' || fs.date_words(pol.covers_to)
                   || coalesce(' (' || pol.policy_ref || ')', '') || '.',
           'names', (select count(*) from fs.insured_names n where n.policy_id = pol.id),
           'added', (select count(*) from fs.insured_names n where n.policy_id = pol.id and n.status in ('requested','approved','delivered')),
           'to_do', (select count(*) from fs.insured_names n where n.policy_id = pol.id and n.status in ('to_decide','add')))
    from fs.insurance_policies pol where pol.id = p_policy
$$;

-- The next policy year: the latest policy that has not run out.
create function fs.next_policy(p_today date) returns uuid language sql stable as $$
  select id from fs.insurance_policies where covers_to > p_today order by covers_from desc limit 1
$$;

create function fs.owner_card(p_owner uuid, p_today date, p_until date, p_season uuid) returns jsonb
language plpgsql stable as $$
declare v_o fs.owners; v_chip jsonb; v_window jsonb; v_win_from date; v_next uuid;
        v_reasons text[] := '{}'; v jsonb;
begin
  select * into strict v_o from fs.owners where id = p_owner;
  v_chip := fs.insurance_chip(v_o.id, p_today, p_until);
  select r.from_day, fs.window_words(r.from_day, r.to_day, p_today) into v_win_from, v_window
    from fs.owner_rules r
   where r.owner_id = v_o.id and r.rule = 'request_window' and r.to_day >= p_today
   order by r.from_day limit 1;
  v_next := fs.next_policy(p_today);

  -- "Needs you": something the Scheduler has to act on for this owner
  if fs.insurance_alarm(v_o.id, p_today, p_until) is not null then
    v_reasons := array_append(v_reasons, 'insurance');
  end if;
  if exists (select 1 from fs.permits p where p.owner_id = v_o.id and p.season_id = p_season
                and p.status in ('to_confirm','asked') and p.next_step is not null) then
    v_reasons := array_append(v_reasons, 'request');
  end if;
  if v_window is not null and (v_window ->> 'state' = 'open' or v_win_from - p_today <= 30)
     and exists (select 1 from fs.permits p where p.owner_id = v_o.id and p.season_id = p_season
                    and p.status in ('to_confirm','asked')) then
    v_reasons := array_append(v_reasons, 'window');
  end if;
  if exists (select 1 from fs.insured_names n where n.policy_id = v_next and n.owner_id = v_o.id
                and n.status in ('to_decide','add')) then
    v_reasons := array_append(v_reasons, 'insured_names');
  end if;
  if exists (select 1 from fs.needs n where n.owner_id = v_o.id and n.status in ('open','doing') and n.due_on < p_today) then
    v_reasons := array_append(v_reasons, 'overdue');
  end if;

  select jsonb_build_object(
    'id', v_o.id, 'name', v_o.name, 'kind', v_o.kind, 'confirmed', v_o.confirmed, 'how_to_book', v_o.how_to_book,
    'contact', jsonb_build_object('name', v_o.contact_name, 'email', v_o.contact_email, 'phone', v_o.contact_phone),
    'notes', v_o.notes,
    'insurance', v_chip || jsonb_build_object(
       'needed', v_o.needs_insurance, 'rule_confirmed', v_o.insurance_rule_confirmed,
       'certs', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', c.id, 'covers_from', c.covers_from, 'covers_to', c.covers_to, 'delivered_on', c.delivered_on,
                    'counts', c.delivered_on is not null,
                    'text', fs.date_words(c.covers_from) || ' to ' || fs.date_words(c.covers_to)
                            || case when c.delivered_on is null then ', not delivered' else '' end)
                  order by c.covers_from desc), '[]'::jsonb)
                   from fs.insurance_certs c where c.owner_id = v_o.id)),
    'insured', (select coalesce(jsonb_agg(jsonb_build_object(
                   'year', pol.year, 'policy', pol.id,
                   'names', (select jsonb_agg(fs.name_card(n.id) order by n.legal_name) from fs.insured_names n
                              where n.policy_id = pol.id and n.owner_id = v_o.id))
                 order by pol.year desc), '[]'::jsonb)
                  from fs.insurance_policies pol
                 where exists (select 1 from fs.insured_names n where n.policy_id = pol.id and n.owner_id = v_o.id)),
    'permits', (select coalesce(jsonb_agg(fs.permit_card(p.id) order by fs.permit_order(p.status), p.title, p.request_ref), '[]'::jsonb)
                  from fs.permits p where p.owner_id = v_o.id and p.season_id = p_season),
    'rules', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'rule', r.rule, 'said', r.said, 'site', r.site_id)
                                        order by r.rule, r.from_day nulls last, r.said), '[]'::jsonb)
                from fs.owner_rules r where r.owner_id = v_o.id),
    'window', v_window,
    'sites', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', si.id, 'name', si.name, 'short_name', si.short_name, 'active', si.active,
                 'fields', (select count(*) from fs.fields f where f.site_id = si.id and f.active),
                 'not_agreed', (select count(*) from fs.fields f where f.site_id = si.id and f.active
                                   and fs.not_agreed(f.id, p_season)))
               order by si.sort, si.name), '[]'::jsonb)
                from fs.sites si where si.owner_id = v_o.id),
    'needs_open', (select count(*) from fs.needs n where n.owner_id = v_o.id and n.status in ('open','doing')),
    'needs_you', cardinality(v_reasons) > 0,
    'reasons', to_jsonb(v_reasons))
    into v;
  return v;
end $$;

create function fs.need_card(p_need uuid, p_today date, p_person uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
           'id', n.id, 'ref', n.ref, 'key', n.key, 'title', n.title, 'kind', n.kind, 'kind_word', fs.need_kind_word(n.kind),
           'status', n.status, 'word', fs.need_word(n.status), 'due_on', n.due_on,
           'overdue', n.status in ('open','doing') and n.due_on < p_today,
           'due_text', case when n.due_on is null then null
                            when n.status in ('open','doing') and n.due_on < p_today then 'Overdue: ' || fs.day_words(n.due_on)
                            else 'Due ' || fs.day_words(n.due_on) end,
           'owner', case when o.id is not null then jsonb_build_object('id', o.id, 'name', o.name) end,
           'site', case when si.id is not null then jsonb_build_object('id', si.id, 'name', si.name) end,
           'permit', case when pm.id is not null then jsonb_build_object('id', pm.id, 'title', pm.title,
                                                                         'word', fs.permit_word(pm.status)) end,
           'fields', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'park', f.park)
                                                order by f.park, f.sort, f.name), '[]'::jsonb)
                        from fs.need_fields nf join fs.fields f on f.id = nf.field_id where nf.need_id = n.id),
           -- A field on the need's own site is named by its field name only, and left out when the site has one field
           -- or the field is just "Field" (the site's name already says where).
           'where', nullif(concat_ws(' · ', o.name, si.name,
                      (select string_agg(case when f.site_id = si.id then f.name else f.park || ' ' || f.name end, ', '
                                         order by f.park, f.sort, f.name)
                         from fs.need_fields nf join fs.fields f on f.id = nf.field_id
                        where nf.need_id = n.id
                          and not (f.site_id = si.id
                                   and (f.name = 'Field' or (select count(*) from fs.fields f2 where f2.site_id = si.id) = 1)))), ''),
           'assigned', case when a.id is not null then jsonb_build_object('id', a.id, 'name', a.name) end,
           'note', n.note, 'closed_note', n.closed_note, 'source', n.source,
           'last', (select jsonb_build_object('what', e.what, 'note', e.note, 'at', e.at, 'by', pe.name)
                      from fs.need_events e left join fs.people pe on pe.id = e.person_id
                     where e.need_id = n.id order by e.id desc limit 1),
           'actions', to_jsonb(case when fs.board_edits(p_person) = 'none' then array[]::text[]
                                    when n.status = 'open' then array['doing','done','drop','note','due','assign','edit']
                                    when n.status = 'doing' then array['done','drop','note','due','assign','edit']
                                    else array['open_again','note'] end))
    from fs.needs n
    left join fs.owners o on o.id = n.owner_id
    left join fs.sites si on si.id = n.site_id
    left join fs.permits pm on pm.id = n.permit_id
    left join fs.people a on a.id = n.assigned_to
   where n.id = p_need
$$;

-- The raw editable values of one record, for the Edit sheet. Board side only; inactive records included.
create function fs.form_choices(p_kind text) returns jsonb language sql immutable as $$
  select case p_kind
    when 'field' then jsonb_build_object(
      'use', jsonb_build_array(jsonb_build_object('value', 'game_practice', 'word', 'Games and practice'),
                               jsonb_build_object('value', 'practice', 'word', 'Practice only')),
      'surface', jsonb_build_array(jsonb_build_object('value', 'grass_dirt', 'word', 'Grass and dirt'),
                                   jsonb_build_object('value', 'turf', 'word', 'Turf'),
                                   jsonb_build_object('value', 'grass', 'word', 'Grass')),
      'bases', jsonb_build_array(jsonb_build_object('value', 'new_double_first', 'word', 'New, double first base'),
                                 jsonb_build_object('value', 'old_double_first', 'word', 'Old, double first base'),
                                 jsonb_build_object('value', 'old', 'word', 'Old'),
                                 jsonb_build_object('value', 'none', 'word', 'None'),
                                 jsonb_build_object('value', 'unknown', 'word', 'Not known')))
    when 'gear' then jsonb_build_object(
      'state', jsonb_build_array(jsonb_build_object('value', 'yes', 'word', 'Yes'), jsonb_build_object('value', 'no', 'word', 'No'),
                                 jsonb_build_object('value', 'shared', 'word', 'Shared'),
                                 jsonb_build_object('value', 'unknown', 'word', 'Not known')))
    when 'owner' then jsonb_build_object(
      'kind', jsonb_build_array(jsonb_build_object('value', 'school_district', 'word', 'School district'),
                                jsonb_build_object('value', 'city', 'word', 'City'), jsonb_build_object('value', 'hoa', 'word', 'HOA'),
                                jsonb_build_object('value', 'school', 'word', 'School'), jsonb_build_object('value', 'club', 'word', 'Club'),
                                jsonb_build_object('value', 'other', 'word', 'Other')))
    when 'permit' then jsonb_build_object('status',
      (select jsonb_agg(jsonb_build_object('value', s, 'word', fs.permit_word(s)) order by fs.permit_order(s))
         from unnest(array['to_confirm','asked','approved','denied','cancelled','what_if']) s))
    when 'need' then jsonb_build_object('kind',
      (select jsonb_agg(jsonb_build_object('value', k, 'word', fs.need_kind_word(k)) order by fs.need_kind_order(k))
         from unnest(array['insurance','paperwork','access','gear','field_facts','decision','project','upkeep']) k))
    when 'insured_name' then jsonb_build_object('status',
      (select jsonb_agg(jsonb_build_object('value', s, 'word', fs.name_word(s)))
         from unnest(array['to_decide','add','requested','approved','delivered','rejected','not_needed']) s))
    else '{}'::jsonb end
$$;

create function fs.form(p_kind text, p_id uuid, p_person uuid) returns jsonb language plpgsql stable as $$
declare v_level text := fs.board_edits(p_person); v jsonb;
begin
  case p_kind
    when 'field' then
      select to_jsonb(f) || jsonb_build_object('site_name', si.name, 'facts', fs.facts_line(f.id)) into v
        from fs.fields f join fs.sites si on si.id = f.site_id where f.id = p_id;
    when 'site' then
      select to_jsonb(s) - case when v_level = 'none' then 'owner_contact' else '' end   -- the owner's fix-it contact: crew and Scheduler
             || jsonb_build_object('owner_name', o.name) into v
        from fs.sites s join fs.owners o on o.id = s.owner_id where s.id = p_id;
    when 'owner' then
      select to_jsonb(o) into v from fs.owners o where o.id = p_id;
    when 'permit' then
      select to_jsonb(p) || jsonb_build_object('fields',
               (select coalesce(jsonb_agg(pf.field_id order by pf.field_id), '[]'::jsonb) from fs.permit_fields pf where pf.permit_id = p.id))
        into v from fs.permits p where p.id = p_id;
    when 'gear' then                                           -- p_id is the field; every item, 'unknown' where no row yet
      select jsonb_build_object('field_id', f.id, 'field', f.park || ' ' || f.name,
               'items', (select jsonb_agg(jsonb_build_object('item', i.item, 'state', coalesce(g.state, 'unknown'), 'qty', g.qty,
                                                             'kept_in', g.kept_in, 'checked_on', g.checked_on,
                                                             'text', fs.gear_words(i.item, coalesce(g.state, 'unknown'), g.qty, g.kept_in))
                                         order by fs.gear_order(i.item))
                           from unnest(array['bases','pitching_rubber','home_plate','drag','chalker','chalk','dig_out_tool','job_box']) as i(item)
                           left join fs.field_gear g on g.field_id = f.id and g.item = i.item))
        into v from fs.fields f where f.id = p_id;
    when 'need' then
      select to_jsonb(n) || jsonb_build_object('fields',
               (select coalesce(jsonb_agg(nf.field_id order by nf.field_id), '[]'::jsonb) from fs.need_fields nf where nf.need_id = n.id))
        into v from fs.needs n where n.id = p_id;
    when 'insured_name' then
      select to_jsonb(n) || jsonb_build_object('year', pol.year) into v
        from fs.insured_names n join fs.insurance_policies pol on pol.id = n.policy_id where n.id = p_id;
    when 'certificate' then
      select to_jsonb(c) || jsonb_build_object('owner_name', o.name) into v
        from fs.insurance_certs c join fs.owners o on o.id = c.owner_id where c.id = p_id;
    else raise exception 'bad_kind';
  end case;
  if v is null then raise exception 'not_found'; end if;
  return jsonb_build_object('kind', p_kind, 'id', p_id, 'record', v,
                            'can_edit', to_jsonb(fs.edit_keys(p_kind, v_level)), 'choices', fs.form_choices(p_kind));
end $$;

-- ---------- reads ----------

-- Status: each line only when true, each opens its list. On Dec 13 it reads about like this:
-- red "Sumner-Bonney Lake School District: certificate runs out Fri Jan 1.", red "2027 additional insureds: none added.
-- 13 were named for 2026. $52 each.", "League policy 2027: approved, ...", amber "Allan Yorke Park: City of Bonney Lake,
-- To confirm. Requests Jan 1 to 31 (opens in 19 days). Nothing after Thu May 27.", "District requests: 19 Agreed, ...",
-- amber "Not agreed yet: 23 of 36 active fields.", "Needs: 50 open.", "Missing facts: ...".
create function fs_api.board_status(p_token text, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.board_me(p_token);
  v_now timestamp := coalesce(p_now, fs.league_now());
  v_today date := v_now::date;
  v_season fs.seasons; v_until date; v_lines jsonb := '[]'; v_text text; v_n bigint; v_m bigint; v_k bigint;
  v_pol fs.insurance_policies; v_prev fs.insurance_policies; v_win fs.owner_rules; v_last date; r record;
begin
  select * into v_season from fs.seasons where id = fs.current_season();
  v_until := coalesce(v_season.last_day, v_today + 365);

  -- Certificates that run out within 30 days, a gap within 30 days, or no cover at all, where the owner's rule is
  -- confirmed (the district).
  for r in select o.id, fs.insurance_alarm(o.id, v_today, v_until) as alarm
             from fs.owners o
            where o.needs_insurance and o.insurance_rule_confirmed
              and exists (select 1 from fs.sites si where si.owner_id = o.id and si.active)
            order by o.name loop
    if r.alarm is not null then
      v_lines := v_lines || fs.status_line('insurance', 'red', r.alarm, 'owners', r.id);
    end if;
  end loop;

  -- Additional insureds for the next policy year, then the policy itself.
  select * into v_pol from fs.insurance_policies where id = fs.next_policy(v_today);
  if v_pol.id is not null then
    select * into v_prev from fs.insurance_policies where covers_from < v_pol.covers_from order by covers_from desc limit 1;
    select count(*) filter (where status in ('requested','approved','delivered')),
           count(*) filter (where status in ('to_decide','add')),
           count(*) filter (where status = 'delivered')
      into v_n, v_m, v_k from fs.insured_names where policy_id = v_pol.id;
    if v_n = 0 then
      v_text := v_pol.year || ' additional insureds: none added.';
      if v_prev.id is not null then
        select count(*) into v_k from fs.insured_names
         where policy_id = v_prev.id and status in ('requested','approved','delivered');
        v_text := v_text || ' ' || v_k || case when v_k = 1 then ' was' else ' were' end || ' named for ' || v_prev.year || '.';
      end if;
      v_text := v_text || ' ' || fs.money_words(v_pol.fee_cents_per_name) || ' each.';
      v_lines := v_lines || fs.status_line('insured_names', case when v_pol.covers_from - v_today <= 30 then 'red' else 'amber' end,
                                           v_text, 'owners', v_pol.id);
    elsif v_m > 0 then
      v_lines := v_lines || fs.status_line('insured_names', 'amber',
                   v_pol.year || ' additional insureds: ' || v_n || ' added, ' || v_m || ' still to do.', 'owners', v_pol.id);
    elsif v_k < v_n then
      -- Every name added; certificates still to reach the owners (Delivered on the Owners tab).
      v_lines := v_lines || fs.status_line('insured_names', case when v_pol.covers_from - v_today <= 30 then 'amber' else 'info' end,
                   v_pol.year || ' additional insureds: all ' || v_n || ' added, '
                   || case when v_k = 0 then 'none delivered yet.' else v_k || ' delivered.' end, 'owners', v_pol.id);
    end if;
    v_lines := v_lines || fs.status_line('policy', case when v_pol.status = 'approved' then 'info' else 'amber' end,
                                         fs.policy_card(v_pol.id) ->> 'text', 'owners', v_pol.id);
  end if;
  if v_season.id is not null and not exists (
       select 1 from fs.insurance_policies p where v_season.first_day between p.covers_from and p.covers_to and p.status <> 'lapsed') then
    v_lines := v_lines || fs.status_line('policy', 'red', 'League policy: none on file for ' || v_season.name || '.', 'owners');
  end if;

  -- Requests the board follows (not the district's): still To confirm or Asked, with a next step or a request window.
  for r in select p.id, p.status, p.next_step, p.owner_id, coalesce(o.name, initcap(p.owner)) as owner_name,
                  fs.permit_sites(p.id) as sites,
                  (select min(w.from_day) from fs.owner_rules w where w.owner_id = p.owner_id and w.rule = 'request_window'
                      and w.to_day >= v_today) as win_from
             from fs.permits p left join fs.owners o on o.id = p.owner_id
            where p.season_id = v_season.id and p.owner <> 'district' and p.status in ('to_confirm','asked')
              and (p.next_step is not null
                   or exists (select 1 from fs.owner_rules w where w.owner_id = p.owner_id and w.rule = 'request_window'
                                 and w.to_day >= v_today))
            order by 7 nulls last, 5, 6 loop
    v_text := coalesce(r.sites, r.owner_name) || ': ' || r.owner_name || ', ' || fs.permit_word(r.status) || '.';
    select * into v_win from fs.owner_rules w
     where w.owner_id = r.owner_id and w.rule = 'request_window' and w.to_day >= v_today order by w.from_day limit 1;
    if v_win.id is not null then
      v_text := v_text || ' ' || (fs.window_words(v_win.from_day, v_win.to_day, v_today) ->> 'text');
    end if;
    select min(w.from_day) into v_last from fs.owner_rules w where w.owner_id = r.owner_id and w.rule = 'nothing_after';
    if v_last is not null then v_text := v_text || ' Nothing after ' || fs.day_words(v_last) || '.'; end if;
    if r.next_step is not null then v_text := v_text || ' ' || fs.sentence(r.next_step); end if;
    v_lines := v_lines || fs.status_line('request',
                 case when v_win.id is not null and v_today between v_win.from_day and v_win.to_day
                           and v_win.to_day - v_today <= 3 then 'red' else 'amber' end,
                 v_text, 'owners', r.owner_id);
  end loop;

  -- The district's requests by status, the ones not Agreed named by site.
  with d as (
    select p.status, array_agg(p.id) as ids, count(*) as n from fs.permits p
     where p.season_id = v_season.id and p.owner = 'district' and p.request_ref is not null
     group by p.status)
  select string_agg(d.n || ' ' || fs.permit_word(d.status)
                    || case when d.status = 'approved' then '' else coalesce(' (' || (
                         select string_agg(distinct si.short_name, ', ' order by si.short_name)
                           from fs.sites si join fs.fields f on f.site_id = si.id
                          where f.id in (select pf.field_id from fs.permit_fields pf where pf.permit_id = any (d.ids)
                                         union select h.field_id from fs.held h where h.permit_id = any (d.ids))) || ')', '') end,
                    ', ' order by fs.permit_order(d.status)),
         sum(d.n)
    into v_text, v_n from d;
  if v_n > 0 then
    v_lines := v_lines || fs.status_line('district_requests', 'info', 'District requests: ' || v_text || '.', 'owners');
  end if;

  -- Active fields with no agreement yet.
  select count(*) filter (where fs.not_agreed(f.id, v_season.id)), count(*) into v_n, v_m
    from fs.fields f join fs.sites si on si.id = f.site_id where f.active and si.active;
  if v_n > 0 then
    v_lines := v_lines || fs.status_line('not_agreed', 'amber',
                 'Not agreed yet: ' || v_n || ' of ' || fs.plural(v_m, 'active field', 'active fields') || '.', 'fields:warnings');
  end if;

  -- The needs list.
  select count(*) filter (where status in ('open','doing')),
         count(*) filter (where status in ('open','doing') and due_on < v_today)
    into v_n, v_m from fs.needs;
  if v_n > 0 then
    v_lines := v_lines || fs.status_line('needs', 'info', 'Needs: ' || v_n || ' open.', 'needs');
  end if;
  if v_m > 0 then
    v_lines := v_lines || fs.status_line('needs_overdue', 'red', 'Overdue: ' || v_m, 'needs:overdue');
  end if;

  -- Facts nobody has filled in yet.
  select (select count(*) from fs.sites si where si.active and (si.address is null or not si.address_confirmed)),
         count(*) filter (where not f.lights_confirmed and not f.has_lights),
         count(*) filter (where f.base_feet is null or f.rubber_feet is null)
    into v_k, v_n, v_m
    from fs.fields f join fs.sites si on si.id = f.site_id where f.active and si.active;
  v_text := concat_ws(', ',
              case when v_k > 0 then fs.plural(v_k, 'address', 'addresses') end,
              case when v_n > 0 then 'lights on ' || fs.plural(v_n, 'field', 'fields') end,
              case when v_m > 0 then 'sizes on ' || fs.plural(v_m, 'field', 'fields') end);
  if v_text <> '' then
    v_lines := v_lines || fs.status_line('missing', 'info', 'Missing facts: ' || v_text || '.', 'fields:missing');
  end if;

  -- More than 200 code requests in 10 minutes league-wide (design section 7). Scheduler only.
  if fs.has_role(v_me, 'scheduler') then
    select count(*) into v_n from fs.sign_in_asks where at > now() - interval '10 minutes';
    if v_n > 200 then
      v_lines := v_lines || fs.status_line('sign_in_flood', 'red', 'Sign-in codes: ' || v_n || ' asked in 10 minutes.', 'more');
    end if;
  end if;

  return jsonb_build_object(
    'as_of', v_now, 'today', v_today,
    'season', case when v_season.id is not null then jsonb_build_object('id', v_season.id, 'name', v_season.name,
                'status', v_season.status, 'first_day', v_season.first_day, 'last_day', v_season.last_day) end,
    'lines', v_lines, 'edits', fs.board_edits(v_me));
end $$;

-- Fields: chips All (active), Warnings, Missing facts, Inactive. Sites with their fields and chips.
create function fs_api.fields_list(p_token text, p_chip text default 'all', p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v_today date := coalesce(p_now, fs.league_now())::date; v jsonb;
begin
  if p_chip not in ('all','warnings','missing','inactive') then raise exception 'bad_chip'; end if;
  with cards as (
    select f.id, f.site_id, f.sort, f.name, (f.active and si.active) as live, fs.field_card(f.id, v_today) as c
      from fs.fields f join fs.sites si on si.id = f.site_id),
  picked as (
    select * from cards
     where case p_chip when 'all' then live
                       when 'warnings' then live and jsonb_array_length(c -> 'warnings') > 0
                       when 'missing' then live and jsonb_array_length(c -> 'missing') > 0
                       else not live end)
  select jsonb_build_object(
    'chip', p_chip, 'today', v_today,
    'counts', (select jsonb_build_object(
                 'all', count(*) filter (where live),
                 'warnings', count(*) filter (where live and jsonb_array_length(c -> 'warnings') > 0),
                 'missing', count(*) filter (where live and jsonb_array_length(c -> 'missing') > 0),
                 'inactive', count(*) filter (where not live)) from cards),
    'sites', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', si.id, 'key', si.key, 'name', si.name, 'short_name', si.short_name, 'active', si.active,
                 'owner', jsonb_build_object('id', o.id, 'name', o.name),
                 'address', si.address, 'address_confirmed', si.address_confirmed,
                 'fields', (select jsonb_agg(p.c order by p.sort, p.name) from picked p where p.site_id = si.id))
               order by si.sort, si.name)
          from fs.sites si join fs.owners o on o.id = si.owner_id
         where exists (select 1 from picked p where p.site_id = si.id)), '[]'::jsonb),
    'actions', to_jsonb(case when fs.board_edits(v_me) <> 'none' then array['edit'] else array[]::text[] end))
    into v;
  return v;
end $$;

-- One field on the board side, active or not: its card plus site, owner and insurance, gear lines, its requests,
-- its open needs and the last edits. The coach side never calls this.
create function fs_api.field_board(p_token text, p_field uuid, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.board_me(p_token); v_today date := coalesce(p_now, fs.league_now())::date;
  v_season fs.seasons; v jsonb;
begin
  select * into v_season from fs.seasons where id = fs.current_season();
  select fs.field_card(f.id, v_today) || jsonb_build_object(
           'notes', f.notes, 'sheet_name', f.sheet_name,
           'site', jsonb_build_object('id', si.id, 'key', si.key, 'name', si.name, 'short_name', si.short_name,
                                      'active', si.active, 'address', si.address, 'address_confirmed', si.address_confirmed),
           'owner', jsonb_build_object('id', o.id, 'name', o.name,
                                       'insurance', fs.insurance_chip(o.id, v_today, coalesce(v_season.last_day, v_today + 365))),
           'gear', (select coalesce(jsonb_agg(jsonb_build_object('item', g.item, 'state', g.state, 'qty', g.qty, 'kept_in', g.kept_in,
                                                                 'text', fs.gear_words(g.item, g.state, g.qty, g.kept_in))
                                              order by fs.gear_order(g.item)), '[]'::jsonb)
                      from fs.field_gear g where g.field_id = f.id),
           'requests', (select coalesce(jsonb_agg(fs.permit_card(p.id) order by fs.permit_order(p.status), p.title), '[]'::jsonb)
                          from fs.field_permits(f.id, v_season.id) p),
           'open_needs', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'ref', n.ref, 'title', n.title, 'kind', n.kind,
                                                                       'status', n.status, 'due_on', n.due_on)
                                                    order by n.due_on nulls last, n.ref), '[]'::jsonb)
                            from fs.needs n join fs.need_fields nf on nf.need_id = n.id
                           where nf.field_id = f.id and n.status in ('open','doing')),
           'changes', (select coalesce(jsonb_agg(x.line order by x.at desc), '[]'::jsonb) from (
                         select l.at, jsonb_build_object('at', l.at, 'by', pe.name, 'action', l.action,
                                                         'after', l.detail -> 'after') as line
                           from fs.log l left join fs.people pe on pe.id = l.person_id
                          where l.subject = f.id::text and l.action in ('field_edited','gear_edited')
                          order by l.at desc limit 5) x),
           'actions', to_jsonb(case when fs.board_edits(v_me) <> 'none' then array['edit','edit_gear'] else array[]::text[] end))
    into v
    from fs.fields f join fs.sites si on si.id = f.site_id join fs.owners o on o.id = si.owner_id
   where f.id = p_field;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

-- Owners: "Needs you: N", then one card per owner; the policies; additional insureds not matched to an owner.
create function fs_api.owners_board(p_token text, p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.board_me(p_token); v_today date := coalesce(p_now, fs.league_now())::date;
  v_season fs.seasons; v_until date; v jsonb;
begin
  select * into v_season from fs.seasons where id = fs.current_season();
  v_until := coalesce(v_season.last_day, v_today + 365);
  with cards as (
    select o.name, fs.owner_card(o.id, v_today, v_until, v_season.id) as c,
           (select count(*) from fs.fields f join fs.sites si on si.id = f.site_id
             where si.owner_id = o.id and f.active and si.active) as live_fields
      from fs.owners o)
  select jsonb_build_object(
    'today', v_today,
    'needs_you', (select count(*) from cards where (c ->> 'needs_you')::boolean),
    'owners', (select coalesce(jsonb_agg(c order by (c ->> 'needs_you')::boolean desc, live_fields desc, name), '[]'::jsonb) from cards),
    'policies', (select coalesce(jsonb_agg(fs.policy_card(p.id) order by p.year desc), '[]'::jsonb) from fs.insurance_policies p),
    'unmatched', (select coalesce(jsonb_agg(fs.name_card(n.id) order by pol.year desc, n.legal_name), '[]'::jsonb)
                    from fs.insured_names n join fs.insurance_policies pol on pol.id = n.policy_id where n.owner_id is null),
    'can_edit', fs.board_edits(v_me) = 'all')
    into v;
  return v;
end $$;

-- Needs: chips Open (open and doing), Overdue, Mine, Done (done and dropped), All. Grouped by kind.
create function fs_api.needs_list(p_token text, p_chip text default 'open', p_now timestamp default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token); v_today date := coalesce(p_now, fs.league_now())::date; v jsonb;
begin
  if p_chip not in ('open','overdue','mine','done','all') then raise exception 'bad_chip'; end if;
  with picked as (
    select n.* from fs.needs n
     where case p_chip when 'open' then n.status in ('open','doing')
                       when 'overdue' then n.status in ('open','doing') and n.due_on < v_today
                       when 'mine' then n.status in ('open','doing') and n.assigned_to = v_me
                       when 'done' then n.status in ('done','dropped')
                       else true end),
  by_kind as (
    select p.kind, count(*) as n,
           jsonb_agg(fs.need_card(p.id, v_today, v_me)
                     order by coalesce(p.status in ('open','doing') and p.due_on < v_today, false) desc, p.due_on nulls last, p.ref) as needs
      from picked p group by p.kind)
  select jsonb_build_object(
    'chip', p_chip, 'today', v_today,
    'counts', (select jsonb_build_object(
                 'open', count(*) filter (where status in ('open','doing')),
                 'overdue', count(*) filter (where status in ('open','doing') and due_on < v_today),
                 'mine', count(*) filter (where status in ('open','doing') and assigned_to = v_me),
                 'done', count(*) filter (where status in ('done','dropped'))) from fs.needs),
    'kinds', coalesce((select jsonb_agg(jsonb_build_object('kind', b.kind, 'label', fs.need_kind_word(b.kind), 'count', b.n,
                                                           'needs', b.needs) order by fs.need_kind_order(b.kind))
                         from by_kind b), '[]'::jsonb),
    'actions', to_jsonb(case when fs.board_edits(v_me) <> 'none' then array['add_need'] else array[]::text[] end))
    into v;
  return v;
end $$;

-- The Edit sheet for one record: its raw values, what this person may change, and the choices.
create function fs_api.edit_form(p_token text, p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.board_me(p_token);
begin
  return fs.form(p_kind, p_id, v_me);
end $$;

-- ---------- edits ----------

-- A field's facts. Crew: the facts; Scheduler also name, active, rate, site and the district's name for it.
create function fs_api.edit_field(p_token text, p_request uuid, p_field uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.fields; v_new fs.fields; v_diff jsonb;
begin
  perform fs.check_changes(v_me, 'field', p_changes);
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.fields where id = p_field for update;
  if not found then raise exception 'not_found'; end if;
  begin
    v_new := jsonb_populate_record(v_old, p_changes);
    update fs.fields
       set name = v_new.name, use = v_new.use, surface = v_new.surface, base_feet = v_new.base_feet,
           rubber_feet = v_new.rubber_feet, rubber_nail_down = v_new.rubber_nail_down, bases = v_new.bases,
           has_lights = v_new.has_lights, lights_confirmed = v_new.lights_confirmed, size_confirmed = v_new.size_confirmed,
           all_weather = v_new.all_weather, notes = v_new.notes, sort = v_new.sort, active = v_new.active,
           owner_name = v_new.owner_name, rate_cents_per_hour = v_new.rate_cents_per_hour, site_id = v_new.site_id
     where id = p_field;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_diff := fs.diff(to_jsonb(v_old), (select to_jsonb(x) from fs.fields x where x.id = p_field), fs.edit_keys('field', 'all'));
  perform fs.log_edit(v_me, 'field_edited', 'field', p_field, v_diff);
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'form', fs.form('field', p_field, v_me)));
end $$;

-- One item of a field's gear. A row is never deleted: "not known" is the empty state.
create function fs_api.edit_gear(p_token text, p_request uuid, p_field uuid, p_item text, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.field_gear; v_new fs.field_gear; v_was jsonb; v_diff jsonb;
begin
  perform fs.check_changes(v_me, 'gear', p_changes);
  if p_item not in ('drag','chalker','chalk','dig_out_tool','bases','pitching_rubber','home_plate','job_box') then
    raise exception 'bad_change';
  end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  perform 1 from fs.fields where id = p_field for update;
  if not found then raise exception 'not_found'; end if;
  select * into v_old from fs.field_gear where field_id = p_field and item = p_item;
  if not found then
    v_old.field_id := p_field; v_old.item := p_item; v_old.state := 'unknown';
  end if;
  v_was := to_jsonb(v_old);
  begin
    v_new := jsonb_populate_record(v_old, p_changes);
    insert into fs.field_gear (field_id, item, state, qty, kept_in, checked_on, checked_by)
    values (p_field, p_item, v_new.state, v_new.qty, v_new.kept_in,
            coalesce(case when p_changes ? 'checked_on' then v_new.checked_on end, fs.league_now()::date), v_me)
    on conflict (field_id, item) do update
      set state = excluded.state, qty = excluded.qty, kept_in = excluded.kept_in,
          checked_on = excluded.checked_on, checked_by = excluded.checked_by;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_diff := fs.diff(v_was, (select to_jsonb(g) from fs.field_gear g where g.field_id = p_field and g.item = p_item),
                    array['state','qty','kept_in']);
  perform fs.log_edit(v_me, 'gear_edited', 'gear', p_field, v_diff || jsonb_build_object('item', p_item));
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'form', fs.form('gear', p_field, v_me)));
end $$;

-- A site: address, getting in, storage, the owner's fix-it contact. Scheduler also names, owner and active.
create function fs_api.edit_site(p_token text, p_request uuid, p_site uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.sites; v_new fs.sites; v_diff jsonb;
begin
  perform fs.check_changes(v_me, 'site', p_changes);
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.sites where id = p_site for update;
  if not found then raise exception 'not_found'; end if;
  begin
    v_new := jsonb_populate_record(v_old, p_changes);
    update fs.sites
       set name = v_new.name, short_name = v_new.short_name, owner_id = v_new.owner_id, address = v_new.address,
           address_confirmed = v_new.address_confirmed, lat = v_new.lat, lng = v_new.lng, pin_confirmed = v_new.pin_confirmed,
           owner_contact = v_new.owner_contact, access_note = v_new.access_note, parking_note = v_new.parking_note,
           restrooms = v_new.restrooms, storage_note = v_new.storage_note, sort = v_new.sort, active = v_new.active
     where id = p_site;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_diff := fs.diff(to_jsonb(v_old), (select to_jsonb(x) from fs.sites x where x.id = p_site), fs.edit_keys('site', 'all'));
  perform fs.log_edit(v_me, 'site_edited', 'site', p_site, v_diff);
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'form', fs.form('site', p_site, v_me)));
end $$;

-- An owner: contact, how to book, the insurance rule. Scheduler only.
create function fs_api.edit_owner(p_token text, p_request uuid, p_owner uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.owners; v_new fs.owners; v_diff jsonb;
begin
  perform fs.check_changes(v_me, 'owner', p_changes);
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.owners where id = p_owner for update;
  if not found then raise exception 'not_found'; end if;
  begin
    v_new := jsonb_populate_record(v_old, p_changes);
    update fs.owners
       set name = v_new.name, kind = v_new.kind, confirmed = v_new.confirmed, how_to_book = v_new.how_to_book,
           contact_name = v_new.contact_name, contact_email = v_new.contact_email, contact_phone = v_new.contact_phone,
           needs_insurance = v_new.needs_insurance, insurance_rule_confirmed = v_new.insurance_rule_confirmed, notes = v_new.notes
     where id = p_owner;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_diff := fs.diff(to_jsonb(v_old), (select to_jsonb(x) from fs.owners x where x.id = p_owner), fs.edit_keys('owner', 'all'));
  perform fs.log_edit(v_me, 'owner_edited', 'owner', p_owner, v_diff);
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'form', fs.form('owner', p_owner, v_me)));
end $$;

-- A request: status, next step, what it covers, its fields. Scheduler only. Held time is never touched here:
-- a request's status changes what is offered and warned, never what is already booked.
create function fs_api.set_permit(p_token text, p_request uuid, p_permit uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.permits; v_new fs.permits; v_was jsonb; v_now jsonb;
  v_fields uuid[]; v_diff jsonb;
begin
  perform fs.check_changes(v_me, 'permit', p_changes);
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.permits where id = p_permit for update;
  if not found then raise exception 'not_found'; end if;
  v_was := to_jsonb(v_old) || jsonb_build_object('fields',
             (select coalesce(jsonb_agg(pf.field_id order by pf.field_id), '[]'::jsonb) from fs.permit_fields pf where pf.permit_id = p_permit));
  begin
    if p_changes ? 'fields' then
      if jsonb_typeof(p_changes -> 'fields') <> 'array' then raise exception 'bad_value'; end if;
      v_fields := array(select jsonb_array_elements_text(p_changes -> 'fields')::uuid);
    end if;
    v_new := jsonb_populate_record(v_old, p_changes - 'fields');
    update fs.permits
       set status = v_new.status, title = v_new.title, covers = v_new.covers, next_step = v_new.next_step,
           note = v_new.note, request_ref = v_new.request_ref,
           status_on = case when v_new.status is distinct from v_old.status then fs.league_now()::date else v_old.status_on end
     where id = p_permit;
    if v_fields is not null then
      delete from fs.permit_fields where permit_id = p_permit and field_id <> all (v_fields);   -- the link, never the field
      insert into fs.permit_fields (permit_id, field_id) select p_permit, x from unnest(v_fields) x on conflict do nothing;
    end if;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_now := (select to_jsonb(x) from fs.permits x where x.id = p_permit) || jsonb_build_object('fields',
             (select coalesce(jsonb_agg(pf.field_id order by pf.field_id), '[]'::jsonb) from fs.permit_fields pf where pf.permit_id = p_permit));
  v_diff := fs.diff(v_was, v_now, fs.edit_keys('permit', 'all'));
  perform fs.log_edit(v_me, 'request_edited', 'permit', p_permit, v_diff);
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'permit', fs.permit_card(p_permit),
                                                   'form', fs.form('permit', p_permit, v_me)));
end $$;

-- "Add certificate" on an owner's insurance chip. Only a delivered certificate counts (fs.covered). Scheduler only.
create function fs_api.add_certificate(p_token text, p_request uuid, p_owner uuid, p_from date, p_to date,
                                       p_delivered date default null, p_file text default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_id uuid; v_today date := fs.league_now()::date; v_season fs.seasons;
begin
  if fs.board_edits(v_me) <> 'all' then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null then raise exception 'pick_a_date'; end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  if not exists (select 1 from fs.owners where id = p_owner) then raise exception 'not_found'; end if;
  begin
    insert into fs.insurance_certs (owner_id, covers_from, covers_to, delivered_on, file_path, entered_by)
    values (p_owner, p_from, p_to, p_delivered, nullif(trim(p_file), ''), v_me)
    returning id into v_id;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  perform fs.log_edit(v_me, 'certificate_added', 'certificate', v_id,
                      jsonb_build_object('before', '{}'::jsonb, 'after', jsonb_build_object(
                        'owner_id', p_owner, 'covers_from', p_from, 'covers_to', p_to, 'delivered_on', p_delivered)));
  select * into v_season from fs.seasons where id = fs.current_season();
  return fs.remember(p_request, jsonb_build_object('certificate', v_id,
           'insurance', fs.insurance_chip(p_owner, v_today, coalesce(v_season.last_day, v_today + 365))));
end $$;

-- A certificate's dates or delivery, e.g. the day the owner got it. Scheduler only.
create function fs_api.set_certificate(p_token text, p_request uuid, p_cert uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.insurance_certs; v_new fs.insurance_certs; v_diff jsonb;
begin
  perform fs.check_changes(v_me, 'certificate', p_changes);
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.insurance_certs where id = p_cert for update;
  if not found then raise exception 'not_found'; end if;
  begin
    v_new := jsonb_populate_record(v_old, p_changes);
    update fs.insurance_certs
       set covers_from = v_new.covers_from, covers_to = v_new.covers_to, delivered_on = v_new.delivered_on,
           file_path = v_new.file_path
     where id = p_cert;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_diff := fs.diff(to_jsonb(v_old), (select to_jsonb(x) from fs.insurance_certs x where x.id = p_cert),
                    fs.edit_keys('certificate', 'all'));
  perform fs.log_edit(v_me, 'certificate_edited', 'certificate', p_cert, v_diff);
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'form', fs.form('certificate', p_cert, v_me)));
end $$;

-- An additional insured: Add, Not needed, Requested, Approved, Delivered; its owner, site and note. Scheduler only.
-- Delivered writes the design's certificate row for the policy's dates; leaving Delivered stops that row counting.
create function fs_api.set_insured_name(p_token text, p_request uuid, p_name uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.insured_names; v_new fs.insured_names; v_diff jsonb;
  v_status text; v_today date := fs.league_now()::date;
begin
  perform fs.check_changes(v_me, 'insured_name', p_changes);
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.insured_names where id = p_name for update;
  if not found then raise exception 'not_found'; end if;
  v_status := coalesce(p_changes ->> 'status', v_old.status);
  begin
    v_new := jsonb_populate_record(v_old, p_changes - 'status' - 'delivered_on');
    update fs.insured_names
       set legal_name = v_new.legal_name, owner_id = v_new.owner_id, site_id = v_new.site_id, note = v_new.note,
           requested_on = case when v_status = 'requested' and v_old.status <> 'requested'
                               then coalesce(v_new.requested_on, v_today) else v_new.requested_on end,
           approved_on = case when v_status = 'approved' and v_old.status <> 'approved'
                              then coalesce(v_new.approved_on, v_today) else v_new.approved_on end
     where id = p_name;
    if v_status = 'delivered' then
      perform fs.deliver_insured_name(p_name, coalesce((p_changes ->> 'delivered_on')::date, v_old.delivered_on, v_today), v_me);
    elsif v_old.status = 'delivered' then
      perform fs.undeliver_insured_name(p_name, v_status);
    else
      update fs.insured_names set status = v_status where id = p_name;
    end if;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  v_diff := fs.diff(to_jsonb(v_old), (select to_jsonb(x) from fs.insured_names x where x.id = p_name),
                    fs.edit_keys('insured_name', 'all') || array['cert_id']);
  perform fs.log_edit(v_me, 'insured_name_edited', 'insured_name', p_name, v_diff);
  return fs.remember(p_request, jsonb_build_object('changed', v_diff, 'name', fs.name_card(p_name)));
end $$;

-- A name not on the list yet (a new owner for 2027). Scheduler only. Starts "To decide".
create function fs_api.add_insured_name(p_token text, p_request uuid, p_policy uuid, p_legal_name text,
                                        p_owner uuid default null, p_site uuid default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_id uuid;
begin
  if fs.board_edits(v_me) <> 'all' then raise exception 'not_allowed'; end if;
  if coalesce(trim(p_legal_name), '') = '' then raise exception 'say_what'; end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  begin
    insert into fs.insured_names (policy_id, legal_name, owner_id, site_id)
    values (p_policy, trim(p_legal_name), p_owner, p_site) returning id into v_id;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  perform fs.log_edit(v_me, 'insured_name_added', 'insured_name', v_id,
                      jsonb_build_object('before', '{}'::jsonb, 'after', jsonb_build_object('legal_name', trim(p_legal_name),
                                         'policy_id', p_policy, 'owner_id', p_owner, 'site_id', p_site)));
  return fs.remember(p_request, jsonb_build_object('name', fs.name_card(v_id)));
end $$;

-- "Add a need". Scheduler and fields crew. p_need: title and kind, then any of owner_id, site_id, permit_id,
-- fields (a list), due_on, assigned_to, note.
create function fs_api.add_need(p_token text, p_request uuid, p_need jsonb) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare v_me uuid := fs.whoami(p_token); v_seen jsonb; v_row fs.needs; v_id uuid; v_fields uuid[];
begin
  perform fs.check_changes(v_me, 'need', p_need);
  if coalesce(trim(p_need ->> 'title'), '') = '' then raise exception 'say_what'; end if;
  if coalesce(p_need ->> 'kind', '') = '' then raise exception 'pick_a_kind'; end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  begin
    if p_need ? 'fields' then v_fields := array(select jsonb_array_elements_text(p_need -> 'fields')::uuid); end if;
    v_row := jsonb_populate_record(null::fs.needs, p_need - 'fields');
    if v_row.assigned_to is not null and fs.board_edits(v_row.assigned_to) = 'none' then raise exception 'not_crew'; end if;
    insert into fs.needs (title, kind, owner_id, site_id, permit_id, assigned_to, due_on, note, source, made_by)
    values (trim(v_row.title), v_row.kind, v_row.owner_id, v_row.site_id, v_row.permit_id, v_row.assigned_to, v_row.due_on,
            nullif(trim(v_row.note), ''), 'Added in the tool', v_me)
    returning id into v_id;
    insert into fs.need_fields (need_id, field_id) select v_id, x from unnest(coalesce(v_fields, '{}')) x on conflict do nothing;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  insert into fs.need_events (need_id, person_id, what, status, note) values (v_id, v_me, 'added', 'open', nullif(trim(v_row.note), ''));
  perform fs.log_edit(v_me, 'need_added', 'need', v_id, jsonb_build_object('before', '{}'::jsonb, 'after', p_need));
  return fs.remember(p_request, jsonb_build_object('need', fs.need_card(v_id, fs.league_now()::date, v_me)));
end $$;

-- Work a need: doing, done, drop (one line why), open_again, note, due, assign, edit. Scheduler and fields crew.
-- p_changes carries the new due date ('due_on'), the person ('assigned_to') or, for edit, any need fact.
create function fs_api.work_need(p_token text, p_request uuid, p_need uuid, p_action text,
                                 p_note text default null, p_changes jsonb default null) returns jsonb
language plpgsql security definer set search_path = fs, pg_temp as $$
declare
  v_me uuid := fs.whoami(p_token); v_seen jsonb; v_old fs.needs; v_new fs.needs; v_was jsonb; v_now jsonb; v_diff jsonb;
  v_note text := nullif(trim(p_note), ''); v_fields uuid[];
begin
  if fs.board_edits(v_me) = 'none' then raise exception 'not_allowed'; end if;
  if p_action not in ('doing','done','drop','open_again','note','due','assign','edit') then raise exception 'bad_action'; end if;
  if p_action = 'edit' then perform fs.check_changes(v_me, 'need', p_changes); end if;
  if p_action = 'drop' and v_note is null then raise exception 'say_why'; end if;
  if p_action = 'note' and v_note is null then raise exception 'say_something'; end if;
  if p_action = 'due' and not coalesce(p_changes ? 'due_on', false) then raise exception 'pick_a_date'; end if;
  if p_action = 'assign' and not coalesce(p_changes ? 'assigned_to', false) then raise exception 'pick_someone'; end if;
  v_seen := fs.seen_before(p_request, v_me);
  if v_seen is not null then return v_seen; end if;
  select * into v_old from fs.needs where id = p_need for update;
  if not found then raise exception 'not_found'; end if;
  if p_action in ('doing','done','drop') and v_old.status not in ('open','doing') then raise exception 'not_open'; end if;
  if p_action = 'open_again' and v_old.status in ('open','doing') then raise exception 'still_open'; end if;
  v_was := to_jsonb(v_old) || jsonb_build_object('fields',
             (select coalesce(jsonb_agg(nf.field_id order by nf.field_id), '[]'::jsonb) from fs.need_fields nf where nf.need_id = p_need));
  v_new := v_old;
  begin
    case p_action
      when 'doing' then v_new.status := 'doing'; v_new.assigned_to := coalesce(v_old.assigned_to, v_me);
      when 'done' then v_new.status := 'done'; v_new.closed_at := now(); v_new.closed_note := v_note;
      when 'drop' then v_new.status := 'dropped'; v_new.closed_at := now(); v_new.closed_note := v_note;
      when 'open_again' then v_new.status := 'open'; v_new.closed_at := null; v_new.closed_note := null;
      when 'note' then v_new.note := v_note;
      when 'due' then v_new.due_on := (p_changes ->> 'due_on')::date;
      when 'assign' then v_new.assigned_to := (p_changes ->> 'assigned_to')::uuid;
      when 'edit' then
        v_new := jsonb_populate_record(v_old, p_changes - 'fields');
        if p_changes ? 'fields' then v_fields := array(select jsonb_array_elements_text(p_changes -> 'fields')::uuid); end if;
    end case;
    if v_new.assigned_to is distinct from v_old.assigned_to and v_new.assigned_to is not null
       and fs.board_edits(v_new.assigned_to) = 'none' then
      raise exception 'not_crew';
    end if;
    update fs.needs
       set title = trim(v_new.title), kind = v_new.kind, owner_id = v_new.owner_id, site_id = v_new.site_id,
           permit_id = v_new.permit_id, status = v_new.status, assigned_to = v_new.assigned_to, due_on = v_new.due_on,
           note = v_new.note, closed_note = v_new.closed_note, closed_at = v_new.closed_at, updated_at = now()
     where id = p_need;
    if v_fields is not null then
      delete from fs.need_fields where need_id = p_need and field_id <> all (v_fields);
      insert into fs.need_fields (need_id, field_id) select p_need, x from unnest(v_fields) x on conflict do nothing;
    end if;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'bad_value' using detail = sqlerrm;
  end;
  insert into fs.need_events (need_id, person_id, what, status, note)
  values (p_need, v_me,
          case p_action when 'drop' then 'dropped' when 'assign' then 'assigned' when 'edit' then 'edited' else p_action end,
          v_new.status, v_note);
  v_now := (select to_jsonb(x) from fs.needs x where x.id = p_need) || jsonb_build_object('fields',
             (select coalesce(jsonb_agg(nf.field_id order by nf.field_id), '[]'::jsonb) from fs.need_fields nf where nf.need_id = p_need));
  v_diff := fs.diff(v_was, v_now, array['title','kind','owner_id','site_id','permit_id','fields','status','assigned_to',
                                        'due_on','note','closed_note']);
  insert into fs.log (person_id, action, subject, detail)
  values (v_me, 'need_' || p_action, p_need::text, jsonb_build_object('kind', 'need', 'id', p_need) || v_diff);
  return fs.remember(p_request, jsonb_build_object('need', fs.need_card(p_need, fs.league_now()::date, v_me)));
end $$;
