import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { requireMember, type AppRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isLocale, localized } from "@/i18n/config";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Invite" };

export default async function InvitePage() {
  const member = await requireMember(["owner", "manager"]);
  const t = await getTranslations("inviteForm");
  const rawLocale = await getLocale();
  const locale = isLocale(rawLocale) ? rawLocale : "en";
  const supabase = await createClient();

  // Owners can invite to any active location; managers only to their own.
  let locationQuery = supabase
    .from("locations")
    .select("id, name")
    .eq("organization_id", member.organizationId)
    .eq("is_active", true)
    .order("name");
  if (member.role === "manager") {
    const { data: mine } = await supabase
      .from("location_memberships")
      .select("location_id")
      .eq("user_id", member.userId);
    locationQuery = locationQuery.in("id", (mine ?? []).map((m) => m.location_id));
  }

  const [{ data: locations }, { data: jobRoles }] = await Promise.all([
    locationQuery,
    supabase
      .from("job_roles")
      .select("id, name")
      .eq("organization_id", member.organizationId)
      .eq("is_active", true),
  ]);

  const allowedRoles: AppRole[] = member.role === "owner" ? ["employee", "manager", "owner"] : ["employee"];

  return (
    <div className="space-y-5">
      <h1 className="mx-auto max-w-md text-2xl font-bold text-navy-900">{t("title")}</h1>
      <InviteForm
        allowedRoles={allowedRoles}
        locations={locations ?? []}
        jobRoles={(jobRoles ?? []).map((j) => ({ id: j.id, name: localized(j.name, locale) }))}
      />
    </div>
  );
}
