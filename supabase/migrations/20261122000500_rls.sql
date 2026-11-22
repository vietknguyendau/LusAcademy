-- =============================================================================
-- LU's Academy · 0500 Row Level Security
--
-- Permission model
--   owner    : everything in their organization
--   manager  : employees who share at least one of the manager's locations
--   employee : only their own records + published content meant for them
--
-- The frontend only hides buttons; THESE policies are the real enforcement.
-- Helpers are SECURITY DEFINER (so they can read memberships without recursive
-- RLS) and live in `private`, which the API does not expose.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------
create or replace function private.my_role(p_org uuid)
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select m.role from public.memberships m
  where m.organization_id = p_org
    and m.user_id = (select auth.uid())
    and m.status = 'active';
$$;

create or replace function private.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.my_role(p_org) is not null; $$;

create or replace function private.is_owner(p_org uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(private.my_role(p_org) = 'owner', false); $$;

-- "Staff" = manager or owner.
create or replace function private.is_staff(p_org uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(private.my_role(p_org) in ('owner', 'manager'), false); $$;

create or replace function private.manages_location(p_location uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.locations l
    where l.id = p_location
      and (
        private.is_owner(l.organization_id)
        or (
          private.my_role(l.organization_id) = 'manager'
          and exists (
            select 1 from public.location_memberships lm
            where lm.location_id = l.id and lm.user_id = (select auth.uid())
          )
        )
      )
  );
$$;

-- Can the caller manage (view records of, assign to, evaluate) this person?
-- Never yourself: nobody approves their own training.
create or replace function private.can_manage_user(p_org uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_user <> (select auth.uid())
    and (
      private.is_owner(p_org)
      or (
        private.my_role(p_org) = 'manager'
        and exists (
          select 1 from public.memberships t
          where t.organization_id = p_org and t.user_id = p_user and t.role = 'employee'
        )
        and exists (
          select 1
          from public.location_memberships mine
          join public.location_memberships theirs on theirs.location_id = mine.location_id
          where mine.user_id = (select auth.uid())
            and mine.organization_id = p_org
            and theirs.user_id = p_user
        )
      )
    );
$$;

create or replace function private.can_view_user(p_org uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (p_user = (select auth.uid()) and private.is_member(p_org))
      or private.can_manage_user(p_org, p_user);
$$;

-- Is this course meant for the caller (assigned, targeted, or org-wide)?
create or replace function private.can_view_course(p_course uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.courses c
    where c.id = p_course
      and (
        private.is_staff(c.organization_id)
        or (
          private.is_member(c.organization_id)
          and (
            exists (
              select 1 from public.assignments a
              where a.course_id = c.id and a.user_id = (select auth.uid()) and a.cancelled_at is null
            )
            or (
              c.archived_at is null
              and (
                not exists (select 1 from public.course_targets t where t.course_id = c.id)
                or exists (
                  select 1 from public.course_targets t
                  where t.course_id = c.id
                    and (t.job_role_id is null or t.job_role_id in (
                      select mjr.job_role_id from public.member_job_roles mjr
                      where mjr.user_id = (select auth.uid())))
                    and (t.location_id is null or t.location_id in (
                      select lm.location_id from public.location_memberships lm
                      where lm.user_id = (select auth.uid())))
                )
              )
            )
          )
        )
      )
  );
$$;

-- Staff see every version. Employees see the published version of courses
-- meant for them, plus any older version they actually studied (for review).
create or replace function private.can_view_version(p_version uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.course_versions v
    where v.id = p_version
      and (
        private.is_staff(v.organization_id)
        or (
          private.is_member(v.organization_id)
          and (
            (v.status = 'published' and private.can_view_course(v.course_id))
            or exists (
              select 1 from public.lesson_progress lp
              where lp.course_version_id = v.id and lp.user_id = (select auth.uid())
            )
          )
        )
      )
  );
$$;

create or replace function private.can_view_media(p_asset uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.media_assets m
    where m.id = p_asset
      and (
        private.is_staff(m.organization_id)
        or exists (
          select 1 from public.lessons l
          where l.media_asset_id = coalesce(m.parent_asset_id, m.id)
            and private.can_view_version(l.course_version_id)
        )
        or exists (
          select 1 from public.courses c
          where c.cover_asset_id = m.id and private.can_view_course(c.id)
        )
      )
  );
$$;

-- Storage object path → asset id ({org}/{asset}/{file}); null if malformed.
create or replace function private.asset_id_from_path(p_name text)
returns uuid language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p_name, '/', 2)::uuid;
exception when others then
  return null;
end;
$$;

create or replace function private.org_id_from_path(p_name text)
returns uuid language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Explicit base privileges (don't rely on project defaults). Signed-in users get
-- table-level access; RLS policies below then decide which ROWS they can touch,
-- and later REVOKE/column GRANTs narrow what they can write.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere. No policy = no access.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'organizations', 'locations', 'profiles', 'memberships', 'location_memberships',
    'job_roles', 'member_job_roles', 'invitations', 'audit_logs',
    'media_assets', 'courses', 'course_versions', 'modules', 'lessons',
    'course_prerequisites', 'course_targets',
    'assignments', 'lesson_progress', 'quizzes', 'quiz_questions', 'quiz_options',
    'quiz_answer_keys', 'quiz_attempts', 'quiz_attempt_answers',
    'skills', 'skill_checklist_items', 'practical_evaluations',
    'evaluation_item_results', 'certifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    -- Signed-out visitors get nothing, at the privilege level too.
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
create policy "members read their organization" on public.organizations
  for select to authenticated using (private.is_member(id));
create policy "owners update their organization" on public.organizations
  for update to authenticated using (private.is_owner(id)) with check (private.is_owner(id));

create policy "members read locations" on public.locations
  for select to authenticated using (private.is_member(organization_id));
create policy "owners create locations" on public.locations
  for insert to authenticated with check (private.is_owner(organization_id));
create policy "owners update locations" on public.locations
  for update to authenticated using (private.is_owner(organization_id))
  with check (private.is_owner(organization_id));

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create policy "read own profile or managed people" on public.profiles
  for select to authenticated using (
    id = (select auth.uid())
    or exists (
      select 1 from public.memberships m
      where m.user_id = profiles.id and private.can_manage_user(m.organization_id, m.user_id)
    )
  );
create policy "update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- Only name and language are user-editable.
revoke update on public.profiles from authenticated;
grant update (full_name, preferred_locale) on public.profiles to authenticated;

create policy "read own or managed memberships" on public.memberships
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "owners update memberships" on public.memberships
  for update to authenticated
  using (private.is_owner(organization_id) and user_id <> (select auth.uid()))
  with check (private.is_owner(organization_id) and user_id <> (select auth.uid()));
revoke update on public.memberships from authenticated;
grant update (role, status, hired_on, deactivated_at) on public.memberships to authenticated;
-- Memberships are created only by accept_invitation() (security definer).

create policy "read own or managed location memberships" on public.location_memberships
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "staff assign locations" on public.location_memberships
  for insert to authenticated with check (
    private.can_manage_user(organization_id, user_id) and private.manages_location(location_id)
  );
create policy "staff remove locations" on public.location_memberships
  for delete to authenticated using (
    private.can_manage_user(organization_id, user_id) and private.manages_location(location_id)
  );

create policy "members read job roles" on public.job_roles
  for select to authenticated using (private.is_member(organization_id));
create policy "owners create job roles" on public.job_roles
  for insert to authenticated with check (private.is_owner(organization_id));
create policy "owners update job roles" on public.job_roles
  for update to authenticated using (private.is_owner(organization_id))
  with check (private.is_owner(organization_id));

create policy "read own or managed job roles" on public.member_job_roles
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "staff assign job roles" on public.member_job_roles
  for insert to authenticated with check (private.can_manage_user(organization_id, user_id));
create policy "staff remove job roles" on public.member_job_roles
  for delete to authenticated using (private.can_manage_user(organization_id, user_id));

-- Invitations are created via create_invitation(); staff can see/revoke their own,
-- owners see all. The token hash column is never readable by clients.
create policy "owners and creators read invitations" on public.invitations
  for select to authenticated using (
    private.is_owner(organization_id)
    or (created_by = (select auth.uid()) and private.is_staff(organization_id))
  );
create policy "owners and creators revoke invitations" on public.invitations
  for update to authenticated
  using (
    accepted_at is null and (
      private.is_owner(organization_id)
      or (created_by = (select auth.uid()) and private.is_staff(organization_id))
    )
  )
  with check (revoked_at is not null);
revoke select, update, insert, delete on public.invitations from authenticated;
grant select (id, organization_id, role, full_name, phone, preferred_locale, location_ids,
              job_role_ids, claimed_at, expires_at, accepted_at, accepted_by, revoked_at,
              created_by, created_at)
  on public.invitations to authenticated;
grant update (revoked_at) on public.invitations to authenticated;

create policy "owners read audit log" on public.audit_logs
  for select to authenticated using (private.is_owner(organization_id));
revoke insert, update, delete on public.audit_logs from authenticated;

-- ---------------------------------------------------------------------------
-- Curriculum (owners author; staff read all; employees read what's meant for them)
-- ---------------------------------------------------------------------------
create policy "read viewable media" on public.media_assets
  for select to authenticated
  using (private.is_staff(organization_id) or private.can_view_media(id));
create policy "owners add media" on public.media_assets
  for insert to authenticated with check (
    private.is_owner(organization_id) and uploaded_by = (select auth.uid())
  );
create policy "owners update media" on public.media_assets
  for update to authenticated using (private.is_owner(organization_id))
  with check (private.is_owner(organization_id));

create policy "read viewable courses" on public.courses
  for select to authenticated
  using (private.is_staff(organization_id) or private.can_view_course(id));
create policy "owners create courses" on public.courses
  for insert to authenticated with check (
    private.is_owner(organization_id) and created_by = (select auth.uid())
  );
create policy "owners update courses" on public.courses
  for update to authenticated using (private.is_owner(organization_id))
  with check (private.is_owner(organization_id));

create policy "read viewable versions" on public.course_versions
  for select to authenticated
  using (private.is_staff(organization_id) or private.can_view_version(id));
create policy "owners create versions" on public.course_versions
  for insert to authenticated with check (
    private.is_owner(organization_id) and created_by = (select auth.uid()) and status = 'draft'
  );
create policy "owners update versions" on public.course_versions
  for update to authenticated using (private.is_owner(organization_id))
  with check (private.is_owner(organization_id));
create policy "owners delete draft versions" on public.course_versions
  for delete to authenticated using (private.is_owner(organization_id) and status = 'draft');

-- Modules, lessons, quizzes, questions, options share one pattern.
do $$
declare t text;
begin
  foreach t in array array['modules', 'lessons', 'quizzes', 'quiz_questions', 'quiz_options'] loop
    execute format($f$
      create policy "read viewable %1$s" on public.%1$I
        for select to authenticated
        using (private.is_staff(organization_id) or private.can_view_version(course_version_id));
      create policy "owners write %1$s" on public.%1$I
        for all to authenticated
        using (private.is_owner(organization_id))
        with check (private.is_owner(organization_id));
    $f$, t);
  end loop;
end $$;

-- 🔒 Answer keys: staff only. Employees have no read path at all.
create policy "staff read answer keys" on public.quiz_answer_keys
  for select to authenticated using (private.is_staff(organization_id));
create policy "owners write answer keys" on public.quiz_answer_keys
  for all to authenticated
  using (private.is_owner(organization_id))
  with check (private.is_owner(organization_id));

create policy "read prerequisites of viewable courses" on public.course_prerequisites
  for select to authenticated using (private.can_view_course(course_id));
create policy "owners write prerequisites" on public.course_prerequisites
  for all to authenticated
  using (private.is_owner(organization_id)) with check (private.is_owner(organization_id));

create policy "staff read course targets" on public.course_targets
  for select to authenticated using (private.is_staff(organization_id));
create policy "owners write course targets" on public.course_targets
  for all to authenticated
  using (private.is_owner(organization_id)) with check (private.is_owner(organization_id));

-- ---------------------------------------------------------------------------
-- Training records
-- ---------------------------------------------------------------------------
create policy "read own or managed assignments" on public.assignments
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "staff create assignments" on public.assignments
  for insert to authenticated with check (
    private.can_manage_user(organization_id, user_id) and assigned_by = (select auth.uid())
  );
create policy "staff update assignments" on public.assignments
  for update to authenticated
  using (private.can_manage_user(organization_id, user_id))
  with check (private.can_manage_user(organization_id, user_id));
revoke update on public.assignments from authenticated;
grant update (due_on, cancelled_at, cancelled_by) on public.assignments to authenticated;

-- Progress & attempts: read-only for everyone; written by RPCs only.
create policy "read own or managed progress" on public.lesson_progress
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "read own or managed attempts" on public.quiz_attempts
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "read own or managed attempt answers" on public.quiz_attempt_answers
  for select to authenticated using (
    exists (
      select 1 from public.quiz_attempts a
      where a.id = attempt_id and private.can_view_user(a.organization_id, a.user_id)
    )
  );
revoke insert, update, delete on public.lesson_progress, public.quiz_attempts,
  public.quiz_attempt_answers from authenticated;

-- ---------------------------------------------------------------------------
-- Skills & certification
-- ---------------------------------------------------------------------------
create policy "members read skills" on public.skills
  for select to authenticated using (private.is_member(organization_id));
create policy "owners write skills" on public.skills
  for all to authenticated
  using (private.is_owner(organization_id)) with check (private.is_owner(organization_id));

create policy "members read checklist items" on public.skill_checklist_items
  for select to authenticated using (private.is_member(organization_id));
create policy "owners write checklist items" on public.skill_checklist_items
  for all to authenticated
  using (private.is_owner(organization_id)) with check (private.is_owner(organization_id));

create policy "read own or managed evaluations" on public.practical_evaluations
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "staff record evaluations" on public.practical_evaluations
  for insert to authenticated with check (
    private.can_manage_user(organization_id, user_id) and evaluator_id = (select auth.uid())
  );

create policy "read own or managed evaluation items" on public.evaluation_item_results
  for select to authenticated using (
    exists (
      select 1 from public.practical_evaluations e
      where e.id = evaluation_id and private.can_view_user(e.organization_id, e.user_id)
    )
  );
create policy "evaluator records items" on public.evaluation_item_results
  for insert to authenticated with check (
    exists (
      select 1 from public.practical_evaluations e
      where e.id = evaluation_id
        and e.evaluator_id = (select auth.uid())
        and private.can_manage_user(e.organization_id, e.user_id)
    )
  );

create policy "read own or managed certifications" on public.certifications
  for select to authenticated using (private.can_view_user(organization_id, user_id));
create policy "staff grant certifications" on public.certifications
  for insert to authenticated with check (
    private.can_manage_user(organization_id, user_id) and granted_by = (select auth.uid())
  );
create policy "staff revoke certifications" on public.certifications
  for update to authenticated
  using (private.can_manage_user(organization_id, user_id))
  with check (private.can_manage_user(organization_id, user_id) and revoked_by = (select auth.uid()));
