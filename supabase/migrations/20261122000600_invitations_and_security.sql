-- =============================================================================
-- LU's Academy · 0600 Invitations (phone + QR), bootstrap, rate limiting
--
-- Invite flow
--   1. Staff call create_invitation()      → returns a one-time token (shown as QR/link)
--   2. New hire opens /invite/<token>      → get_invitation_preview() (safe to call signed-out)
--   3. Server (service role) claim_invitation(token, phone) binds the invite to that phone
--   4. Supabase sends an SMS code; the new hire verifies it
--   5. Signed in, they call accept_invitation(token) → profile + membership created
--      only if their verified phone equals the claimed phone.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Token helpers
-- ---------------------------------------------------------------------------
create or replace function private.hash_token(p_token text)
returns text language sql immutable set search_path = ''
as $$ select encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex'); $$;

create or replace function private.new_token()
returns text language sql volatile set search_path = ''
as $$
  -- 24 random bytes → 32-char URL-safe string (192 bits of entropy)
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
$$;

create or replace function private.normalize_phone(p_phone text)
returns text language sql immutable set search_path = ''
as $$ select case when p_phone is null or p_phone = '' then null
                  else '+' || regexp_replace(p_phone, '\D', '', 'g') end; $$;

create or replace function private.invitation_status(i public.invitations)
returns text language sql stable set search_path = ''
as $$
  select case
    when i.revoked_at is not null then 'revoked'
    when i.accepted_at is not null then 'used'
    when i.expires_at <= now() then 'expired'
    else 'valid'
  end;
$$;

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window). Called by server actions with the service role.
-- ---------------------------------------------------------------------------
create table private.rate_limits (
  key           text not null,
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (key, window_start)
);

create or replace function public.hit_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits int;
begin
  insert into private.rate_limits (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = private.rate_limits.hits + 1
  returning hits into v_hits;

  -- Opportunistic cleanup of old windows.
  delete from private.rate_limits where window_start < now() - interval '1 day';

  return v_hits <= p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_invitation — owners invite anyone; managers invite employees to their locations.
-- ---------------------------------------------------------------------------
create or replace function public.create_invitation(
  p_organization_id uuid,
  p_full_name       text,
  p_role            public.app_role default 'employee',
  p_phone           text default null,
  p_locale          public.app_locale default 'en',
  p_location_ids    uuid[] default '{}',
  p_job_role_ids    uuid[] default '{}',
  p_expires_in_days int default 7
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_role   public.app_role := private.my_role(p_organization_id);
  v_token  text := private.new_token();
  v_id     uuid;
  v_exp    timestamptz := now() + make_interval(days => least(greatest(p_expires_in_days, 1), 30));
  v_locs   uuid[] := coalesce(p_location_ids, '{}');
  v_jobs   uuid[] := coalesce(p_job_role_ids, '{}');
begin
  if v_role is null or v_role = 'employee' then
    raise exception 'Not allowed to invite people to this organization' using errcode = '42501';
  end if;
  if v_role = 'manager' and p_role <> 'employee' then
    raise exception 'Managers can only invite employees' using errcode = '42501';
  end if;
  if not public.hit_rate_limit('invite:' || (select auth.uid())::text, 60, 3600) then
    raise exception 'Too many invitations. Try again later.' using errcode = '54000';
  end if;
  if p_role <> 'owner' and cardinality(v_locs) = 0 then
    raise exception 'Choose at least one location' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_locs) as x(id)
    where not exists (
      select 1 from public.locations l
      where l.id = x.id and l.organization_id = p_organization_id and l.is_active
    )
    or (v_role = 'manager' and not private.manages_location(x.id))
  ) then
    raise exception 'One or more locations are not available to you' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(v_jobs) as x(id)
    where not exists (
      select 1 from public.job_roles j
      where j.id = x.id and j.organization_id = p_organization_id and j.is_active
    )
  ) then
    raise exception 'Unknown job role' using errcode = '22023';
  end if;

  insert into public.invitations
    (organization_id, role, full_name, phone, preferred_locale, location_ids, job_role_ids,
     token_hash, expires_at, created_by)
  values
    (p_organization_id, p_role, trim(p_full_name), private.normalize_phone(p_phone), p_locale,
     v_locs, v_jobs, private.hash_token(v_token), v_exp, (select auth.uid()))
  returning id into v_id;

  return query select v_id, v_token, v_exp;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_invitation_preview — safe for signed-out visitors holding the token.
-- ---------------------------------------------------------------------------
create or replace function public.get_invitation_preview(p_token text)
returns table (
  organization_name text,
  first_name        text,
  role              public.app_role,
  preferred_locale  public.app_locale,
  status            text,
  phone_last_digits text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name,
         split_part(i.full_name, ' ', 1),
         i.role,
         i.preferred_locale,
         private.invitation_status(i),
         right(i.phone, 2)
  from public.invitations i
  join public.organizations o on o.id = i.organization_id
  where i.token_hash = private.hash_token(p_token);
$$;

-- ---------------------------------------------------------------------------
-- claim_invitation — SERVICE ROLE ONLY (called by our server before sending the SMS).
-- Binds the invite to one phone number so a leaked QR can't be reused by someone else.
-- ---------------------------------------------------------------------------
create or replace function public.claim_invitation(p_token text, p_phone text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_inv   public.invitations;
  v_phone text := private.normalize_phone(p_phone);
begin
  select * into v_inv from public.invitations
  where token_hash = private.hash_token(p_token)
  for update;

  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0002';
  end if;
  if private.invitation_status(v_inv) <> 'valid' then
    raise exception 'invitation_%', private.invitation_status(v_inv) using errcode = '22023';
  end if;
  if v_inv.phone is not null and v_inv.phone <> v_phone then
    raise exception 'phone_mismatch' using errcode = '42501';
  end if;
  if v_inv.claimed_phone is not null and v_inv.claimed_phone <> v_phone then
    raise exception 'already_claimed' using errcode = '42501';
  end if;

  update public.invitations
     set claimed_phone = v_phone, claimed_at = coalesce(claimed_at, now())
   where id = v_inv.id;
  return v_inv.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- accept_invitation — called by the newly signed-in user.
-- ---------------------------------------------------------------------------
create or replace function public.accept_invitation(p_token text)
returns table (organization_id uuid, role public.app_role)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid   uuid := (select auth.uid());
  v_phone text;
  v_inv   public.invitations;
  v_role  public.app_role;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  select private.normalize_phone(u.phone) into v_phone from auth.users u where u.id = v_uid;

  select * into v_inv from public.invitations
  where token_hash = private.hash_token(p_token)
  for update;

  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0002';
  end if;
  if private.invitation_status(v_inv) <> 'valid' then
    raise exception 'invitation_%', private.invitation_status(v_inv) using errcode = '22023';
  end if;
  if v_inv.claimed_phone is null or v_phone is null or v_inv.claimed_phone <> v_phone then
    raise exception 'phone_mismatch' using errcode = '42501';
  end if;

  insert into public.profiles (id, full_name, preferred_locale)
  values (v_uid, v_inv.full_name, v_inv.preferred_locale)
  on conflict (id) do update
    set full_name = case when public.profiles.full_name = '' then excluded.full_name
                         else public.profiles.full_name end;

  -- Existing active members keep their role; deactivated members are reactivated.
  insert into public.memberships (organization_id, user_id, role)
  values (v_inv.organization_id, v_uid, v_inv.role)
  on conflict on constraint memberships_organization_id_user_id_key do update
    set role = case when public.memberships.status = 'active' then public.memberships.role
                    else excluded.role end,
        status = 'active',
        deactivated_at = null
  returning public.memberships.role into v_role;

  insert into public.location_memberships (organization_id, location_id, user_id)
  select v_inv.organization_id, l.id, v_uid
  from public.locations l
  where l.id = any (v_inv.location_ids) and l.organization_id = v_inv.organization_id
  on conflict do nothing;

  insert into public.member_job_roles (organization_id, user_id, job_role_id)
  select v_inv.organization_id, v_uid, j.id
  from public.job_roles j
  where j.id = any (v_inv.job_role_ids) and j.organization_id = v_inv.organization_id
  on conflict do nothing;

  update public.invitations
     set accepted_at = now(), accepted_by = v_uid
   where id = v_inv.id;

  return query select v_inv.organization_id, v_role;
end;
$$;

-- ---------------------------------------------------------------------------
-- bootstrap_organization — run ONCE from the Supabase SQL editor to create the
-- tenant and the first owner invitation. Not callable from the app.
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_organization(
  p_name            text,
  p_slug            text,
  p_owner_name      text,
  p_owner_phone     text,
  p_location_names  text[] default '{}',
  p_brand           jsonb default '{}'::jsonb
)
returns table (organization_id uuid, owner_invite_token text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_org   uuid;
  v_token text := private.new_token();
  v_name  text;
begin
  insert into public.organizations (name, slug, brand)
  values (p_name, p_slug, p_brand)
  returning id into v_org;

  foreach v_name in array coalesce(p_location_names, '{}') loop
    insert into public.locations (organization_id, name) values (v_org, v_name);
  end loop;

  insert into public.invitations
    (organization_id, role, full_name, phone, location_ids, token_hash, expires_at, created_by)
  values
    (v_org, 'owner', p_owner_name, private.normalize_phone(p_owner_phone),
     coalesce((select array_agg(id) from public.locations where organization_id = v_org), '{}'),
     private.hash_token(v_token), now() + interval '7 days', null);

  return query select v_org, v_token;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
revoke execute on function public.claim_invitation(text, text) from public, anon, authenticated;
revoke execute on function public.bootstrap_organization(text, text, text, text, text[], jsonb) from public, anon, authenticated;
revoke execute on function public.create_invitation(uuid, text, public.app_role, text, public.app_locale, uuid[], uuid[], int) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.get_invitation_preview(text) from public;

grant execute on function public.hit_rate_limit(text, int, int) to service_role;
grant execute on function public.claim_invitation(text, text) to service_role;
grant execute on function public.bootstrap_organization(text, text, text, text, text[], jsonb) to service_role;
grant execute on function public.create_invitation(uuid, text, public.app_role, text, public.app_locale, uuid[], uuid[], int) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.get_invitation_preview(text) to anon, authenticated;
