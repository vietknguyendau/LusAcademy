import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/shell/auth-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/actions";

export default async function NoAccessPage() {
  const t = await getTranslations();
  return (
    <AuthShell>
      <Card className="space-y-4 p-6">
        <h1 className="text-xl font-bold text-navy-900">{t("noAccess.title")}</h1>
        <p className="text-ink-muted">{t("noAccess.body")}</p>
        <form action={signOut}>
          <Button type="submit" variant="outline" className="w-full">{t("common.signOut")}</Button>
        </form>
      </Card>
    </AuthShell>
  );
}
