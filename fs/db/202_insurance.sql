-- The league's own policy and its additional insureds (preseason P1). NEW; nothing in the design's files changes.
-- Little League insures the league for a year (Jan 1 to Jan 1). Each field owner that wants it is named on the
-- policy as an additional insured ($52 each in 2027) and gets a certificate. The design's fs.insurance_certs row is
-- that certificate as the owner holds it, and fs.covered stays the one rule for "Not covered". Marking a name
-- Delivered writes (or brings back) its fs.insurance_certs row; moving it off Delivered stops that row counting.
-- Warnings only: nothing here removes time, blocks a booking or deletes a row.

create table fs.insurance_policies (
  id uuid primary key default gen_random_uuid(),
  key text unique,                                             -- stable import key: 'league-policy-2027'
  year int not null unique check (year between 2000 and 2100),
  policy_ref text,                                             -- the certificate number in the Data Center: '4471014-2027-1'
  covers_from date not null,
  covers_to date not null check (covers_to > covers_from),
  status text not null default 'approved' check (status in ('to_buy','applied','approved','lapsed')),
  fee_cents_per_name int not null default 5200 check (fee_cents_per_name >= 0),
  source text,                                                 -- 'Little League Data Center, read Dec 9'
  note text
);

create table fs.insured_names (                                -- one additional insured on one year's policy
  id uuid primary key default gen_random_uuid(),
  key text unique,                                             -- stable import key; empty for a name added in the tool
  policy_id uuid not null references fs.insurance_policies,
  legal_name text not null check (length(trim(legal_name)) between 1 and 200),   -- as listed in the Data Center
  owner_id uuid references fs.owners,                          -- the owner it covers; empty = not matched yet (a need says so)
  site_id uuid references fs.sites,                            -- when the name is one place ('City of Sumner/Bill Heath Sports Complex')
  status text not null default 'to_decide'
    check (status in ('to_decide','add','requested','approved','delivered','rejected','not_needed')),
  requested_on date,
  approved_on date,
  delivered_on date,
  cert_id uuid references fs.insurance_certs,                  -- the certificate row Delivered wrote
  note text,
  unique (policy_id, legal_name),
  check (status <> 'delivered' or (owner_id is not null and cert_id is not null and delivered_on is not null))
);

-- Delivered: the owner has the certificate for the policy's dates. One certificate row per name, reused if the
-- name goes back and forth, so a second Delivered never adds a second row.
create function fs.deliver_insured_name(p_name uuid, p_on date, p_by uuid) returns uuid language plpgsql as $$
declare v_name fs.insured_names; v_pol fs.insurance_policies; v_cert uuid;
begin
  select * into strict v_name from fs.insured_names where id = p_name for update;
  select * into strict v_pol from fs.insurance_policies where id = v_name.policy_id;
  if v_name.owner_id is null then raise exception 'pick_an_owner'; end if;
  if p_on is null then raise exception 'pick_a_date'; end if;
  if v_name.cert_id is not null then
    update fs.insurance_certs
       set owner_id = v_name.owner_id, covers_from = v_pol.covers_from, covers_to = v_pol.covers_to, delivered_on = p_on
     where id = v_name.cert_id
    returning id into v_cert;
  end if;
  if v_cert is null then
    insert into fs.insurance_certs (owner_id, covers_from, covers_to, delivered_on, entered_by)
    values (v_name.owner_id, v_pol.covers_from, v_pol.covers_to, p_on, p_by)
    returning id into v_cert;
  end if;
  update fs.insured_names set status = 'delivered', delivered_on = p_on, cert_id = v_cert where id = p_name;
  return v_cert;
end $$;

-- Off Delivered: the certificate row stays for the history but no longer counts (an undelivered certificate never does).
create function fs.undeliver_insured_name(p_name uuid, p_status text) returns void language plpgsql as $$
declare v_cert uuid;
begin
  select cert_id into v_cert from fs.insured_names where id = p_name for update;
  update fs.insurance_certs set delivered_on = null where id = v_cert;
  update fs.insured_names set status = p_status, delivered_on = null where id = p_name;
end $$;
