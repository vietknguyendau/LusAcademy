-- =============================================================================
-- LU's Academy · 0200 Curriculum & media
-- courses (stable identity) → course_versions (draft / published / archived)
--   → modules → lessons. Published versions are frozen so that completion
--   records always point at exactly what the employee studied.
-- =============================================================================

create type public.content_status as enum ('draft', 'published', 'archived');
create type public.lesson_kind as enum ('video', 'text', 'checklist', 'quiz');
create type public.media_kind as enum ('video', 'image', 'captions', 'document');

-- ---------------------------------------------------------------------------
-- Media assets (files live in the private `media` storage bucket)
-- Path convention: {organization_id}/{asset_id}/{filename}
-- ---------------------------------------------------------------------------
create table public.media_assets (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete restrict,
  kind              public.media_kind not null,
  storage_path      text not null unique,
  mime_type         text not null check (char_length(mime_type) <= 100),
  byte_size         bigint check (byte_size >= 0),
  duration_seconds  numeric(10, 2) check (duration_seconds >= 0),
  width             int check (width > 0),
  height            int check (height > 0),
  -- captions: parent video + locale. thumbnails: parent video.
  parent_asset_id   uuid references public.media_assets (id) on delete restrict,
  locale            public.app_locale,
  transcript        jsonb check (private.is_localized_text(transcript, false)),
  replaced_by_id    uuid references public.media_assets (id) on delete restrict,
  uploaded_by       uuid not null references public.profiles (id) on delete restrict,
  created_at        timestamptz not null default now(),
  unique (id, organization_id),
  check (storage_path like organization_id::text || '/%'),
  check (kind <> 'captions' or (parent_asset_id is not null and locale is not null))
);
create index media_assets_org_idx on public.media_assets (organization_id, kind);
create index media_assets_parent_idx on public.media_assets (parent_asset_id);

-- ---------------------------------------------------------------------------
-- Courses
-- ---------------------------------------------------------------------------
create table public.courses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete restrict,
  category         text not null default 'general' check (category ~ '^[a-z0-9_-]{1,48}$'),
  is_required      boolean not null default true,
  cover_asset_id   uuid,
  created_by       uuid not null references public.profiles (id) on delete restrict,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (cover_asset_id, organization_id)
    references public.media_assets (id, organization_id) on delete restrict
);
create index courses_org_idx on public.courses (organization_id) where archived_at is null;

create table public.course_versions (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  course_id          uuid not null,
  version            int not null check (version > 0),
  status             public.content_status not null default 'draft',
  title              jsonb not null check (private.is_localized_text(title)),
  description        jsonb not null default '{"en":""}'::jsonb check (private.is_localized_text(description, false)),
  estimated_minutes  int check (estimated_minutes between 1 and 1440),
  change_notes       text check (char_length(change_notes) <= 2000),
  approved_by        uuid references public.profiles (id) on delete restrict,
  published_by       uuid references public.profiles (id) on delete restrict,
  published_at       timestamptz,
  created_by         uuid not null references public.profiles (id) on delete restrict,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (course_id, version),
  unique (id, organization_id),
  foreign key (course_id, organization_id)
    references public.courses (id, organization_id) on delete restrict,
  -- Management approval is required before publication.
  check (status = 'draft' or (approved_by is not null and published_by is not null and published_at is not null))
);
-- At most one live version per course.
create unique index course_versions_one_published
  on public.course_versions (course_id) where status = 'published';
create index course_versions_org_idx on public.course_versions (organization_id, status);

create table public.modules (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  course_version_id  uuid not null,
  position           int not null check (position >= 0),
  title              jsonb not null check (private.is_localized_text(title)),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (course_version_id, position) deferrable initially deferred,
  unique (id, organization_id),
  unique (id, course_version_id),
  foreign key (course_version_id, organization_id)
    references public.course_versions (id, organization_id) on delete cascade
);

create table public.lessons (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  course_version_id  uuid not null,
  module_id          uuid not null,
  position           int not null check (position >= 0),
  kind               public.lesson_kind not null,
  title              jsonb not null check (private.is_localized_text(title)),
  -- Markdown instructions, localized.
  body               jsonb check (private.is_localized_text(body, false)),
  media_asset_id     uuid,
  -- For kind = 'checklist': [{"label": {"en": "..."}}]
  checklist          jsonb check (checklist is null or jsonb_typeof(checklist) = 'array'),
  -- A lesson only counts as "watched" past this fraction of the video.
  completion_threshold numeric(3, 2) not null default 0.90 check (completion_threshold between 0.10 and 1.00),
  estimated_minutes  int check (estimated_minutes between 1 and 600),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (module_id, position) deferrable initially deferred,
  unique (id, organization_id),
  foreign key (module_id, course_version_id)
    references public.modules (id, course_version_id) on delete cascade,
  foreign key (media_asset_id, organization_id)
    references public.media_assets (id, organization_id) on delete restrict,
  check (kind <> 'video' or media_asset_id is not null)
);
create index lessons_version_idx on public.lessons (course_version_id);
create index lessons_media_idx on public.lessons (media_asset_id);

create table public.course_prerequisites (
  organization_id         uuid not null,
  course_id               uuid not null,
  prerequisite_course_id  uuid not null,
  created_at              timestamptz not null default now(),
  primary key (course_id, prerequisite_course_id),
  check (course_id <> prerequisite_course_id),
  foreign key (course_id, organization_id)
    references public.courses (id, organization_id) on delete cascade,
  foreign key (prerequisite_course_id, organization_id)
    references public.courses (id, organization_id) on delete cascade
);
create index course_prerequisites_prereq_idx on public.course_prerequisites (prerequisite_course_id);

-- Who a course is for. No rows = whole organization.
-- A row may restrict by job role, by location, or both.
create table public.course_targets (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  course_id        uuid not null,
  job_role_id      uuid,
  location_id      uuid,
  created_at       timestamptz not null default now(),
  check (job_role_id is not null or location_id is not null),
  foreign key (course_id, organization_id)
    references public.courses (id, organization_id) on delete cascade,
  foreign key (job_role_id, organization_id)
    references public.job_roles (id, organization_id) on delete cascade,
  foreign key (location_id, organization_id)
    references public.locations (id, organization_id) on delete cascade
);
create index course_targets_course_idx on public.course_targets (course_id);

-- ---------------------------------------------------------------------------
-- Freeze published content
-- ---------------------------------------------------------------------------
create or replace function private.assert_version_is_draft(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.course_versions
    where id = p_version_id and status <> 'draft'
  ) then
    raise exception 'Course version % is published or archived and cannot be edited. Create a new draft version.', p_version_id
      using errcode = '42501';
  end if;
end;
$$;

create or replace function private.guard_version_child()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.assert_version_is_draft(old.course_version_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform private.assert_version_is_draft(new.course_version_id);
  end if;
  return coalesce(new, old);
end;
$$;

create trigger modules_frozen before insert or update or delete on public.modules
  for each row execute function private.guard_version_child();
create trigger lessons_frozen before insert or update or delete on public.lessons
  for each row execute function private.guard_version_child();

-- Course versions: content is editable only while draft. Allowed transitions:
-- draft → published, published → archived, draft → archived.
create or replace function private.guard_course_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Only draft versions can be deleted' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.status = 'archived' then
    raise exception 'Archived versions are read-only' using errcode = '42501';
  end if;

  if old.status = 'published' then
    if new.status <> 'archived'
       or (to_jsonb(new) - 'status' - 'updated_at') <> (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'Published versions can only be archived' using errcode = '42501';
    end if;
  end if;

  if new.course_id <> old.course_id or new.organization_id <> old.organization_id or new.version <> old.version then
    raise exception 'course_id, organization_id and version are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger course_versions_guard before update or delete on public.course_versions
  for each row execute function private.guard_course_version();

create trigger courses_updated_at before update on public.courses
  for each row execute function private.set_updated_at();
create trigger course_versions_updated_at before update on public.course_versions
  for each row execute function private.set_updated_at();
create trigger modules_updated_at before update on public.modules
  for each row execute function private.set_updated_at();
create trigger lessons_updated_at before update on public.lessons
  for each row execute function private.set_updated_at();

create trigger course_versions_audit after insert or update or delete on public.course_versions
  for each row execute function private.audit_row();
create trigger courses_audit after insert or update on public.courses
  for each row execute function private.audit_row();
create trigger media_assets_audit after insert on public.media_assets
  for each row execute function private.audit_row();
