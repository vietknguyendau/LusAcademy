import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/shell/auth-shell";
import { Card } from "@/components/ui/card";
import { PhoneCodeForm } from "@/components/phone-code-form";
import { hasSession } from "@/lib/auth";
import { sendLoginCode, verifyLoginCode } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await hasSession()) redirect("/");
  const t = await getTranslations("login");
  return (
    <AuthShell>
      <Card className="p-6">
        <h1 className="text-2xl font-bold text-navy-900">{t("title")}</h1>
        <p className="mb-6 mt-1 text-ink-muted">{t("subtitle")}</p>
        <PhoneCodeForm
          phoneLabel={t("phoneLabel")}
          phoneHint={t("phoneHint")}
          sendLabel={t("sendCode")}
          verifyLabel={t("verify")}
          sendCode={sendLoginCode}
          verifyCode={verifyLoginCode}
        />
      </Card>
    </AuthShell>
  );
}
