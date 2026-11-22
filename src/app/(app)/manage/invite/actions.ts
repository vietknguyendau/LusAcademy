"use server";

import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/server";
import { requireMember } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { toE164 } from "@/lib/phone";
import { inviteSchema, type InviteInput } from "@/lib/validation/invite";
import { guarded, type ActionResult } from "@/lib/action-result";

export type CreatedInvite = {
  url: string;
  qrDataUrl: string;
  expiresAt: string;
  fullName: string;
  phone: string | null;
};

export async function createInvite(input: InviteInput): Promise<ActionResult<CreatedInvite>> {
  return guarded(async () => {
    const member = await requireMember(["owner", "manager"]);
    const parsed = inviteSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "common.tryAgain" };
    const v = parsed.data;
    const phone = v.phone ? toE164(v.phone) : null;

    // The database function enforces who may invite whom, and where.
    const supabase = await createClient();
    const { data, error } = await supabase
      .rpc("create_invitation", {
        p_organization_id: member.organizationId,
        p_full_name: v.fullName,
        p_role: v.role,
        p_phone: phone,
        p_locale: v.locale,
        p_location_ids: v.locationIds,
        p_job_role_ids: v.jobRoleIds,
      })
      .single();

    if (error || !data) {
      console.warn("create_invitation failed", error?.message);
      return { ok: false, error: error?.code === "54000" ? "common.tooMany" : "common.tryAgain" };
    }

    const row = data as { token: string; expires_at: string };
    const url = `${publicEnv.siteUrl()}/invite/${row.token}`;
    const qrDataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 512,
      color: { dark: "#053C5B", light: "#FFFFFF" },
    });

    return { ok: true, data: { url, qrDataUrl, expiresAt: row.expires_at, fullName: v.fullName, phone } };
  });
}
