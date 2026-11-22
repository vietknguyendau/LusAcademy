-- =============================================================================
-- LU's Academy · 0400 Hands-on skills, practical evaluations, certifications
-- Watching a video is never proof of competency: a skill becomes Certified only
-- when a manager/owner records an approving practical evaluation.
-- =============================================================================

create type public.evaluation_outcome as enum ('needs_practice', 'approved');
-- Derived status shown in the UI (computed by a view in Phase 3).
create type public.skill_status as enum
  ('not_started', 'learning', 'ready_for_evaluation', 'needs_practice', 'certified');

create table public.skills (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete restrict,
  name              jsonb not null check (private.is_localized_text(name)),
  description       jsonb check (private.is_localized_text(description, false)),
  -- The course an employee must complete (incl. quiz) before evaluation.
  course_id         uuid,
  valid_for_days    int check (valid_for_days between 1 and 3650),   -- null = never expires
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (course_id, organization_id)
    references public.courses (id, organization_id) on delete restrict
);
create index skills_org_idx on public.skills (organization_id);

create table public.skill_checklist_items (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  skill_id         uuid not null,
  position         int not null check (position >= 0),
  label            jsonb not null check (private.is_localized_text(label)),
  is_critical      boolean not null default false,  -- a failed critical item blocks approval
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (skill_id, organization_id)
    references public.skills (id, organization_id) on delete restrict
);
create index skill_checklist_items_skill_idx on public.skill_checklist_items (skill_id, position);

-- Append-only. Corrections are made by recording a new evaluation.
create table public.practical_evaluations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  skill_id         uuid not null,
  user_id          uuid not null,                  -- the employee evaluated
  evaluator_id     uuid not null references public.profiles (id) on delete restrict,
  location_id      uuid,
  evaluated_on     date not null default current_date,
  outcome          public.evaluation_outcome not null,
  coaching_notes   text check (char_length(coaching_notes) <= 4000),
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  check (user_id <> evaluator_id),
  foreign key (skill_id, organization_id)
    references public.skills (id, organization_id) on delete restrict,
  foreign key (organization_id, user_id)
    references public.memberships (organization_id, user_id) on delete restrict,
  foreign key (location_id, organization_id)
    references public.locations (id, organization_id) on delete restrict
);
create index practical_evaluations_user_idx on public.practical_evaluations (user_id, skill_id, created_at desc);
create index practical_evaluations_org_idx on public.practical_evaluations (organization_id, created_at desc);

create table public.evaluation_item_results (
  evaluation_id      uuid not null references public.practical_evaluations (id) on delete restrict,
  checklist_item_id  uuid not null references public.skill_checklist_items (id) on delete restrict,
  organization_id    uuid not null,
  label_snapshot     jsonb not null,               -- what the item said at evaluation time
  passed             boolean not null,
  note               text check (char_length(note) <= 1000),
  primary key (evaluation_id, checklist_item_id)
);

create table public.certifications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  skill_id         uuid not null,
  user_id          uuid not null,
  evaluation_id    uuid not null,
  granted_by       uuid not null references public.profiles (id) on delete restrict,
  granted_at       timestamptz not null default now(),
  expires_at       timestamptz,
  revoked_at       timestamptz,
  revoked_by       uuid references public.profiles (id) on delete restrict,
  revoke_reason    text check (char_length(revoke_reason) <= 1000),
  check (user_id <> granted_by),
  check ((revoked_at is null) = (revoked_by is null)),
  foreign key (skill_id, organization_id)
    references public.skills (id, organization_id) on delete restrict,
  foreign key (evaluation_id, organization_id)
    references public.practical_evaluations (id, organization_id) on delete restrict,
  foreign key (organization_id, user_id)
    references public.memberships (organization_id, user_id) on delete restrict
);
create unique index certifications_one_active
  on public.certifications (skill_id, user_id) where revoked_at is null;
create index certifications_user_idx on public.certifications (user_id);
create index certifications_org_idx on public.certifications (organization_id);

-- Certifications: the only permitted change is revocation.
create or replace function private.guard_certification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Certifications cannot be deleted; revoke instead' using errcode = '42501';
  end if;
  if old.revoked_at is not null then
    raise exception 'Revoked certifications are read-only' using errcode = '42501';
  end if;
  if (to_jsonb(new) - 'revoked_at' - 'revoked_by' - 'revoke_reason')
     <> (to_jsonb(old) - 'revoked_at' - 'revoked_by' - 'revoke_reason') then
    raise exception 'Only revocation fields may change on a certification' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- A certification must come from an approving evaluation of the same skill & person.
create or replace function private.validate_certification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.practical_evaluations e
    where e.id = new.evaluation_id
      and e.skill_id = new.skill_id
      and e.user_id = new.user_id
      and e.outcome = 'approved'
  ) then
    raise exception 'Certification requires an approved evaluation for this skill and employee'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger certifications_validate before insert on public.certifications
  for each row execute function private.validate_certification();
create trigger certifications_guard before update or delete on public.certifications
  for each row execute function private.guard_certification();
create trigger practical_evaluations_append_only before update or delete on public.practical_evaluations
  for each row execute function private.forbid_mutation();
create trigger evaluation_item_results_append_only before update or delete on public.evaluation_item_results
  for each row execute function private.forbid_mutation();

create trigger skills_updated_at before update on public.skills
  for each row execute function private.set_updated_at();

create trigger practical_evaluations_audit after insert on public.practical_evaluations
  for each row execute function private.audit_row();
create trigger certifications_audit after insert or update on public.certifications
  for each row execute function private.audit_row();
create trigger skills_audit after insert or update on public.skills
  for each row execute function private.audit_row();
