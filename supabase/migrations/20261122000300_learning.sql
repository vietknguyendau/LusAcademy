-- =============================================================================
-- LU's Academy · 0300 Assignments, progress & quizzes
-- Employees never write these tables directly. Progress and quiz attempts are
-- recorded through security-definer RPCs (added in Phases 2–3) that validate
-- and grade on the server.
-- =============================================================================

create type public.question_kind as enum ('single', 'true_false', 'multi');
create type public.explanation_policy as enum ('never', 'after_submit', 'after_pass');

-- ---------------------------------------------------------------------------
-- Assignments
-- ---------------------------------------------------------------------------
create table public.assignments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  course_id        uuid not null,
  user_id          uuid not null,
  due_on           date,
  assigned_by      uuid not null references public.profiles (id) on delete restrict,
  cancelled_at     timestamptz,
  cancelled_by     uuid references public.profiles (id) on delete restrict,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (course_id, organization_id)
    references public.courses (id, organization_id) on delete restrict,
  foreign key (organization_id, user_id)
    references public.memberships (organization_id, user_id) on delete restrict,
  check ((cancelled_at is null) = (cancelled_by is null))
);
create unique index assignments_one_open
  on public.assignments (course_id, user_id) where cancelled_at is null;
create index assignments_user_idx on public.assignments (user_id);
create index assignments_org_due_idx on public.assignments (organization_id, due_on) where cancelled_at is null;

create trigger assignments_updated_at before update on public.assignments
  for each row execute function private.set_updated_at();
create trigger assignments_audit after insert or update on public.assignments
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------
-- Lesson progress (one row per user per lesson; lesson ids are version-specific)
-- ---------------------------------------------------------------------------
create table public.lesson_progress (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null,
  user_id               uuid not null references public.profiles (id) on delete restrict,
  lesson_id             uuid not null,
  course_version_id     uuid not null,
  last_position_seconds numeric(10, 2) not null default 0 check (last_position_seconds >= 0),
  max_position_seconds  numeric(10, 2) not null default 0 check (max_position_seconds >= 0),
  started_at            timestamptz not null default now(),
  completed_at          timestamptz,
  updated_at            timestamptz not null default now(),
  unique (user_id, lesson_id),
  foreign key (lesson_id, organization_id)
    references public.lessons (id, organization_id) on delete restrict,
  foreign key (course_version_id, organization_id)
    references public.course_versions (id, organization_id) on delete restrict
);
create index lesson_progress_org_idx on public.lesson_progress (organization_id, user_id);
create index lesson_progress_version_idx on public.lesson_progress (course_version_id);

create trigger lesson_progress_updated_at before update on public.lesson_progress
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Quizzes
-- ---------------------------------------------------------------------------
create table public.quizzes (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null,
  course_version_id   uuid not null,
  lesson_id           uuid not null unique,
  passing_score       int not null default 80 check (passing_score between 0 and 100),
  max_attempts        int check (max_attempts between 1 and 50),     -- null = unlimited
  shuffle_questions   boolean not null default true,
  show_explanations   public.explanation_policy not null default 'after_submit',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (id, organization_id),
  unique (id, course_version_id),
  foreign key (lesson_id, organization_id)
    references public.lessons (id, organization_id) on delete cascade,
  foreign key (course_version_id, organization_id)
    references public.course_versions (id, organization_id) on delete cascade
);

create table public.quiz_questions (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  course_version_id  uuid not null,
  quiz_id            uuid not null,
  position           int not null check (position >= 0),
  kind               public.question_kind not null,
  prompt             jsonb not null check (private.is_localized_text(prompt)),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (quiz_id, position) deferrable initially deferred,
  unique (id, organization_id),
  foreign key (quiz_id, course_version_id)
    references public.quizzes (id, course_version_id) on delete cascade
);
create index quiz_questions_quiz_idx on public.quiz_questions (quiz_id);

create table public.quiz_options (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  course_version_id  uuid not null,
  question_id        uuid not null references public.quiz_questions (id) on delete cascade,
  position           int not null check (position >= 0),
  label              jsonb not null check (private.is_localized_text(label)),
  created_at         timestamptz not null default now(),
  unique (question_id, position) deferrable initially deferred
);
create index quiz_options_question_idx on public.quiz_options (question_id);

-- 🔒 The answer key. Employees have NO policy on this table, so they can never
-- read it. Grading happens inside a security-definer function.
create table public.quiz_answer_keys (
  question_id        uuid primary key references public.quiz_questions (id) on delete cascade,
  organization_id    uuid not null,
  course_version_id  uuid not null,
  correct_option_ids uuid[] not null check (cardinality(correct_option_ids) >= 1),
  explanation        jsonb check (private.is_localized_text(explanation, false)),
  updated_at         timestamptz not null default now()
);

-- Every correct option must belong to its question; single/true-false need exactly one.
create or replace function private.validate_answer_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  q_kind public.question_kind;
begin
  select kind into q_kind from public.quiz_questions where id = new.question_id;
  if exists (
    select 1 from unnest(new.correct_option_ids) as c(option_id)
    where not exists (
      select 1 from public.quiz_options o
      where o.id = c.option_id and o.question_id = new.question_id
    )
  ) then
    raise exception 'Answer key references an option that is not part of this question' using errcode = '23514';
  end if;
  if q_kind in ('single', 'true_false') and cardinality(new.correct_option_ids) <> 1 then
    raise exception '% questions need exactly one correct option', q_kind using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger quiz_answer_keys_validate before insert or update on public.quiz_answer_keys
  for each row execute function private.validate_answer_key();

create trigger quizzes_frozen before insert or update or delete on public.quizzes
  for each row execute function private.guard_version_child();
create trigger quiz_questions_frozen before insert or update or delete on public.quiz_questions
  for each row execute function private.guard_version_child();
create trigger quiz_options_frozen before insert or update or delete on public.quiz_options
  for each row execute function private.guard_version_child();
create trigger quiz_answer_keys_frozen before insert or update or delete on public.quiz_answer_keys
  for each row execute function private.guard_version_child();
create trigger quiz_answer_keys_audit after insert or update or delete on public.quiz_answer_keys
  for each row execute function private.audit_row();

create trigger quizzes_updated_at before update on public.quizzes
  for each row execute function private.set_updated_at();
create trigger quiz_questions_updated_at before update on public.quiz_questions
  for each row execute function private.set_updated_at();
create trigger quiz_answer_keys_updated_at before update on public.quiz_answer_keys
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Quiz attempts (append-only history)
-- ---------------------------------------------------------------------------
create table public.quiz_attempts (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  quiz_id            uuid not null,
  course_version_id  uuid not null,
  user_id            uuid not null references public.profiles (id) on delete restrict,
  attempt_number     int not null check (attempt_number > 0),
  score              numeric(5, 2) not null check (score between 0 and 100),
  passed             boolean not null,
  locale             public.app_locale not null default 'en',
  submitted_at       timestamptz not null default now(),
  unique (quiz_id, user_id, attempt_number),
  foreign key (quiz_id, organization_id)
    references public.quizzes (id, organization_id) on delete restrict
);
create index quiz_attempts_user_idx on public.quiz_attempts (user_id, quiz_id);
create index quiz_attempts_org_idx on public.quiz_attempts (organization_id, submitted_at desc);

create table public.quiz_attempt_answers (
  attempt_id           uuid not null references public.quiz_attempts (id) on delete restrict,
  question_id          uuid not null references public.quiz_questions (id) on delete restrict,
  organization_id      uuid not null,
  selected_option_ids  uuid[] not null default '{}',
  is_correct           boolean not null,
  primary key (attempt_id, question_id)
);

create trigger quiz_attempts_append_only before update or delete on public.quiz_attempts
  for each row execute function private.forbid_mutation();
create trigger quiz_attempt_answers_append_only before update or delete on public.quiz_attempt_answers
  for each row execute function private.forbid_mutation();
