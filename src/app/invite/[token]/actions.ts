"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { toE164 } from "@/lib/phone";
import { allow, clientIp } from "@/lib/request";
import { isLocale } from "@/i18n/config";
import { setLocaleCookie } from "@/lib/locale-cookie";
import { guarded, type ActionResult } from "@/lib/action-result";

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const codeSchema = z.string().regex(/^\d{6}$/);

/** Maps database error messages from claim/accept to translation keys. */
function inviteError(message: string | undefined): string {
  const m = message ?? "";
  if (m.includes("phone_mismatch")) return "invite.phoneMismatch";
  if (m.includes("already_claimed")) return "invite.alreadyClaimed";
  if (m.includes("invitation_expired")) return "invite.expired";
  if (m.includes("invitation_used")) return "invite.used";
  if (m.includes("invitation_revoked")) return "invite.revoked";
  if (m.includes("invitation_not_found")) return "invite.notFound";
  return "common.tryAgain";
}

/**
 * Step 1: bind the invite to this phone, make sure the auth user exists,
 * then text a code. Signups are disabled in Supabase, so this server-side
 * path (after a valid invite) is the only way a new account can be created.
 */
export async function startInvite(token: string, rawPhone: string): Promise<ActionResult<{ phone: string }>> {
  return guarded(async () => {
    if (!tokenSchema.safeParse(token).success) return { ok: false, error: "invite.notFound" };
    const phone = toE164(String(rawPhone ?? ""));
    if (!phone) return { ok: false, error: "login.invalidPhone" };

    const ip = await clientIp();
    if (!(await allow(`invite:ip:${ip}`, 20, 3600)) || !(await allow(`otp:phone:${phone}`, 5, 900))) {
      return { ok: false, error: "common.tooMany" };
    }

    const admin = createAdminClient();
    const { error: claimError } = await admin.rpc("claim_invitation", { p_token: token, p_phone: phone });
    if (claimError) return { ok: false, error: inviteError(claimError.message) };

    const { error: createError } = await admin.auth.admin.createUser({ phone, phone_confirm: true });
    if (createError && createError.code !== "phone_exists" && !/already/i.test(createError.message)) {
      console.error("createUser failed", createError.code, createError.message);
      return { ok: false, error: "common.tryAgain" };
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
    if (error) {
      console.error("invite OTP failed", error.code, error.message);
      return { ok: false, error: error.status === 429 ? "common.tooMany" : "common.tryAgain" };
    }
    return { ok: true, data: { phone } };
  });
}

/** Step 2: verify the SMS code, then join the organization. */
export async function completeInvite(token: string, phone: string, code: string): Promise<ActionResult> {
  return guarded(async () => {
    const e164 = toE164(String(phone ?? ""));
    if (!tokenSchema.safeParse(token).success || !e164 || !codeSchema.safeParse(code).success) {
      return { ok: false, error: "login.invalidCode" };
    }
    if (!(await allow(`verify:phone:${e164}`, 10, 900))) return { ok: false, error: "common.tooMany" };

    const supabase = await createClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({ phone: e164, token: code, type: "sms" });
    if (verifyError) return { ok: false, error: "login.invalidCode" };

    const { data: preview } = await supabase.rpc("get_invitation_preview", { p_token: token }).maybeSingle();
    const { error } = await supabase.rpc("accept_invitation", { p_token: token });
    if (error) return { ok: false, error: inviteError(error.message) };

    const locale = (preview as { preferred_locale?: string } | null)?.preferred_locale;
    if (isLocale(locale)) await setLocaleCookie(locale);
    redirect("/");
  });
}
