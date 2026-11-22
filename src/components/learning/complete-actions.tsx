"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { completeLesson } from "@/app/(app)/lessons/[lessonId]/actions";

export function MarkCompleteButton({ lessonId, disabled }: { lessonId: string; disabled?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      {error && <Alert>{t(error)}</Alert>}
      <Button
        size="lg"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const r = await completeLesson(lessonId);
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
      >
        <Check aria-hidden />
        {t("lesson.markComplete")}
      </Button>
    </div>
  );
}

export function ChecklistLesson({ lessonId, items }: { lessonId: string; items: string[] }) {
  const t = useTranslations("lesson");
  const [checked, setChecked] = useState<boolean[]>(() => items.map(() => false));
  const all = checked.every(Boolean);
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">{t("checklistHint")}</p>
      <ul className="space-y-2">
        {items.map((label, i) => (
          <li key={i}>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-cream-200 bg-white px-4 py-3 has-checked:border-success has-checked:bg-[#F1F8F3]">
              <input
                type="checkbox"
                className="size-6 shrink-0 accent-[#2F7D4F]"
                checked={checked[i]}
                onChange={(e) => setChecked((prev) => prev.map((v, j) => (j === i ? e.target.checked : v)))}
              />
              <span className="font-medium">{label}</span>
            </label>
          </li>
        ))}
      </ul>
      <MarkCompleteButton lessonId={lessonId} disabled={!all} />
    </div>
  );
}
