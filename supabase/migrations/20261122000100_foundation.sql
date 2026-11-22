-- =============================================================================
-- LU's Academy · 0100 Foundation
-- Tenancy (organizations, locations), people (profiles, memberships, job roles),
-- invitations, audit log, and shared trigger helpers.
--
-- Conventions
--   * Every tenant-owned row carries organization_id. That is the SaaS boundary.
--   * UUID primary keys, created_at/updated_at timestamps.
--   * Historical rows use ON DELETE RESTRICT: people are deactivated, never deleted.
--   * Localized text is jsonb: {"en": "...", "vi": "...", "es": "..."}. "en" is required.
--   * Helper functions live in the `private` schema, which the Supabase API does not expose.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('owner', 'manager', 'employee');
create type public.membership_status as enum ('active', 'deactivated');
create type public.app_locale as enum ('en', 'vi', 'es');

-- ---------------------------------------------------------------------------
-- Shared trigger helpers
-- ---------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Blocks UPDATE/DELETE on append-only history tables (evaluations, attempts, audit).
create or replace function private.forbid_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only; % is not allowed', tg_table_name, tg_op
    using errcode = '42501';
end;
$$;

-- Validates localized text: must be an object with a non-empty "en" key, only known locales.
create or replace function private.is_localized_text(value jsonb, required boolean default true)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when value is null then not required
    when jsonb_typeof(value) <> 'object' then false
    when required and coalesce(length(trim(value->>'en')), 0) = 0 then false
    else not exists (
      select 1 from jsonb_object_keys(value) k where k not in ('en', 'vi', 'es')
    )
  end;
$$;

-- ---------------------------------------------------------------------------
-- Organizations & locations
-- ---------------------------------------------------------------------------
create table public.organizations (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 1 and 120),
  slug            text not null unique check (slug ~ '^[a-z0-9-]{2,48}$'),
  -- Per-tenant branding: {"primary":"#053C5B","accent":"#D6B63A","logo_asset_id":null}
  brand           jsonb not null default '{}'::jsonb,
  default_locale  public.app_locale not null default 'en',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.locations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete restrict,
  name             text not null check (char_length(name) between 1 and 120),
  kind             text not null default 'restaurant'
                   check (kind in ('restaurant', 'food_truck', 'commissary', 'other')),
  address          text check (char_length(address) <= 300),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)            -- target for composite FKs (same-org integrity)
);
create index locations_org_idx on public.locations (organization_id);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
-- Minimal PII by design: name + language. Phone lives only in auth.users.
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete restrict,
  full_name         text not null default '' check (char_length(full_name) <= 120),
  preferred_locale  public.app_locale not null default 'en',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.memberships (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete restrict,
  user_id          uuid not null references public.profiles (id) on delete restrict,
  role             public.app_role not null default 'employee',
  status           public.membership_status not null default 'active',
  hired_on         date,
  deactivated_at   timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, user_id),
  check ((status = 'deactivated') = (deactivated_at is not null))
);
create index memberships_user_idx on public.memberships (user_id);

create table public.location_memberships (
  organization_id  uuid not null,
  location_id      uuid not null,
  user_id          uuid not null,
  created_at       timestamptz not null default now(),
  primary key (location_id, user_id),
  foreign key (location_id, organization_id)
    references public.locations (id, organization_id) on delete restrict,
  foreign key (organization_id, user_id)
    references public.memberships (organization_id, user_id) on delete cascade
);
create index location_memberships_user_idx on public.location_memberships (user_id);
create index location_memberships_org_idx on public.location_memberships (organization_id);

create table public.job_roles (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete restrict,
  name             jsonb not null check (private.is_localized_text(name)),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create index job_roles_org_idx on public.job_roles (organization_id);

create table public.member_job_roles (
  organization_id  uuid not null,
  user_id          uuid not null,
  job_role_id      uuid not null,
  created_at       timestamptz not null default now(),
  primary key (user_id, job_role_id),
  foreign key (job_role_id, organization_id)
    references public.job_roles (id, organization_id) on delete restrict,
  foreign key (organization_id, user_id)
    references public.memberships (organization_id, user_id) on delete cascade
);
create index member_job_roles_org_idx on public.member_job_roles (organization_id);
create index member_job_roles_role_idx on public.member_job_roles (job_role_id);

-- ---------------------------------------------------------------------------
-- Invitations (phone + QR). The plaintext token exists only in the QR/link;
-- the database stores its SHA-256 hash.
-- ---------------------------------------------------------------------------
create table public.invitations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete restrict,
  role             public.app_role not null default 'employee',
  full_name        text not null check (char_length(full_name) between 1 and 120),
  phone            text check (phone ~ '^\+[1-9][0-9]{7,14}$'),   -- optional pre-bind (E.164)
  preferred_locale public.app_locale not null default 'en',
  location_ids     uuid[] not null default '{}',
  job_role_ids     uuid[] not null default '{}',
  token_hash       text not null unique,
  claimed_phone    text check (claimed_phone ~ '^\+[1-9][0-9]{7,14}$'),
  claimed_at       timestamptz,
  expires_at       timestamptz not null,
  accepted_at      timestamptz,
  accepted_by      uuid references public.profiles (id) on delete restrict,
  revoked_at       timestamptz,
  created_by       uuid references public.profiles (id) on delete restrict,  -- null = system bootstrap
  created_at       timestamptz not null default now()
);
create index invitations_org_idx on public.invitations (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Audit log (written only by triggers / security-definer functions)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id               bigint generated always as identity primary key,
  organization_id  uuid references public.organizations (id) on delete restrict,
  actor_id         uuid,
  action           text not null,
  entity_table     text not null,
  entity_id        text,
  before           jsonb,
  after            jsonb,
  created_at       timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_table, entity_id);

create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function private.forbid_mutation();

-- Generic row-change auditor. Attach to privileged tables.
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
  -- Never copy secrets into the audit log.
  redacted_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'token_hash' end;
  redacted_after  jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'token_hash' end;
begin
  insert into public.audit_logs (organization_id, actor_id, action, entity_table, entity_id, before, after)
  values (
    nullif(rec->>'organization_id', '')::uuid,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    coalesce(rec->>'id', rec->>'user_id'),
    redacted_before,
    redacted_after
  );
  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger organizations_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();
create trigger locations_updated_at before update on public.locations
  for each row execute function private.set_updated_at();
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger memberships_updated_at before update on public.memberships
  for each row execute function private.set_updated_at();
create trigger job_roles_updated_at before update on public.job_roles
  for each row execute function private.set_updated_at();

create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function private.audit_row();
create trigger location_memberships_audit after insert or delete on public.location_memberships
  for each row execute function private.audit_row();
create trigger member_job_roles_audit after insert or delete on public.member_job_roles
  for each row execute function private.audit_row();
create trigger invitations_audit after insert or update on public.invitations
  for each row execute function private.audit_row();
create trigger locations_audit after insert or update on public.locations
  for each row execute function private.audit_row();

-- An organization must always keep at least one active owner.
create or replace function private.keep_one_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active')
     and not exists (
       select 1 from public.memberships m
       where m.organization_id = old.organization_id
         and m.role = 'owner' and m.status = 'active' and m.id <> old.id
     )
  then
    raise exception 'An organization must keep at least one active owner' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger memberships_keep_one_owner
  before update or delete on public.memberships
  for each row execute function private.keep_one_owner();
