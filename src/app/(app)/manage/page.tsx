import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";

export const metadata: Metadata = { title: "Overview" };

export default async function ManagePage() {
  const member = await requireMember(["owner", "manager"]);
  const t = await getTranslations();
  const firstName = member.fullName.split(" ")[0] || member.fullName;

  return (
    <div className="space-y-6">
      <div className="animate-rise">
        <h1 className="text-2xl font-bold text-navy-900">{t("manage.welcome", { name: firstName })}</h1>
        <p className="text-ink-muted">
          {t("manage.subtitle", { org: member.organizationName, role: t(`roles.${member.role}`) })}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="bg-navy-800 text-cream-50">
          <h2 className="text-lg font-semibold">{t("manage.inviteCardTitle")}</h2>
          <p className="mb-5 mt-1 text-sm text-cream-50/80">{t("manage.inviteCardBody")}</p>
          <Button asChild variant="accent">
            <Link href="/manage/invite">
              <UserPlus aria-hidden />
              {t("manage.invite")}
            </Link>
          </Button>
        </Card>
        <Card className="text-sm text-ink-muted">{t("manage.comingSoon")}</Card>
      </div>
    </div>
  );
}
