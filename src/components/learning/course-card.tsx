import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CalendarClock, CheckCircle2, Clock, Lock } from "lucide-react";
import { courseState, isOverdue, type CourseSummary } from "@/lib/course-state";
import { isLocale, localized } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { ProgressBar, percentOf } from "./progress";

export function CourseCover({ title, url, className }: { title: string; url: string | null; className?: string }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL
    return <img src={url} alt="" className={cn("aspect-[16/9] w-full rounded-2xl object-cover", className)} />;
  }
  // Branded placeholder until the owner uploads a cover image.
  return (
    <div
      aria-hidden
      className={cn(
        "relative grid aspect-[16/9] w-full place-items-center overflow-hidden rounded-2xl bg-navy-800",
        className,
      )}
    >
      <span className="absolute -right-[12%] -top-[30%] aspect-square w-[45%] rounded-full bg-brick-600" />
      <span className="relative text-4xl font-bold text-mustard-500">{title.trim().charAt(0).toUpperCase()}</span>
    </div>
  );
}

export async function CourseCard({ course }: { course: CourseSummary }) {
  const t = await getTranslations("courses");
  const format = await getFormatter();
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : "en";
  const title = localized(course.title, locale);
  const state = courseState(course);
  const overdue = isOverdue(course);
  const percent = percentOf(course.completedLessons, course.totalLessons);
  const due = course.dueOn ? format.dateTime(new Date(`${course.dueOn}T12:00:00`), { dateStyle: "medium" }) : null;

  return (
    <Link
      href={`/courses/${course.courseId}`}
      className={cn(
        "group flex gap-4 rounded-[var(--radius-card)] bg-white p-3 shadow-[var(--shadow-card)] transition-transform active:scale-[0.99] animate-rise",
        state === "locked" && "opacity-75",
      )}
    >
      <div className="w-28 shrink-0 sm:w-36">
        <CourseCover title={title} url={course.coverUrl} />
      </div>
      <div className="min-w-0 flex-1 py-1 pr-1">
        <div className="mb-1 flex flex-wrap gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
          {course.isAssigned && <span className="rounded-full bg-mustard-100 px-2 py-0.5 text-navy-900">{t("assigned")}</span>}
          {course.isRequired && !course.isAssigned && (
            <span className="rounded-full bg-navy-100 px-2 py-0.5 text-navy-900">{t("required")}</span>
          )}
        </div>
        <h3 className="line-clamp-2 font-semibold leading-snug text-navy-900 group-hover:underline">{title}</h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          <span>{t("lessons", { count: course.totalLessons })}</span>
          {course.estimatedMinutes && (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden />
              {t("minutes", { count: course.estimatedMinutes })}
            </span>
          )}
          {due && (
            <span className={cn("inline-flex items-center gap-1", overdue && "font-semibold text-danger")}>
              <CalendarClock className="size-3.5" aria-hidden />
              {overdue ? t("overdue", { date: due }) : t("due", { date: due })}
            </span>
          )}
        </p>
        <div className="mt-3">
          {state === "locked" ? (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Lock className="size-3.5" aria-hidden />
              {t("locked")}
            </p>
          ) : state === "completed" ? (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
              <CheckCircle2 className="size-4" aria-hidden />
              {t("completed")}
            </p>
          ) : (
            <div className="space-y-1.5">
              <ProgressBar percent={percent} />
              <p className="text-xs text-ink-muted">
                {state === "not_started" ? t("notStarted") : t("inProgress", { percent: Math.round(percent) })}
              </p>
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
