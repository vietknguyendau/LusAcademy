import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight, CheckCircle2, HelpCircle, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { LessonIcon } from "@/components/learning/lesson-icon";
import { LessonMarkdown } from "@/components/learning/markdown";
import { VideoPlayer } from "@/components/learning/video-player";
import { ChecklistLesson, MarkCompleteButton } from "@/components/learning/complete-actions";
import { isStaff, requireMember } from "@/lib/auth";
import { courseState, getCourseOutline, getLesson, getMyCourses } from "@/lib/learning";
import { isLocale, localeNames, localized } from "@/i18n/config";

export const metadata: Metadata = { title: "Lesson" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  if (!UUID.test(lessonId)) notFound();
  const member = await requireMember();
  const t = await getTranslations();
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : "en";

  const lesson = await getLesson(lessonId, member.userId);
  if (!lesson) notFound();
  const [outline, courses] = await Promise.all([getCourseOutline(lesson.courseId, member.userId), getMyCourses()]);
  const summary = courses.find((c) => c.courseId === lesson.courseId);
  if (!outline || !summary) notFound();

  const courseTitle = localized(outline.title, locale);
  const title = localized(lesson.title, locale);

  if (courseState(summary) === "locked" && !isStaff(member.role)) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <BackLink href={`/courses/${lesson.courseId}`} label={courseTitle} />
        <Card className="flex gap-3">
          <Lock className="mt-0.5 size-5 shrink-0 text-navy-800" aria-hidden />
          <div>
            <p className="font-semibold text-navy-900">{t("courses.lockedTitle")}</p>
            <p className="text-sm text-ink-muted">{t("courses.lockedBody")}</p>
          </div>
        </Card>
      </div>
    );
  }

  const index = outline.lessons.findIndex((l) => l.id === lesson.id);
  const prev = index > 0 ? outline.lessons[index - 1] : null;
  const next = index >= 0 && index < outline.lessons.length - 1 ? outline.lessons[index + 1] : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-4">
      <BackLink href={`/courses/${lesson.courseId}`} label={courseTitle} />

      <div className="flex items-start gap-3 animate-rise">
        <LessonIcon kind={lesson.kind} completed={lesson.completed} />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t(`lesson.${lesson.kind}`)} · {index + 1}/{outline.lessons.length}
          </p>
          <h1 className="text-2xl font-bold leading-tight text-navy-900">{title}</h1>
        </div>
      </div>

      {lesson.completed && (
        <Alert tone="success" className="inline-flex items-center gap-2">
          <CheckCircle2 className="size-4" aria-hidden />
          {t("lesson.completedBadge")}
        </Alert>
      )}

      {lesson.kind === "video" &&
        (lesson.video ? (
          <div className="space-y-2">
            <VideoPlayer
              lessonId={lesson.id}
              src={lesson.video.url}
              poster={lesson.video.posterUrl}
              startAt={lesson.lastPositionSeconds}
              completed={lesson.completed}
              captions={lesson.video.captions.map((c) => ({
                locale: c.locale,
                url: c.url,
                label: isLocale(c.locale) ? localeNames[c.locale] : c.locale,
                isDefault: c.locale === locale,
              }))}
            />
            {!lesson.completed && <p className="text-sm text-ink-muted">{t("lesson.watchHint")}</p>}
          </div>
        ) : (
          <Alert>{t("lesson.videoUnavailable")}</Alert>
        ))}

      {localized(lesson.body, locale) && (
        <Card>
          <LessonMarkdown>{localized(lesson.body, locale)}</LessonMarkdown>
        </Card>
      )}

      {lesson.kind === "text" && !lesson.completed && <MarkCompleteButton lessonId={lesson.id} />}

      {lesson.kind === "checklist" &&
        (lesson.completed ? null : (
          <ChecklistLesson lessonId={lesson.id} items={lesson.checklist.map((i) => localized(i.label, locale))} />
        ))}

      {lesson.kind === "quiz" && (
        <Card className="flex gap-3">
          <HelpCircle className="mt-0.5 size-5 shrink-0 text-navy-800" aria-hidden />
          <p className="text-sm text-ink-muted">{t("lesson.quizSoon")}</p>
        </Card>
      )}

      <nav className="grid grid-cols-2 gap-3 pt-2" aria-label="Lessons">
        {prev ? (
          <Button asChild variant="outline">
            <Link href={`/lessons/${prev.id}`}>
              <ArrowLeft aria-hidden />
              {t("lesson.previous")}
            </Link>
          </Button>
        ) : (
          <span />
        )}
        <Button asChild variant={lesson.completed ? "primary" : "outline"}>
          <Link href={next ? `/lessons/${next.id}` : `/courses/${lesson.courseId}`}>
            {next ? t("lesson.next") : t("lesson.finish")}
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </nav>
    </div>
  );
}

function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex max-w-full items-center gap-1 text-sm font-semibold text-navy-800 hover:underline">
      <ArrowLeft className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </Link>
  );
}
