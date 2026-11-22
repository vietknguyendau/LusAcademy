-- =============================================================================
-- LU's Academy · 0800 Progress tracking (Phase 2)
--
--   record_lesson_progress()  video heartbeat → resume position + server-decided completion
--   complete_lesson()         text / checklist lessons
--   my_courses()              one row per course the caller can take, with progress
--
-- Completion is decided by the database, never by the browser. Watching a video
-- is tracked, but it is NOT proof of competency (that is the practical evaluation).
-- =============================================================================

-- Has the caller finished every lesson of any version of this course?
create or replace function private.course_completed(p_course uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.course_versions v
    where v.course_id = p_course
      and v.status in ('published', 'archived')
      and exists (select 1 from public.lessons l where l.course_version_id = v.id)
      and not exists (
        select 1 from public.lessons l
        where l.course_version_id = v.id
          and not exists (
            select 1 from public.lesson_progress lp
            where lp.lesson_id = l.id
              and lp.user_id = (select auth.uid())
              and lp.completed_at is not null
          )
      )
  );
$$;

create or replace function private.prerequisites_met(p_course uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.course_prerequisites p
    where p.course_id = p_course
      and not private.course_completed(p.prerequisite_course_id)
  );
$$;

-- Lessons the caller may study right now: published, meant for them, prerequisites done.
create or replace function private.can_study_lesson(p_lesson uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.lessons l
    join public.course_versions v on v.id = l.course_version_id
    where l.id = p_lesson
      and v.status = 'published'
      and private.is_member(v.organization_id)
      and private.can_view_course(v.course_id)
      and private.prerequisites_met(v.course_id)
  );
$$;

grant execute on function private.course_completed(uuid), private.prerequisites_met(uuid),
  private.can_study_lesson(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- record_lesson_progress — called every ~15 s while a video plays, and on pause.
--
-- Anti-skip: the furthest point watched can only advance as fast as real time
-- allows (2× playback speed + 20 s slack since the last heartbeat). Seeking
-- ahead does not count as watching.
-- ---------------------------------------------------------------------------
create or replace function public.record_lesson_progress(
  p_lesson_id        uuid,
  p_position_seconds numeric,
  p_duration_seconds numeric default null
)
returns table (max_position_seconds numeric, completed boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid       uuid := (select auth.uid());
  v_lesson    public.lessons;
  v_duration  numeric;
  v_row       public.lesson_progress;
  v_elapsed   numeric;
  v_pos       numeric;
  v_new_max   numeric;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not private.can_study_lesson(p_lesson_id) then
    raise exception 'lesson_not_available' using errcode = '42501';
  end if;

  select * into v_lesson from public.lessons where id = p_lesson_id;
  if v_lesson.kind <> 'video' then
    raise exception 'not_a_video_lesson' using errcode = '22023';
  end if;

  -- Trust the stored duration; fall back to the player's (bounded) value.
  select m.duration_seconds into v_duration from public.media_assets m where m.id = v_lesson.media_asset_id;
  v_duration := coalesce(v_duration, least(greatest(p_duration_seconds, 1), 4 * 3600));
  v_pos := least(greatest(coalesce(p_position_seconds, 0), 0), coalesce(v_duration, 4 * 3600));

  select * into v_row from public.lesson_progress
  where user_id = v_uid and lesson_id = p_lesson_id
  for update;

  if not found then
    insert into public.lesson_progress
      (organization_id, user_id, lesson_id, course_version_id, last_position_seconds, max_position_seconds)
    values
      (v_lesson.organization_id, v_uid, p_lesson_id, v_lesson.course_version_id, v_pos, least(v_pos, 20))
    returning * into v_row;
  else
    v_elapsed := extract(epoch from (now() - v_row.updated_at));
    v_new_max := greatest(v_row.max_position_seconds, least(v_pos, v_row.max_position_seconds + v_elapsed * 2 + 20));
    update public.lesson_progress
       set last_position_seconds = v_pos,
           max_position_seconds  = v_new_max
     where id = v_row.id
    returning * into v_row;
  end if;

  if v_row.completed_at is null
     and v_duration is not null
     and v_row.max_position_seconds >= v_duration * v_lesson.completion_threshold then
    update public.lesson_progress set completed_at = now() where id = v_row.id
    returning * into v_row;
  end if;

  return query select v_row.max_position_seconds, v_row.completed_at is not null;
end;
$$;

-- ---------------------------------------------------------------------------
-- complete_lesson — for reading and checklist lessons.
-- Videos complete by watching; quizzes complete by passing (Phase 3).
-- ---------------------------------------------------------------------------
create or replace function public.complete_lesson(p_lesson_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_lesson public.lessons;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not private.can_study_lesson(p_lesson_id) then
    raise exception 'lesson_not_available' using errcode = '42501';
  end if;
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if v_lesson.kind not in ('text', 'checklist') then
    raise exception 'lesson_completes_automatically' using errcode = '22023';
  end if;

  insert into public.lesson_progress
    (organization_id, user_id, lesson_id, course_version_id, completed_at)
  values
    (v_lesson.organization_id, v_uid, p_lesson_id, v_lesson.course_version_id, now())
  on conflict (user_id, lesson_id) do update
    set completed_at = coalesce(public.lesson_progress.completed_at, now());
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- my_courses — the employee catalog. SECURITY INVOKER: RLS decides what's visible.
-- ---------------------------------------------------------------------------
create or replace function public.my_courses()
returns table (
  course_id          uuid,
  version_id         uuid,
  title              jsonb,
  description        jsonb,
  category           text,
  is_required        boolean,
  estimated_minutes  int,
  cover_asset_id     uuid,
  total_lessons      int,
  completed_lessons  int,
  due_on             date,
  is_assigned        boolean,
  prerequisites_met  boolean,
  last_activity_at   timestamptz,
  next_lesson_id     uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  with v as (
    select cv.*, c.category, c.is_required, c.cover_asset_id
    from public.course_versions cv
    join public.courses c on c.id = cv.course_id
    where cv.status = 'published' and c.archived_at is null
  ),
  ordered as (
    select l.id, l.course_version_id,
           row_number() over (partition by l.course_version_id order by m.position, l.position) as seq
    from public.lessons l
    join public.modules m on m.id = l.module_id
    where l.course_version_id in (select id from v)
  ),
  progress as (
    select lp.lesson_id, lp.completed_at, lp.updated_at
    from public.lesson_progress lp
    where lp.user_id = (select auth.uid())
  )
  select
    v.course_id,
    v.id,
    v.title,
    v.description,
    v.category,
    v.is_required,
    v.estimated_minutes,
    v.cover_asset_id,
    (select count(*) from ordered o where o.course_version_id = v.id)::int,
    (select count(*) from ordered o join progress p on p.lesson_id = o.id
      where o.course_version_id = v.id and p.completed_at is not null)::int,
    a.due_on,
    a.id is not null,
    private.prerequisites_met(v.course_id),
    (select max(p.updated_at) from ordered o join progress p on p.lesson_id = o.id
      where o.course_version_id = v.id),
    (select o.id from ordered o left join progress p on p.lesson_id = o.id
      where o.course_version_id = v.id and p.completed_at is null
      order by o.seq limit 1)
  from v
  left join public.assignments a
    on a.course_id = v.course_id and a.user_id = (select auth.uid()) and a.cancelled_at is null;
$$;

revoke execute on function public.record_lesson_progress(uuid, numeric, numeric) from public, anon;
revoke execute on function public.complete_lesson(uuid) from public, anon;
revoke execute on function public.my_courses() from public, anon;
grant execute on function public.record_lesson_progress(uuid, numeric, numeric) to authenticated;
grant execute on function public.complete_lesson(uuid) to authenticated;
grant execute on function public.my_courses() to authenticated;
