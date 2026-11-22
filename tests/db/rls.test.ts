import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asAdmin,
  asAnon,
  asService,
  asUser,
  createAuthUser,
  expectDenied,
  onboard,
  pool,
} from "./helpers";

/**
 * Security tests for the database layer. Each test acts as a real API role.
 * Cast:
 *   LU's  (org A): owner, Nicollet manager, Nicollet employee, Northeast employee
 *   Other (org B): owner, employee — must never see anything from org A.
 */
const ids = {} as Record<
  | "orgA" | "orgB" | "nicollet" | "northeast" | "locB"
  | "ownerA" | "managerNic" | "empNic" | "empNE" | "ownerB" | "empB"
  | "course" | "draftCourse" | "version" | "draftVersion" | "lesson" | "video" | "quiz" | "question"
  | "optRight" | "optWrong" | "skill" | "item",
  string
>;

async function invite(asId: string, org: string, name: string, role: string, locations: string[]) {
  const [row] = await asUser<{ token: string }>(
    asId,
    "select token from public.create_invitation($1, $2, $3::public.app_role, null, 'en', $4::uuid[])",
    [org, name, role, locations],
  );
  return row.token;
}

beforeAll(async () => {
  // --- Org A via the real bootstrap → claim → accept flow -------------------
  const ownerUser = await createAuthUser();
  const [a] = await asAdmin<{ organization_id: string; owner_invite_token: string }>(
    "select * from public.bootstrap_organization($1, $2, $3, $4, $5)",
    ["LU's Sandwiches", "lus", "Quang", ownerUser.phone, ["Nicollet", "Northeast"]],
  );
  ids.orgA = a.organization_id;
  await asService("select public.claim_invitation($1, $2)", [a.owner_invite_token, ownerUser.phone]);
  await asUser(ownerUser.id, "select * from public.accept_invitation($1)", [a.owner_invite_token]);
  ids.ownerA = ownerUser.id;

  const locs = await asUser<{ id: string; name: string }>(ids.ownerA, "select id, name from public.locations");
  ids.nicollet = locs.find((l) => l.name === "Nicollet")!.id;
  ids.northeast = locs.find((l) => l.name === "Northeast")!.id;

  ids.managerNic = await onboard(await invite(ids.ownerA, ids.orgA, "Mai Manager", "manager", [ids.nicollet]));
  ids.empNic = await onboard(await invite(ids.managerNic, ids.orgA, "Alex Nguyen", "employee", [ids.nicollet]));
  ids.empNE = await onboard(await invite(ids.ownerA, ids.orgA, "Sam Tran", "employee", [ids.northeast]));

  // --- Org B ----------------------------------------------------------------
  const ownerBUser = await createAuthUser();
  const [b] = await asAdmin<{ organization_id: string; owner_invite_token: string }>(
    "select * from public.bootstrap_organization($1, $2, $3, $4, $5)",
    ["Other Deli", "other-deli", "Pat", ownerBUser.phone, ["Main"]],
  );
  ids.orgB = b.organization_id;
  await asService("select public.claim_invitation($1, $2)", [b.owner_invite_token, ownerBUser.phone]);
  await asUser(ownerBUser.id, "select * from public.accept_invitation($1)", [b.owner_invite_token]);
  ids.ownerB = ownerBUser.id;
  const [locB] = await asUser<{ id: string }>(ids.ownerB, "select id from public.locations");
  ids.locB = locB.id;
  ids.empB = await onboard(await invite(ids.ownerB, ids.orgB, "Jo B", "employee", [ids.locB]));

  // --- Curriculum in org A (authored by the owner, through RLS) ---------------
  const o = ids.ownerA;
  ids.video = (await asUser<{ id: string }>(o,
    `insert into public.media_assets (organization_id, kind, storage_path, mime_type, uploaded_by)
     values ($1::uuid, 'video', $1::text || '/' || gen_random_uuid() || '/banh-mi.mp4', 'video/mp4', $2) returning id`,
    [ids.orgA, o]))[0].id;
  await asUser(o, "update public.media_assets set storage_path = $1 where id = $2",
    [`${ids.orgA}/${ids.video}/banh-mi.mp4`, ids.video]);

  ids.course = (await asUser<{ id: string }>(o,
    "insert into public.courses (organization_id, category, created_by) values ($1, 'prep', $2) returning id",
    [ids.orgA, o]))[0].id;
  ids.version = (await asUser<{ id: string }>(o,
    `insert into public.course_versions (organization_id, course_id, version, title, created_by)
     values ($1, $2, 1, '{"en":"Bánh Mì Preparation","vi":"Chuẩn bị bánh mì"}', $3) returning id`,
    [ids.orgA, ids.course, o]))[0].id;
  const [mod] = await asUser<{ id: string }>(o,
    `insert into public.modules (organization_id, course_version_id, position, title)
     values ($1, $2, 0, '{"en":"Assembly"}') returning id`, [ids.orgA, ids.version]);
  ids.lesson = (await asUser<{ id: string }>(o,
    `insert into public.lessons (organization_id, course_version_id, module_id, position, kind, title, media_asset_id)
     values ($1, $2, $3, 0, 'video', '{"en":"Build the sandwich"}', $4) returning id`,
    [ids.orgA, ids.version, mod.id, ids.video]))[0].id;
  const [quizLesson] = await asUser<{ id: string }>(o,
    `insert into public.lessons (organization_id, course_version_id, module_id, position, kind, title)
     values ($1, $2, $3, 1, 'quiz', '{"en":"Check your knowledge"}') returning id`,
    [ids.orgA, ids.version, mod.id]);
  ids.quiz = (await asUser<{ id: string }>(o,
    `insert into public.quizzes (organization_id, course_version_id, lesson_id) values ($1, $2, $3) returning id`,
    [ids.orgA, ids.version, quizLesson.id]))[0].id;
  ids.question = (await asUser<{ id: string }>(o,
    `insert into public.quiz_questions (organization_id, course_version_id, quiz_id, position, kind, prompt)
     values ($1, $2, $3, 0, 'single', '{"en":"Example question"}') returning id`,
    [ids.orgA, ids.version, ids.quiz]))[0].id;
  const opts = await asUser<{ id: string; position: number }>(o,
    `insert into public.quiz_options (organization_id, course_version_id, question_id, position, label)
     values ($1, $2, $3, 0, '{"en":"Right"}'), ($1, $2, $3, 1, '{"en":"Wrong"}') returning id, position`,
    [ids.orgA, ids.version, ids.question]);
  ids.optRight = opts.find((x) => x.position === 0)!.id;
  ids.optWrong = opts.find((x) => x.position === 1)!.id;
  await asUser(o,
    `insert into public.quiz_answer_keys (question_id, organization_id, course_version_id, correct_option_ids)
     values ($1, $2, $3, array[$4]::uuid[])`, [ids.question, ids.orgA, ids.version, ids.optRight]);
  await asUser(o,
    `update public.course_versions set status = 'published', approved_by = $2, published_by = $2, published_at = now()
     where id = $1`, [ids.version, o]);

  // A draft-only course employees must not see.
  ids.draftCourse = (await asUser<{ id: string }>(o,
    "insert into public.courses (organization_id, created_by) values ($1, $2) returning id", [ids.orgA, o]))[0].id;
  ids.draftVersion = (await asUser<{ id: string }>(o,
    `insert into public.course_versions (organization_id, course_id, version, title, created_by)
     values ($1, $2, 1, '{"en":"Secret draft"}', $3) returning id`, [ids.orgA, ids.draftCourse, o]))[0].id;

  // The course is only for Nicollet.
  await asUser(o, "insert into public.course_targets (organization_id, course_id, location_id) values ($1, $2, $3)",
    [ids.orgA, ids.course, ids.nicollet]);

  // Storage object for the video.
  await asAdmin("insert into storage.objects (bucket_id, name) values ('media', $1)",
    [`${ids.orgA}/${ids.video}/banh-mi.mp4`]);

  ids.skill = (await asUser<{ id: string }>(o,
    `insert into public.skills (organization_id, name, course_id) values ($1, '{"en":"Bánh Mì Assembly"}', $2) returning id`,
    [ids.orgA, ids.course]))[0].id;
  ids.item = (await asUser<{ id: string }>(o,
    `insert into public.skill_checklist_items (organization_id, skill_id, position, label, is_critical)
     values ($1, $2, 0, '{"en":"Follows approved portioning"}', true) returning id`, [ids.orgA, ids.skill]))[0].id;
});

afterAll(async () => {
  await pool.end();
});

describe("invitations", () => {
  it("created the expected memberships and roles", async () => {
    const rows = await asUser<{ role: string }>(ids.ownerA,
      "select role from public.memberships where organization_id = $1 order by role", [ids.orgA]);
    expect(rows.map((r) => r.role).sort()).toEqual(["employee", "employee", "manager", "owner"]);
  });

  it("lets a signed-out visitor preview a valid invite, but never the token hash", async () => {
    const token = await invite(ids.ownerA, ids.orgA, "Preview Person", "employee", [ids.nicollet]);
    const [p] = await asAnon<{ organization_name: string; status: string; first_name: string }>(
      "select * from public.get_invitation_preview($1)", [token]);
    expect(p).toMatchObject({ organization_name: "LU's Sandwiches", status: "valid", first_name: "Preview" });
    await expectDenied(asUser(ids.ownerA, "select token_hash from public.invitations"), /permission denied/);
  });

  it("binds an invite to the first phone that claims it", async () => {
    const token = await invite(ids.ownerA, ids.orgA, "Claim Test", "employee", [ids.nicollet]);
    const first = await createAuthUser();
    const thief = await createAuthUser();
    await asService("select public.claim_invitation($1, $2)", [token, first.phone]);
    await expectDenied(asService("select public.claim_invitation($1, $2)", [token, thief.phone]), /already_claimed/);
    await expectDenied(asUser(thief.id, "select * from public.accept_invitation($1)", [token]), /phone_mismatch/);
    await asUser(first.id, "select * from public.accept_invitation($1)", [token]);
  });

  it("cannot be used twice", async () => {
    const token = await invite(ids.ownerA, ids.orgA, "Once Only", "employee", [ids.nicollet]);
    const user = await createAuthUser();
    await asService("select public.claim_invitation($1, $2)", [token, user.phone]);
    await asUser(user.id, "select * from public.accept_invitation($1)", [token]);
    await expectDenied(asUser(user.id, "select * from public.accept_invitation($1)", [token]), /invitation_used/);
  });

  it("blocks claim_invitation from the browser (service role only)", async () => {
    const token = await invite(ids.ownerA, ids.orgA, "No Browser", "employee", [ids.nicollet]);
    const user = await createAuthUser();
    await expectDenied(asUser(user.id, "select public.claim_invitation($1, $2)", [token, user.phone]), /permission denied/);
    await expectDenied(asAnon("select public.claim_invitation($1, $2)", [token, user.phone]), /permission denied/);
  });

  it("stops managers from inviting managers/owners or into locations they don't run", async () => {
    await expectDenied(invite(ids.managerNic, ids.orgA, "X", "manager", [ids.nicollet]), /only invite employees/);
    await expectDenied(invite(ids.managerNic, ids.orgA, "X", "owner", []), /only invite employees/);
    await expectDenied(invite(ids.managerNic, ids.orgA, "X", "employee", [ids.northeast]), /not available/);
  });

  it("stops employees and other organizations from inviting", async () => {
    await expectDenied(invite(ids.empNic, ids.orgA, "X", "employee", [ids.nicollet]), /Not allowed/);
    await expectDenied(invite(ids.ownerB, ids.orgA, "X", "employee", [ids.nicollet]), /Not allowed/);
    await expectDenied(invite(ids.ownerA, ids.orgA, "X", "employee", [ids.locB]), /not available/);
  });
});

describe("signed-out visitors", () => {
  it("cannot read any table", async () => {
    for (const t of ["organizations", "profiles", "memberships", "courses", "certifications", "quiz_answer_keys"]) {
      await expectDenied(asAnon(`select * from public.${t}`), /permission denied/);
    }
  });
});

describe("tenant isolation", () => {
  it("org B's owner sees nothing from org A", async () => {
    for (const t of ["locations", "memberships", "courses", "course_versions", "lessons", "media_assets", "skills", "audit_logs"]) {
      const rows = await asUser<{ organization_id: string }>(ids.ownerB, `select organization_id from public.${t}`);
      expect(rows.every((r) => r.organization_id === ids.orgB), t).toBe(true);
    }
    const profiles = await asUser<{ id: string }>(ids.ownerB, "select id from public.profiles");
    expect(profiles.map((p) => p.id)).not.toContain(ids.empNic);
  });

  it("org B's owner cannot write into org A", async () => {
    await expectDenied(asUser(ids.ownerB,
      "insert into public.courses (organization_id, created_by) values ($1, $2)", [ids.orgA, ids.ownerB]),
      /row-level security/);
    const updated = await asUser(ids.ownerB, "update public.locations set name = 'Hacked' where id = $1 returning id", [ids.nicollet]);
    expect(updated).toHaveLength(0);
  });
});

describe("employee privacy", () => {
  it("an employee sees only their own profile and membership", async () => {
    const profiles = await asUser<{ id: string }>(ids.empNic, "select id from public.profiles");
    expect(profiles.map((p) => p.id)).toEqual([ids.empNic]);
    const members = await asUser<{ user_id: string }>(ids.empNic, "select user_id from public.memberships");
    expect(members.map((m) => m.user_id)).toEqual([ids.empNic]);
  });

  it("an employee cannot promote themselves or edit protected profile fields", async () => {
    // No UPDATE policy applies to employees, so the statement matches zero rows.
    const promoted = await asUser(ids.empNic,
      "update public.memberships set role = 'owner' where user_id = $1 returning id", [ids.empNic]);
    expect(promoted).toHaveLength(0);
    const [me] = await asUser<{ role: string }>(ids.empNic, "select role from public.memberships");
    expect(me.role).toBe("employee");
    await expectDenied(asUser(ids.empNic, "update public.memberships set organization_id = $1", [ids.orgB]),
      /permission denied/);
    await expectDenied(asUser(ids.empNic, "update public.profiles set id = gen_random_uuid() where id = $1", [ids.empNic]),
      /permission denied/);
    const [p] = await asUser<{ full_name: string }>(ids.empNic,
      "update public.profiles set full_name = 'Alex N.', preferred_locale = 'vi' where id = $1 returning full_name", [ids.empNic]);
    expect(p.full_name).toBe("Alex N.");
  });

  it("employees cannot write progress or quiz attempts directly", async () => {
    await expectDenied(asUser(ids.empNic,
      `insert into public.lesson_progress (organization_id, user_id, lesson_id, course_version_id, completed_at)
       values ($1, $2, $3, $4, now())`, [ids.orgA, ids.empNic, ids.lesson, ids.version]), /permission denied/);
    await expectDenied(asUser(ids.empNic,
      `insert into public.quiz_attempts (organization_id, quiz_id, course_version_id, user_id, attempt_number, score, passed)
       values ($1, $2, $3, $4, 1, 100, true)`, [ids.orgA, ids.quiz, ids.version, ids.empNic]), /permission denied/);
  });
});

describe("manager scope", () => {
  it("a manager sees employees at their location only", async () => {
    const rows = await asUser<{ user_id: string }>(ids.managerNic, "select user_id from public.memberships");
    const seen = rows.map((r) => r.user_id);
    expect(seen).toContain(ids.empNic);
    expect(seen).toContain(ids.managerNic);
    expect(seen).not.toContain(ids.empNE);
    expect(seen).not.toContain(ids.ownerA);
  });
});

describe("curriculum", () => {
  it("employees see published courses meant for them, never drafts", async () => {
    const nic = await asUser<{ id: string }>(ids.empNic, "select id from public.course_versions");
    expect(nic.map((v) => v.id)).toEqual([ids.version]);
    const ne = await asUser<{ id: string }>(ids.empNE, "select id from public.course_versions");
    expect(ne).toHaveLength(0); // course targets Nicollet only
  });

  it("assigning a course makes it visible regardless of targeting", async () => {
    await asUser(ids.ownerA,
      "insert into public.assignments (organization_id, course_id, user_id, assigned_by) values ($1, $2, $3, $4)",
      [ids.orgA, ids.course, ids.empNE, ids.ownerA]);
    const ne = await asUser<{ id: string }>(ids.empNE, "select id from public.course_versions");
    expect(ne.map((v) => v.id)).toEqual([ids.version]);
  });

  it("answer keys are invisible to employees but present for staff", async () => {
    expect(await asUser(ids.empNic, "select * from public.quiz_answer_keys")).toHaveLength(0);
    expect(await asUser(ids.managerNic, "select * from public.quiz_answer_keys")).toHaveLength(1);
    // Employees can still read the questions and options.
    expect(await asUser(ids.empNic, "select id from public.quiz_options")).toHaveLength(2);
  });

  it("published content is frozen, even for the owner", async () => {
    await expectDenied(asUser(ids.ownerA, `update public.lessons set title = '{"en":"Changed"}' where id = $1`, [ids.lesson]),
      /cannot be edited/);
    await expectDenied(asUser(ids.ownerA, `update public.course_versions set title = '{"en":"Changed"}' where id = $1`, [ids.version]),
      /only be archived/);
    await expectDenied(asUser(ids.ownerA, `update public.quiz_answer_keys set correct_option_ids = array[$2]::uuid[] where question_id = $1`,
      [ids.question, ids.optWrong]), /cannot be edited/);
  });

  it("publishing requires management approval", async () => {
    await expectDenied(asUser(ids.ownerA,
      "update public.course_versions set status = 'published', published_by = $2, published_at = now() where id = $1",
      [ids.draftVersion, ids.ownerA]), /check constraint/);
  });

  it("managers cannot author curriculum", async () => {
    await expectDenied(asUser(ids.managerNic,
      "insert into public.courses (organization_id, created_by) values ($1, $2)", [ids.orgA, ids.managerNic]),
      /row-level security/);
  });
});

describe("protected media", () => {
  const object = () => `${ids.orgA}/${ids.video}/banh-mi.mp4`;
  it("an employee can read a video used by a course meant for them", async () => {
    expect(await asUser(ids.empNic, "select name from storage.objects where name = $1", [object()])).toHaveLength(1);
  });
  it("other employees and other orgs cannot", async () => {
    expect(await asUser(ids.empB, "select name from storage.objects where name = $1", [object()])).toHaveLength(0);
    expect(await asUser(ids.ownerB, "select name from storage.objects where name = $1", [object()])).toHaveLength(0);
  });
  it("only owners can upload into their org's folder", async () => {
    await expectDenied(asUser(ids.empNic, "insert into storage.objects (bucket_id, name) values ('media', $1)",
      [`${ids.orgA}/x/evil.mp4`]), /row-level security/);
    await expectDenied(asUser(ids.ownerB, "insert into storage.objects (bucket_id, name) values ('media', $1)",
      [`${ids.orgA}/x/evil.mp4`]), /row-level security/);
  });
});

describe("skills & certification", () => {
  async function evaluate(evaluator: string, employee: string, outcome: "approved" | "needs_practice") {
    const [e] = await asUser<{ id: string }>(evaluator,
      `insert into public.practical_evaluations (organization_id, skill_id, user_id, evaluator_id, outcome, coaching_notes)
       values ($1, $2, $3, $4, $5, 'notes') returning id`, [ids.orgA, ids.skill, employee, evaluator, outcome]);
    return e.id;
  }

  it("employees cannot evaluate or certify themselves", async () => {
    await expectDenied(evaluate(ids.empNic, ids.empNic, "approved"));
    await expectDenied(asUser(ids.empNic,
      `insert into public.certifications (organization_id, skill_id, user_id, evaluation_id, granted_by)
       values ($1, $2, $3, gen_random_uuid(), $3)`, [ids.orgA, ids.skill, ids.empNic]));
  });

  it("a manager cannot evaluate employees outside their location", async () => {
    await expectDenied(evaluate(ids.managerNic, ids.empNE, "approved"), /row-level security/);
  });

  it("certification requires an approved evaluation", async () => {
    const practice = await evaluate(ids.managerNic, ids.empNic, "needs_practice");
    await expectDenied(asUser(ids.managerNic,
      `insert into public.certifications (organization_id, skill_id, user_id, evaluation_id, granted_by)
       values ($1, $2, $3, $4, $5)`, [ids.orgA, ids.skill, ids.empNic, practice, ids.managerNic]), /approved evaluation/);
  });

  it("the full approval path works and the employee can see their certification", async () => {
    const approved = await evaluate(ids.managerNic, ids.empNic, "approved");
    await asUser(ids.managerNic,
      `insert into public.evaluation_item_results (evaluation_id, checklist_item_id, organization_id, label_snapshot, passed)
       values ($1, $2, $3, '{"en":"Follows approved portioning"}', true)`, [approved, ids.item, ids.orgA]);
    await asUser(ids.managerNic,
      `insert into public.certifications (organization_id, skill_id, user_id, evaluation_id, granted_by)
       values ($1, $2, $3, $4, $5)`, [ids.orgA, ids.skill, ids.empNic, approved, ids.managerNic]);
    expect(await asUser(ids.empNic, "select id from public.certifications")).toHaveLength(1);
    expect(await asUser(ids.empNE, "select id from public.certifications")).toHaveLength(0);
  });

  it("evaluation history is append-only", async () => {
    // No UPDATE/DELETE policies exist, so API users change nothing…
    expect(await asUser(ids.managerNic, "update public.practical_evaluations set outcome = 'approved' returning id")).toHaveLength(0);
    expect(await asUser(ids.ownerA, "delete from public.practical_evaluations returning id")).toHaveLength(0);
    // …and the trigger stops even database admins.
    await expectDenied(asAdmin("update public.practical_evaluations set outcome = 'approved'"), /append-only/);
    await expectDenied(asAdmin("delete from public.audit_logs"), /append-only/);
  });

  it("certifications can be revoked but not rewritten or deleted", async () => {
    await expectDenied(asUser(ids.ownerA, "update public.certifications set user_id = $1", [ids.empNE]));
    await expectDenied(asAdmin("delete from public.certifications"), /cannot be deleted/);
    const rows = await asUser(ids.ownerA,
      "update public.certifications set revoked_at = now(), revoked_by = $1, revoke_reason = 'test' where user_id = $2 returning id",
      [ids.ownerA, ids.empNic]);
    expect(rows).toHaveLength(1);
  });
});

describe("audit log", () => {
  it("records privileged actions, readable by owners only", async () => {
    const owner = await asUser<{ entity_table: string }>(ids.ownerA,
      "select distinct entity_table from public.audit_logs");
    const tables = owner.map((r) => r.entity_table);
    expect(tables).toEqual(expect.arrayContaining(["memberships", "invitations", "certifications", "practical_evaluations"]));
    expect(await asUser(ids.managerNic, "select id from public.audit_logs")).toHaveLength(0);
    expect(await asUser(ids.empNic, "select id from public.audit_logs")).toHaveLength(0);
  });

  it("never stores invitation token hashes", async () => {
    const rows = await asAdmin<{ n: string }>(
      "select count(*)::text as n from public.audit_logs where after ? 'token_hash' or before ? 'token_hash'");
    expect(rows[0].n).toBe("0");
  });

  it("keeps at least one owner", async () => {
    await expectDenied(asAdmin("update public.memberships set role = 'manager' where user_id = $1", [ids.ownerA]),
      /at least one active owner/);
  });
});
