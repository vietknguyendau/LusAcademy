"use server";

import { revalidatePath } from "next/cache";
import { isLocale } from "@/i18n/config";
import { requireMember } from "@/lib/auth";
import { setLocaleCookie } from "@/lib/locale-cookie";
import { createClient } from "@/lib/supabase/server";

export async function updateLanguage(formData: FormData) {
  const member = await requireMember();
  const locale = formData.get("locale");
  if (!isLocale(locale)) return;
  const supabase = await createClient();
  await supabase.from("profiles").update({ preferred_locale: locale }).eq("id", member.userId);
  await setLocaleCookie(locale);
  revalidatePath("/", "layout");
}
