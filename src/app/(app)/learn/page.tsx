import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BookOpenCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";

export const metadata: Metadata = { title: "Home" };

/** Employee home. Phase 2 replaces the placeholder card with real progress. */
export default async function LearnPage() {
  const member = await requireMember();
  const t = await getTranslations("learn");
  const firstName = member.fullName.split(" ")[0] || member.fullName;

  return (
    <div className="mx-auto max-w-md space-y-5">
      <h1 className="text-2xl font-bold text-navy-900 animate-rise">{t("welcome", { name: firstName })}</h1>
      <Card className="flex gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-mustard-100 text-navy-800">
          <BookOpenCheck aria-hidden />
        </span>
        <div>
          <h2 className="font-semibold text-navy-900">{t("setupTitle")}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t("setupBody")}</p>
        </div>
      </Card>
    </div>
  );
}
