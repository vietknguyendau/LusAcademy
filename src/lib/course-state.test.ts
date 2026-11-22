import { describe, expect, it } from "vitest";
import { byPriority, courseState, isOverdue, pickContinue, type CourseSummary } from "./course-state";

const base: CourseSummary = {
  courseId: "c", versionId: "v", title: { en: "C" }, description: null, isRequired: true,
  estimatedMinutes: 10, coverUrl: null, totalLessons: 4, completedLessons: 0, dueOn: null,
  isAssigned: false, prerequisitesMet: true, lastActivityAt: null, nextLessonId: "l1",
};
const c = (over: Partial<CourseSummary>): CourseSummary => ({ ...base, ...over });

describe("courseState", () => {
  it("derives the four states", () => {
    expect(courseState(c({}))).toBe("not_started");
    expect(courseState(c({ completedLessons: 1 }))).toBe("in_progress");
    expect(courseState(c({ lastActivityAt: "2026-11-01T00:00:00Z" }))).toBe("in_progress");
    expect(courseState(c({ prerequisitesMet: false }))).toBe("locked");
    expect(courseState(c({ completedLessons: 4 }))).toBe("completed");
  });
  it("treats an empty course as not started", () => {
    expect(courseState(c({ totalLessons: 0 }))).toBe("not_started");
  });
});

describe("isOverdue", () => {
  const today = new Date("2026-11-22T12:00:00");
  it("is overdue only after the due date and only if unfinished", () => {
    expect(isOverdue(c({ dueOn: "2026-11-21" }), today)).toBe(true);
    expect(isOverdue(c({ dueOn: "2026-11-22" }), today)).toBe(false);
    expect(isOverdue(c({ dueOn: "2026-11-21", completedLessons: 4 }), today)).toBe(false);
    expect(isOverdue(c({}), today)).toBe(false);
  });
});

describe("pickContinue", () => {
  it("prefers the most recently touched unfinished course", () => {
    const a = c({ courseId: "a", lastActivityAt: "2026-11-01T00:00:00Z" });
    const b = c({ courseId: "b", lastActivityAt: "2026-11-20T00:00:00Z" });
    expect(pickContinue([a, b])?.courseId).toBe("b");
  });
  it("falls back to the highest-priority startable course", () => {
    const optional = c({ courseId: "opt", isRequired: false });
    const assigned = c({ courseId: "asg", isAssigned: true });
    const locked = c({ courseId: "lock", isAssigned: true, prerequisitesMet: false });
    expect(pickContinue([optional, locked, assigned])?.courseId).toBe("asg");
  });
  it("returns null when everything is done", () => {
    expect(pickContinue([c({ completedLessons: 4, nextLessonId: null })])).toBeNull();
  });
});

describe("byPriority", () => {
  it("puts assigned+required before optional", () => {
    const list = [c({ courseId: "opt", isRequired: false }), c({ courseId: "req", isAssigned: true })].sort(byPriority);
    expect(list[0].courseId).toBe("req");
  });
});
