/** Pure course/progress helpers (no server imports, unit-testable). */

export type Localized = Record<string, string> | null;

export type CourseSummary = {
  courseId: string;
  versionId: string;
  title: Localized;
  description: Localized;
  isRequired: boolean;
  estimatedMinutes: number | null;
  coverUrl: string | null;
  totalLessons: number;
  completedLessons: number;
  dueOn: string | null;
  isAssigned: boolean;
  prerequisitesMet: boolean;
  lastActivityAt: string | null;
  nextLessonId: string | null;
};

export type CourseState = "locked" | "not_started" | "in_progress" | "completed";

export function courseState(c: CourseSummary): CourseState {
  if (c.totalLessons > 0 && c.completedLessons >= c.totalLessons) return "completed";
  if (!c.prerequisitesMet) return "locked";
  return c.completedLessons > 0 || c.lastActivityAt ? "in_progress" : "not_started";
}

export function isOverdue(c: CourseSummary, today = new Date()): boolean {
  if (!c.dueOn || courseState(c) === "completed") return false;
  return new Date(`${c.dueOn}T23:59:59`) < today;
}

/** Sort order for lists: overdue, assigned, required, then by due date. */
export function byPriority(a: CourseSummary, b: CourseSummary): number {
  const score = (c: CourseSummary) =>
    (isOverdue(c) ? 8 : 0) + (c.isAssigned ? 4 : 0) + (c.isRequired ? 2 : 0) + (c.prerequisitesMet ? 1 : 0);
  return score(b) - score(a) || (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999");
}

/** The single best "keep going" target for the dashboard. */
export function pickContinue(courses: CourseSummary[]): CourseSummary | null {
  const open = courses.filter((c) => c.nextLessonId && c.prerequisitesMet && courseState(c) !== "completed");
  const recent = open
    .filter((c) => c.lastActivityAt)
    .sort((a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""))[0];
  return recent ?? [...open].sort(byPriority)[0] ?? null;
}

