"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { guarded, type ActionResult } from "@/lib/action-result";

const id = z.uuid();
const seconds = z.number().finite().min(0).max(24 * 3600);

/** Video heartbeat. The database decides whether the lesson is complete. */
export async function recordProgress(
  lessonId: string,
  positionSeconds: number,
  durationSeconds: number | null,
): Promise<ActionResult<{ completed: boolean }>> {
  return guarded(async () => {
    await requireMember();
    if (!id.safeParse(lessonId).success || !seconds.safeParse(positionSeconds).success) {
      return { ok: false, error: "common.tryAgain" };
    }
    const duration = durationSeconds && seconds.safeParse(durationSeconds).success ? durationSeconds : null;
    const supabase = await createClient();
    const { data, error } = await supabase
      .rpc("record_lesson_progress", {
        p_lesson_id: lessonId,
        p_position_seconds: Math.round(positionSeconds * 100) / 100,
        p_duration_seconds: duration,
      })
      .single();
    if (error) return { ok: false, error: "common.tryAgain" };
    return { ok: true, data: { completed: Boolean((data as { completed: boolean }).completed) } };
  });
}

/** Reading and checklist lessons. */
export async function completeLesson(lessonId: string): Promise<ActionResult> {
  return guarded(async () => {
    await requireMember();
    if (!id.safeParse(lessonId).success) return { ok: false, error: "common.tryAgain" };
    const supabase = await createClient();
    const { error } = await supabase.rpc("complete_lesson", { p_lesson_id: lessonId });
    if (error) return { ok: false, error: "common.tryAgain" };
    revalidatePath("/", "layout");
    return { ok: true };
  });
}
