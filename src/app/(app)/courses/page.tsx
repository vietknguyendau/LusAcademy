import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { CourseCard } from "@/components/learning/course-card";
import { requireMember } from "@/lib/auth";
import { byPriority, getMyCourses } from "@/lib/learning";

export const metadata: Metadata = { title: "Courses" };

export default async function CoursesPage() {
  await requireMember();
  const t = await getTranslations("courses");
  const courses = (await getMyCourses()).sort(byPriority);
  const required = courses.filter((c) => c.isRequired || c.isAssigned);
  const optional = courses.filter((c) => !c.isRequired && !c.isAssigned);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-navy-900">{t("title")}</h1>
      {courses.length === 0 && <Card className="text-ink-muted">{t("empty")}</Card>}
      {required.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{t("required")}</h2>
          {required.map((c) => <CourseCard key={c.courseId} course={c} />)}
        </section>
      )}
      {optional.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{t("optional")}</h2>
          {optional.map((c) => <CourseCard key={c.courseId} course={c} />)}
        </section>
      )}
    </div>
  );
}
