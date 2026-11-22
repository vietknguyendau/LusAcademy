import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/shell/auth-shell";
import { Alert, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PhoneCodeForm } from "@/components/phone-code-form";
import { createClient } from "@/lib/supabase/server";
import { completeInvite, startInvite } from "./actions";

export const metadata: Metadata = { title: "Join" };

type Preview = {
  organization_name: string;
  first_name: string;
  status: "valid" | "expired" | "used" | "revoked";
  phone_last_digits: string | null;
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations("invite");

  const supabase = await createClient();
  const { data } = /^[A-Za-z0-9_-]{32}$/.test(token)
    ? await supabase.rpc("get_invitation_preview", { p_token: token }).maybeSingle()
    : { data: null };
  const preview = data as Preview | null;

  if (!preview || preview.status !== "valid") {
    const key = preview ? preview.status : "notFound";
    return (
      <AuthShell>
        <Card className="space-y-5 p-6">
          <h1 className="text-2xl font-bold text-navy-900">{t("title")}</h1>
          <Alert tone={key === "used" ? "info" : "danger"}>{t(key)}</Alert>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">{t("goToSignIn")}</Link>
          </Button>
        </Card>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Card className="p-6">
        <h1 className="text-2xl font-bold text-navy-900">{t("title")}</h1>
        <p className="mb-6 mt-1 text-ink-muted">
          {t("greeting", { name: preview.first_name, org: preview.organization_name })}
        </p>
        <PhoneCodeForm
          phoneLabel={t("phoneLabel")}
          phoneHint={preview.phone_last_digits ? t("phoneMustMatch", { digits: preview.phone_last_digits }) : undefined}
          sendLabel={t("sendCode")}
          verifyLabel={t("verify")}
          sendCode={startInvite.bind(null, token)}
          verifyCode={completeInvite.bind(null, token)}
        />
      </Card>
    </AuthShell>
  );
}
