import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { localeNames, locales } from "@/i18n/config";
import { signOut } from "@/app/actions";
import { cn } from "@/lib/utils";
import { updateLanguage } from "./actions";

export const metadata: Metadata = { title: "My account" };

export default async function MePage() {
  const member = await requireMember();
  const t = await getTranslations();
  const current = await getLocale();

  return (
    <div className="mx-auto max-w-md space-y-5">
      <h1 className="text-2xl font-bold text-navy-900">{t("me.title")}</h1>
      <Card>
        <p className="text-lg font-semibold text-navy-900">{member.fullName}</p>
        <p className="text-sm text-ink-muted">
          {member.organizationName} · {t(`roles.${member.role}`)}
        </p>
      </Card>
      <Card>
        <h2 className="mb-3 text-sm font-semibold text-navy-900">{t("common.language")}</h2>
        <form action={updateLanguage} className="grid gap-2">
          {locales.map((l) => (
            <button
              key={l}
              type="submit"
              name="locale"
              value={l}
              aria-pressed={current === l}
              className={cn(
                "flex h-12 items-center justify-between rounded-2xl border-2 border-cream-200 px-4 text-left font-medium",
                current === l && "border-navy-700 bg-navy-100",
              )}
            >
              {localeNames[l]}
              {current === l && <span aria-hidden>✓</span>}
            </button>
          ))}
        </form>
      </Card>
      <form action={signOut}>
        <Button type="submit" variant="outline" size="lg">
          <LogOut aria-hidden />
          {t("common.signOut")}
        </Button>
      </form>
    </div>
  );
}
