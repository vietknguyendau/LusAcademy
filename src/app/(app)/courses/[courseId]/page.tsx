import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Clock, Lock, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CourseCover } from "@/components/learning/course-card";
import { LessonIcon } from "@/components/learning/lesson-icon";
import { ProgressBar, percentOf } from "@/components/learning/progress";
import { isStaff, requireMember } from "@/lib/auth";
import { courseState, getCourseOutline, getMyCourses } from "@/lib/learning";
import { isLocale, localized } from "@/i18n/config";

export const metadata: Metadata = { title: "Course" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  if (!UUID.test(courseId)) notFound();
  const member = await requireMember();
  const t = await getTranslations();
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : "en";

  const [outline, courses] = await Promise.all([getCourseOutline(courseId, member.userId), getMyCourses()]);
  const summary = courses.find((c) => c.courseId === courseId);
  if (!outline || !summary) notFound();

  const title = localized(outline.title, locale);
  const description = localized(outline.description, locale);
  const state = courseState(summary);
  const locked = state === "locked" && !isStaff(member.role);
  const percent = percentOf(summary.completedLessons, summary.totalLessons);
  const target = summary.nextLessonId ?? outline.lessons[0]?.id;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/courses" className="inline-flex items-center gap-1 text-sm font-semibold text-navy-800 hover:underline">
        <ArrowLeft className="size-4" aria-hidden />
        {t("courses.back")}
      </Link>

      <Card className="space-y-4">
        <CourseCover title={title} url={summary.coverUrl} />
        <div>
          <h1 className="text-2xl font-bold text-navy-900">{title}</h1>
          {description && <p className="mt-2 text-ink-muted">{description}</p>}
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
            <span>{t("courses.lessons", { count: summary.totalLessons })}</span>
            {outline.estimatedMinutes && (
              <span className="inline-flex items-center gap-1">
                <Clock className="size-4" aria-hidden />
                {t("courses.minutes", { count: outline.estimatedMinutes })}
              </span>
            )}
          </p>
        </div>

        {locked ? (
          <div className="flex gap-3 rounded-2xl bg-cream-100 p-4">
            <Lock className="mt-0.5 size-5 shrink-0 text-navy-800" aria-hidden />
            <div>
              <p className="font-semibold text-navy-900">{t("courses.lockedTitle")}</p>
              <p className="text-sm text-ink-muted">{t("courses.lockedBody")}</p>
            </div>
          </div>
        ) : (
          <>
            {state !== "not_started" && (
              <div className="space-y-1.5">
                <ProgressBar percent={percent} tone={state === "completed" ? "success" : "navy"} />
                <p className="text-sm text-ink-muted">
                  {state === "completed" ? t("courses.completed") : t("courses.inProgress", { percent: Math.round(percent) })}
                </p>
              </div>
            )}
            {target && (
              <Button asChild size="lg">
                <Link href={`/lessons/${target}`}>
                  <PlayCircle aria-hidden />
                  {state === "completed" ? t("courses.review") : state === "in_progress" ? t("courses.continue") : t("courses.start")}
                </Link>
              </Button>
            )}
          </>
        )}
      </Card>

      {outline.modules.map((m) => (
        <section key={m.id} className="space-y-2">
          <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-ink-muted">{localized(m.title, locale)}</h2>
          <ol className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
            {m.lessons.map((l) => {
              const content = (
                <>
                  <LessonIcon kind={l.kind} completed={l.completed} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-navy-900">{localized(l.title, locale)}</span>
                    <span className="text-xs text-ink-muted">
                      {t(`lesson.${l.kind}`)}
                      {l.estimatedMinutes ? ` · ${t("courses.minutes", { count: l.estimatedMinutes })}` : ""}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={l.id} className="border-b border-cream-200 last:border-0">
                  {locked ? (
                    <div className="flex min-h-16 items-center gap-3 px-4 py-3 opacity-70">{content}</div>
                  ) : (
                    <Link href={`/lessons/${l.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-cream-50">
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
