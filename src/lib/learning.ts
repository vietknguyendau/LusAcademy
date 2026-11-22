import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Data access for the employee learning experience. Every query runs as the
 * signed-in user, so Row Level Security decides what comes back.
 */

import { type CourseSummary, type Localized } from "@/lib/course-state";
export * from "@/lib/course-state";

const SIGNED_URL_SECONDS = 2 * 60 * 60;

/** Short-lived URLs for private media. Storage RLS checks the viewer's access. */
async function signedUrls(assetIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const ids = [...new Set(assetIds.filter(Boolean))];
  if (ids.length === 0) return result;
  const supabase = await createClient();
  const { data: assets } = await supabase.from("media_assets").select("id, storage_path").in("id", ids);
  if (!assets?.length) return result;
  const { data: signed } = await supabase.storage
    .from("media")
    .createSignedUrls(assets.map((a) => a.storage_path), SIGNED_URL_SECONDS);
  for (const a of assets) {
    const url = signed?.find((s) => s.path === a.storage_path)?.signedUrl;
    if (url) result.set(a.id, url);
  }
  return result;
}

export const getMyCourses = cache(async (): Promise<CourseSummary[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_courses");
  if (error) throw new Error(`my_courses failed: ${error.message}`);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const covers = await signedUrls(rows.map((r) => r.cover_asset_id as string));

  return rows.map((r) => ({
    courseId: r.course_id as string,
    versionId: r.version_id as string,
    title: r.title as Localized,
    description: r.description as Localized,
    isRequired: r.is_required as boolean,
    estimatedMinutes: (r.estimated_minutes as number | null) ?? null,
    coverUrl: covers.get(r.cover_asset_id as string) ?? null,
    totalLessons: r.total_lessons as number,
    completedLessons: r.completed_lessons as number,
    dueOn: (r.due_on as string | null) ?? null,
    isAssigned: r.is_assigned as boolean,
    prerequisitesMet: r.prerequisites_met as boolean,
    lastActivityAt: (r.last_activity_at as string | null) ?? null,
    nextLessonId: (r.next_lesson_id as string | null) ?? null,
  }));
});

export type LessonListItem = {
  id: string;
  moduleId: string;
  position: number;
  kind: "video" | "text" | "checklist" | "quiz";
  title: Localized;
  estimatedMinutes: number | null;
  completed: boolean;
};

export type CourseOutline = {
  versionId: string;
  courseId: string;
  title: Localized;
  description: Localized;
  estimatedMinutes: number | null;
  modules: { id: string; title: Localized; lessons: LessonListItem[] }[];
  lessons: LessonListItem[]; // flattened, in study order
};

/** Published outline of a course plus the caller's per-lesson completion. */
export const getCourseOutline = cache(async (courseId: string, userId: string): Promise<CourseOutline | null> => {
  const supabase = await createClient();
  const { data: version } = await supabase
    .from("course_versions")
    .select("id, course_id, title, description, estimated_minutes")
    .eq("course_id", courseId)
    .eq("status", "published")
    .maybeSingle();
  if (!version) return null;

  const [{ data: modules }, { data: lessons }, { data: progress }] = await Promise.all([
    supabase.from("modules").select("id, position, title").eq("course_version_id", version.id).order("position"),
    supabase
      .from("lessons")
      .select("id, module_id, position, kind, title, estimated_minutes")
      .eq("course_version_id", version.id)
      .order("position"),
    supabase
      .from("lesson_progress")
      .select("lesson_id, completed_at")
      .eq("course_version_id", version.id)
      .eq("user_id", userId),
  ]);

  const done = new Set((progress ?? []).filter((p) => p.completed_at).map((p) => p.lesson_id));
  const outlineModules = (modules ?? []).map((m) => ({
    id: m.id as string,
    title: m.title as Localized,
    lessons: (lessons ?? [])
      .filter((l) => l.module_id === m.id)
      .map((l) => ({
        id: l.id as string,
        moduleId: l.module_id as string,
        position: l.position as number,
        kind: l.kind as LessonListItem["kind"],
        title: l.title as Localized,
        estimatedMinutes: (l.estimated_minutes as number | null) ?? null,
        completed: done.has(l.id),
      })),
  }));

  return {
    versionId: version.id,
    courseId: version.course_id,
    title: version.title as Localized,
    description: version.description as Localized,
    estimatedMinutes: version.estimated_minutes ?? null,
    modules: outlineModules,
    lessons: outlineModules.flatMap((m) => m.lessons),
  };
});

export type LessonDetail = {
  id: string;
  courseId: string;
  versionId: string;
  kind: LessonListItem["kind"];
  title: Localized;
  body: Localized;
  checklist: { label: Localized }[];
  video: {
    url: string;
    posterUrl: string | null;
    captions: { locale: string; url: string }[];
  } | null;
  lastPositionSeconds: number;
  completed: boolean;
};

export const getLesson = cache(async (lessonId: string, userId: string): Promise<LessonDetail | null> => {
  const supabase = await createClient();
  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, course_version_id, kind, title, body, checklist, media_asset_id")
    .eq("id", lessonId)
    .maybeSingle();
  if (!lesson) return null;

  const { data: version } = await supabase
    .from("course_versions")
    .select("id, course_id, status")
    .eq("id", lesson.course_version_id)
    .maybeSingle();
  if (!version || version.status !== "published") return null; // drafts are previewed in the builder (Phase 5)

  const { data: progress } = await supabase
    .from("lesson_progress")
    .select("last_position_seconds, completed_at")
    .eq("lesson_id", lessonId)
    .eq("user_id", userId)
    .maybeSingle();

  let video: LessonDetail["video"] = null;
  if (lesson.kind === "video" && lesson.media_asset_id) {
    const { data: related } = await supabase
      .from("media_assets")
      .select("id, kind, locale")
      .eq("parent_asset_id", lesson.media_asset_id);
    const captions = (related ?? []).filter((r) => r.kind === "captions");
    const poster = (related ?? []).find((r) => r.kind === "image");
    const urls = await signedUrls([lesson.media_asset_id, poster?.id, ...captions.map((c) => c.id)].filter(Boolean) as string[]);
    const url = urls.get(lesson.media_asset_id);
    if (url) {
      video = {
        url,
        posterUrl: poster ? urls.get(poster.id) ?? null : null,
        captions: captions
          .map((c) => ({ locale: c.locale as string, url: urls.get(c.id) ?? "" }))
          .filter((c) => c.url),
      };
    }
  }

  return {
    id: lesson.id,
    courseId: version.course_id,
    versionId: version.id,
    kind: lesson.kind,
    title: lesson.title as Localized,
    body: lesson.body as Localized,
    checklist: Array.isArray(lesson.checklist) ? (lesson.checklist as { label: Localized }[]) : [],
    video,
    lastPositionSeconds: Number(progress?.last_position_seconds ?? 0),
    completed: Boolean(progress?.completed_at),
  };
});

/** The caller's active certifications (granted in Phase 3 by a manager). */
export async function getMyCertifications(userId: string) {
  const supabase = await createClient();
  const { data: certs } = await supabase
    .from("certifications")
    .select("id, skill_id, granted_at, expires_at")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("granted_at", { ascending: false });
  if (!certs?.length) return [];
  const { data: skills } = await supabase
    .from("skills")
    .select("id, name")
    .in("id", certs.map((c) => c.skill_id));
  return certs.map((c) => ({
    id: c.id as string,
    grantedAt: c.granted_at as string,
    expiresAt: (c.expires_at as string | null) ?? null,
    name: (skills?.find((s) => s.id === c.skill_id)?.name ?? null) as Localized,
  }));
}
