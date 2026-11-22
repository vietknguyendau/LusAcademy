import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Locale } from "@/i18n/config";

export type AppRole = "owner" | "manager" | "employee";

export type CurrentMember = {
  userId: string;
  fullName: string;
  locale: Locale;
  organizationId: string;
  organizationName: string;
  role: AppRole;
};

/**
 * Data Access Layer: the one place that answers "who is this request?".
 * Wrapped in React `cache` so it runs once per request.
 *
 * Authorization still happens in the database (RLS); these checks decide
 * which screens to show and give clear redirects.
 */
export const getCurrentMember = cache(async (): Promise<CurrentMember | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  // RLS returns only this user's own profile and memberships.
  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from("profiles").select("full_name, preferred_locale").eq("id", userId).maybeSingle(),
    supabase
      .from("memberships")
      .select("organization_id, role, organizations(name)")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1),
  ]);

  const membership = memberships?.[0];
  if (!profile || !membership) return null;

  // MVP: one organization per person. Multi-org switching comes with SaaS.
  const org = membership.organizations as unknown as { name: string } | null;
  return {
    userId,
    fullName: profile.full_name,
    locale: profile.preferred_locale as Locale,
    organizationId: membership.organization_id,
    organizationName: org?.name ?? "",
    role: membership.role as AppRole,
  };
});

/** True when someone is signed in, whether or not they belong to an organization. */
export async function hasSession(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return Boolean(data?.claims?.sub);
}

/** Use at the top of protected pages and server actions. */
export async function requireMember(roles?: AppRole[]): Promise<CurrentMember> {
  const member = await getCurrentMember();
  if (!member) {
    redirect((await hasSession()) ? "/no-access" : "/login");
  }
  if (roles && !roles.includes(member.role)) {
    redirect(homeFor(member.role));
  }
  return member;
}

export function homeFor(role: AppRole): string {
  return role === "employee" ? "/learn" : "/manage";
}

export const isStaff = (role: AppRole) => role === "owner" || role === "manager";
