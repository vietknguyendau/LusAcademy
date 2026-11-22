import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAdmin, asService, asUser, createAuthUser, expectDenied, onboard, pool } from "./helpers";

/**
 * Phase 2: progress tracking. Separate tenant from rls.test.ts so files stay independent.
 */
const ids = {} as Record<
  | "org" | "loc" | "otherLoc" | "owner" | "emp" | "outsider" | "course" | "prereqCourse"
  | "version" | "video" | "videoLesson" | "textLesson" | "checklistLesson" | "prereqLesson",
  string
>;

type CourseRow = {
  course_id: string;
  total_lessons: number;
  completed_lessons: number;
  prerequisites_met: boolean;
  next_lesson_id: string | null;
  is_assigned: boolean;
};

async function publishedCourse(title: string, lessons: { kind: string; media?: string }[]) {
  const o = ids.owner;
  const [c] = await asUser<{ id: string }>(o,
    "insert into public.courses (organization_id, created_by) values ($1, $2) returning id", [ids.org, o]);
  const [v] = await asUser<{ id: string }>(o,
    `insert into public.course_versions (organization_id, course_id, version, title, created_by)
     values ($1, $2, 1, jsonb_build_object('en', $3::text), $4) returning id`, [ids.org, c.id, title, o]);
  const [m] = await asUser<{ id: string }>(o,
    `insert into public.modules (organization_id, course_version_id, position, title)
     values ($1, $2, 0, '{"en":"Module"}') returning id`, [ids.org, v.id]);
  const lessonIds: string[] = [];
  for (const [i, l] of lessons.entries()) {
    const [row] = await asUser<{ id: string }>(o,
      `insert into public.lessons (organization_id, course_version_id, module_id, position, kind, title, media_asset_id, checklist)
       values ($1, $2, $3, $4, $5::public.lesson_kind, '{"en":"Lesson"}', $6, $7) returning id`,
      [ids.org, v.id, m.id, i, l.kind, l.media ?? null, l.kind === "checklist" ? '[{"label":{"en":"Item"}}]' : null]);
    lessonIds.push(row.id);
  }
  await asUser(o,
    `update public.course_versions set status = 'published', approved_by = $2, published_by = $2, published_at = now()
     where id = $1`, [v.id, o]);
  return { courseId: c.id, versionId: v.id, lessonIds };
}

beforeAll(async () => {
  const owner = await createAuthUser();
  const [org] = await asAdmin<{ organization_id: string; owner_invite_token: string }>(
    "select * from public.bootstrap_organization($1, $2, $3, $4, $5)",
    ["Progress Test Co", "progress-test", "Owner", owner.phone, ["Store 1", "Store 2"]]);
  ids.org = org.organization_id;
  await asService("select public.claim_invitation($1, $2)", [org.owner_invite_token, owner.phone]);
  await asUser(owner.id, "select * from public.accept_invitation($1)", [org.owner_invite_token]);
  ids.owner = owner.id;
  const locs = await asUser<{ id: string; name: string }>(ids.owner, "select id, name from public.locations where organization_id = $1", [ids.org]);
  ids.loc = locs.find((l) => l.name === "Store 1")!.id;
  ids.otherLoc = locs.find((l) => l.name === "Store 2")!.id;

  const [inv] = await asUser<{ token: string }>(ids.owner,
    "select token from public.create_invitation($1, 'Emp One', 'employee', null, 'es', $2::uuid[])", [ids.org, [ids.loc]]);
  ids.emp = await onboard(inv.token);

  // Someone from a different organization entirely.
  const outsiderOwner = await createAuthUser();
  const [other] = await asAdmin<{ owner_invite_token: string }>(
    "select * from public.bootstrap_organization('Elsewhere', 'elsewhere-p2', 'X', $1)", [outsiderOwner.phone]);
  await asService("select public.claim_invitation($1, $2)", [other.owner_invite_token, outsiderOwner.phone]);
  await asUser(outsiderOwner.id, "select * from public.accept_invitation($1)", [other.owner_invite_token]);
  ids.outsider = outsiderOwner.id;

  const [video] = await asUser<{ id: string }>(ids.owner,
    `insert into public.media_assets (organization_id, kind, storage_path, mime_type, duration_seconds, uploaded_by)
     values ($1::uuid, 'video', $1::text || '/' || gen_random_uuid() || '/v.mp4', 'video/mp4', 100, $2) returning id`,
    [ids.org, ids.owner]);
  ids.video = video.id;

  const prereq = await publishedCourse("Welcome", [{ kind: "text" }]);
  ids.prereqCourse = prereq.courseId;
  ids.prereqLesson = prereq.lessonIds[0];

  const main = await publishedCourse("Main", [{ kind: "video", media: ids.video }, { kind: "text" }, { kind: "checklist" }]);
  ids.course = main.courseId;
  ids.version = main.versionId;
  [ids.videoLesson, ids.textLesson, ids.checklistLesson] = main.lessonIds;
  await asUser(ids.owner,
    "insert into public.course_prerequisites (organization_id, course_id, prerequisite_course_id) values ($1, $2, $3)",
    [ids.org, ids.course, ids.prereqCourse]);
});

afterAll(async () => {
  await pool.end();
});

/** Pretend the last heartbeat happened `seconds` ago (bypasses the updated_at trigger). */
async function age(lessonId: string, userId: string, seconds: number) {
  const client = await pool.connect();
  try {
    await client.query("set session_replication_role = replica");
    await client.query(
      "update public.lesson_progress set updated_at = now() - make_interval(secs => $3) where lesson_id = $1 and user_id = $2",
      [lessonId, userId, seconds]);
  } finally {
    await client.query("set session_replication_role = origin");
    client.release();
  }
}

const courses = (uid: string) => asUser<CourseRow>(uid, "select * from public.my_courses()");
const progress = (uid: string, lesson: string, pos: number) =>
  asUser<{ max_position_seconds: string; completed: boolean }>(uid,
    "select * from public.record_lesson_progress($1, $2, 100)", [lesson, pos]);

describe("prerequisites", () => {
  it("locks a course until its prerequisite is complete", async () => {
    const before = await courses(ids.emp);
    expect(before.find((c) => c.course_id === ids.course)?.prerequisites_met).toBe(false);
    await expectDenied(progress(ids.emp, ids.videoLesson, 5), /lesson_not_available/);

    await asUser(ids.emp, "select public.complete_lesson($1)", [ids.prereqLesson]);
    const after = await courses(ids.emp);
    expect(after.find((c) => c.course_id === ids.prereqCourse)).toMatchObject({ total_lessons: 1, completed_lessons: 1 });
    expect(after.find((c) => c.course_id === ids.course)?.prerequisites_met).toBe(true);
  });
});

describe("video progress", () => {
  it("records a resume position but refuses to count skipped-ahead time", async () => {
    await progress(ids.emp, ids.videoLesson, 0);
    const [jump] = await progress(ids.emp, ids.videoLesson, 95); // seeks to the end immediately
    expect(Number(jump.max_position_seconds)).toBeLessThanOrEqual(21);
    expect(jump.completed).toBe(false);

    const [{ last_position_seconds }] = await asUser<{ last_position_seconds: string }>(ids.emp,
      "select last_position_seconds from public.lesson_progress where lesson_id = $1", [ids.videoLesson]);
    expect(Number(last_position_seconds)).toBe(95); // resume point is still saved
  });

  it("completes once enough real watching has happened (90% by default)", async () => {
    await age(ids.videoLesson, ids.emp, 60); // a minute of real time passes
    const [r] = await progress(ids.emp, ids.videoLesson, 95);
    expect(Number(r.max_position_seconds)).toBe(95);
    expect(r.completed).toBe(true);
  });

  it("never un-completes, and positions are clamped to the video length", async () => {
    await age(ids.videoLesson, ids.emp, 60);
    const [r] = await progress(ids.emp, ids.videoLesson, 99999);
    expect(Number(r.max_position_seconds)).toBeLessThanOrEqual(100);
    const [again] = await progress(ids.emp, ids.videoLesson, 0);
    expect(again.completed).toBe(true);
  });

  it("can't be used to mark a video complete directly", async () => {
    await expectDenied(asUser(ids.emp, "select public.complete_lesson($1)", [ids.videoLesson]), /completes_automatically/);
  });
});

describe("reading and checklist lessons", () => {
  it("complete on request, and my_courses reflects it", async () => {
    await asUser(ids.emp, "select public.complete_lesson($1)", [ids.textLesson]);
    let row = (await courses(ids.emp)).find((c) => c.course_id === ids.course)!;
    expect(row).toMatchObject({ total_lessons: 3, completed_lessons: 2, next_lesson_id: ids.checklistLesson });

    await asUser(ids.emp, "select public.complete_lesson($1)", [ids.checklistLesson]);
    row = (await courses(ids.emp)).find((c) => c.course_id === ids.course)!;
    expect(row).toMatchObject({ completed_lessons: 3, next_lesson_id: null });
  });
});

describe("isolation", () => {
  it("people outside the organization can't record progress on its lessons", async () => {
    await expectDenied(progress(ids.outsider, ids.videoLesson, 5), /lesson_not_available/);
    await expectDenied(asUser(ids.outsider, "select public.complete_lesson($1)", [ids.textLesson]), /lesson_not_available/);
    expect(await courses(ids.outsider)).toHaveLength(0);
  });

  it("employees only see their own progress", async () => {
    const rows = await asUser<{ user_id: string }>(ids.outsider, "select user_id from public.lesson_progress");
    expect(rows.map((r) => r.user_id)).not.toContain(ids.emp);
  });

  it("courses targeted at another location stay hidden", async () => {
    await asUser(ids.owner, "insert into public.course_targets (organization_id, course_id, location_id) values ($1, $2, $3)",
      [ids.org, ids.prereqCourse, ids.otherLoc]);
    const rows = await courses(ids.emp);
    expect(rows.map((r) => r.course_id)).not.toContain(ids.prereqCourse);
    // …but the completion they already earned still counts for prerequisites.
    expect(rows.find((c) => c.course_id === ids.course)?.prerequisites_met).toBe(true);
  });
});
