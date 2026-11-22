"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { recordProgress } from "@/app/(app)/lessons/[lessonId]/actions";

const HEARTBEAT_MS = 15_000;

type Props = {
  lessonId: string;
  src: string;
  poster: string | null;
  captions: { locale: string; url: string; label: string; isDefault: boolean }[];
  startAt: number;
  completed: boolean;
};

/**
 * Plain HTML5 video (works on iPhone and Android, no extra library).
 * Saves the position every 15 s, on pause, on finish and when the app is hidden,
 * and resumes where the employee left off.
 */
export function VideoPlayer({ lessonId, src, poster, captions, startAt, completed }: Props) {
  const t = useTranslations("lesson");
  const router = useRouter();
  const ref = useRef<HTMLVideoElement>(null);
  const inFlight = useRef(false);
  const done = useRef(completed);
  const [resumed, setResumed] = useState(false);

  const report = useCallback(async () => {
    const v = ref.current;
    if (!v || inFlight.current || Number.isNaN(v.currentTime)) return;
    inFlight.current = true;
    try {
      const result = await recordProgress(lessonId, v.currentTime, Number.isFinite(v.duration) ? v.duration : null);
      if (result.ok && result.data?.completed && !done.current) {
        done.current = true;
        router.refresh(); // show the completed state + unlock what's next
      }
    } finally {
      inFlight.current = false;
    }
  }, [lessonId, router]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;

    const onLoaded = () => {
      if (startAt > 5 && startAt < v.duration - 5) {
        v.currentTime = startAt;
        setResumed(true);
      }
    };
    let timer: ReturnType<typeof setInterval> | null = null;
    const onPlay = () => {
      if (!timer) timer = setInterval(report, HEARTBEAT_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      void report();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void report();
    };

    v.addEventListener("loadedmetadata", onLoaded);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", stop);
    v.addEventListener("ended", stop);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearInterval(timer);
      v.removeEventListener("loadedmetadata", onLoaded);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", stop);
      v.removeEventListener("ended", stop);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [report, startAt]);

  return (
    <div className="space-y-2">
      <video
        ref={ref}
        className="aspect-video w-full rounded-2xl bg-navy-950"
        src={src}
        poster={poster ?? undefined}
        controls
        playsInline
        preload="metadata"
        controlsList="nodownload"
        crossOrigin="anonymous"
        onContextMenu={(e) => e.preventDefault()}
      >
        {captions.map((c) => (
          <track key={c.locale} kind="captions" src={c.url} srcLang={c.locale} label={c.label} default={c.isDefault} />
        ))}
      </video>
      {resumed && (
        <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <RotateCcw className="size-3.5" aria-hidden />
          {t("resumed")}
        </p>
      )}
    </div>
  );
}
