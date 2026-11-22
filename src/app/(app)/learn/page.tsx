import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Award, BookOpenCheck, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CourseCard } from "@/components/learning/course-card";
import { ProgressRing, percentOf } from "@/components/learning/progress";
import { requireMember } from "@/lib/auth";
import { byPriority, courseState, getMyCertifications, getMyCourses, pickContinue } from "@/lib/learning";
import { isLocale, localized } from "@/i18n/config";

export const metadata: Metadata = { title: "Home" };

/** Employee home: overall progress, one big "continue" target, and course lists. */
export default async function LearnPage() {
  const member = await requireMember();
  const t = await getTranslations();
  const format = await getFormatter();
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : "en";
  const firstName = member.fullName.split(" ")[0] || member.fullName;

  const [courses, certifications] = await Promise.all([getMyCourses(), getMyCertifications(member.userId)]);

  const required = courses.filter((c) => c.isRequired || c.isAssigned);
  const tracked = required.length > 0 ? required : courses;
  const lessonsDone = tracked.reduce((n, c) => n + c.completedLessons, 0);
  const lessonsTotal = tracked.reduce((n, c) => n + c.totalLessons, 0);
  const coursesDone = tracked.filter((c) => courseState(c) === "completed").length;

  const next = pickContinue(courses);
  const inProgress = courses.filter((c) => courseState(c) === "in_progress" && c.courseId !== next?.courseId).sort(byPriority);
  const upNext = courses.filter((c) => courseState(c) === "not_started" && c.courseId !== next?.courseId).sort(byPriority);
  const completed = courses.filter((c) => courseState(c) === "completed");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-navy-900 animate-rise">{t("learn.welcome", { name: firstName })}</h1>

      {courses.length === 0 ? (
        <Card className="flex gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-mustard-100 text-navy-800">
            <BookOpenCheck aria-hidden />
          </span>
          <div>
            <h2 className="font-semibold text-navy-900">{t("learn.setupTitle")}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t("learn.setupBody")}</p>
          </div>
        </Card>
      ) : (
        <>
          <Card className="relative overflow-hidden bg-navy-800 text-cream-50">
            <span aria-hidden className="absolute -right-16 -top-20 size-36 rounded-full bg-brick-600/90" />
            <div className="relative flex items-center gap-5">
              <ProgressRing
                percent={percentOf(lessonsDone, lessonsTotal)}
                label={t("learn.lessonsDone", { done: lessonsDone, total: lessonsTotal })}
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-mustard-400">{t("learn.overall")}</p>
                <p className="mt-1 text-lg font-semibold leading-snug">
                  {t("learn.coursesDone", { done: coursesDone, total: tracked.length })}
                </p>
                <p className="text-sm text-cream-50/75">{t("learn.lessonsDone", { done: lessonsDone, total: lessonsTotal })}</p>
              </div>
            </div>
            {next?.nextLessonId ? (
              <div className="relative mt-5 rounded-2xl bg-white/10 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-mustard-400">
                  {next.lastActivityAt ? t("learn.continue") : t("learn.start")}
                </p>
                <p className="mt-1 font-semibold">{localized(next.title, locale)}</p>
                <Button asChild variant="accent" size="lg" className="mt-4">
                  <Link href={`/lessons/${next.nextLessonId}`}>
                    <PlayCircle aria-hidden />
                    {next.lastActivityAt ? t("learn.continue") : t("learn.start")}
                  </Link>
                </Button>
              </div>
            ) : (
              <p className="relative mt-5 rounded-2xl bg-white/10 p-4 font-medium">{t("learn.allDone")}</p>
            )}
          </Card>

          {inProgress.length > 0 && (
            <Section title={t("learn.inProgress")}>
              {inProgress.map((c) => <CourseCard key={c.courseId} course={c} />)}
            </Section>
          )}
          {upNext.length > 0 && (
            <Section title={t("learn.upNext")}>
              {upNext.slice(0, 4).map((c) => <CourseCard key={c.courseId} course={c} />)}
            </Section>
          )}
          {completed.length > 0 && (
            <Section title={t("learn.completed")}>
              {completed.map((c) => <CourseCard key={c.courseId} course={c} />)}
            </Section>
          )}
          <Button asChild variant="outline" className="w-full">
            <Link href="/courses">{t("learn.seeAll")}</Link>
          </Button>
        </>
      )}

      <Section title={t("learn.certifications")}>
        {certifications.length === 0 ? (
          <Card className="text-sm text-ink-muted">{t("learn.noCertifications")}</Card>
        ) : (
          certifications.map((c) => (
            <Card key={c.id} className="flex items-center gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-mustard-100 text-brick-700">
                <Award aria-hidden />
              </span>
              <div>
                <p className="font-semibold text-navy-900">{localized(c.name, locale)}</p>
                <p className="text-xs text-ink-muted">
                  {t("learn.certifiedOn", { date: format.dateTime(new Date(c.grantedAt), { dateStyle: "medium" }) })}
                </p>
              </div>
            </Card>
          ))
        )}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
