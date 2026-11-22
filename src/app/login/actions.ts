"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { toE164 } from "@/lib/phone";
import { allow, clientIp } from "@/lib/request";
import { isLocale } from "@/i18n/config";
import { setLocaleCookie } from "@/lib/locale-cookie";
import { guarded, type ActionResult } from "@/lib/action-result";

const codeSchema = z.string().regex(/^\d{6}$/);

export async function sendLoginCode(rawPhone: string): Promise<ActionResult<{ phone: string }>> {
  return guarded(async () => {
    const phone = toE164(String(rawPhone ?? ""));
    if (!phone) return { ok: false, error: "login.invalidPhone" };

    const ip = await clientIp();
    if (!(await allow(`otp:ip:${ip}`, 20, 3600)) || !(await allow(`otp:phone:${phone}`, 5, 900))) {
      return { ok: false, error: "common.tooMany" };
    }

    const supabase = await createClient();
    // shouldCreateUser: false → only invited people can sign in.
    const { error } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
    if (error) {
      console.warn("sendLoginCode failed", error.code, error.message);
      // Same message whether or not the number exists, to avoid leaking who works here.
      return { ok: false, error: error.status === 429 ? "common.tooMany" : "login.notInvited" };
    }
    return { ok: true, data: { phone } };
  });
}

export async function verifyLoginCode(phone: string, code: string): Promise<ActionResult> {
  return guarded(async () => {
    const e164 = toE164(String(phone ?? ""));
    if (!e164 || !codeSchema.safeParse(code).success) return { ok: false, error: "login.invalidCode" };
    if (!(await allow(`verify:phone:${e164}`, 10, 900))) return { ok: false, error: "common.tooMany" };

    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({ phone: e164, token: code, type: "sms" });
    if (error || !data.user) return { ok: false, error: "login.invalidCode" };

    const { data: profile } = await supabase
      .from("profiles")
      .select("preferred_locale")
      .eq("id", data.user.id)
      .maybeSingle();
    if (isLocale(profile?.preferred_locale)) await setLocaleCookie(profile.preferred_locale);

    redirect("/");
  });
}
