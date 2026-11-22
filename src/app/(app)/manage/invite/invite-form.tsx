"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useFormatter, useTranslations } from "next-intl";
import { Check, Copy, MessageSquareText, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { FieldError, FieldHint, Input, Label, Select } from "@/components/ui/input";
import { inviteSchema, type InviteInput } from "@/lib/validation/invite";
import { localeNames, locales } from "@/i18n/config";
import type { AppRole } from "@/lib/auth";
import { createInvite, type CreatedInvite } from "./actions";

type Option = { id: string; name: string };

export function InviteForm({
  allowedRoles,
  locations,
  jobRoles,
}: {
  allowedRoles: AppRole[];
  locations: Option[];
  jobRoles: Option[];
}) {
  const t = useTranslations();
  const format = useFormatter();
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      role: "employee",
      locale: "en",
      locationIds: locations.length === 1 ? [locations[0].id] : [],
      jobRoleIds: [],
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await createInvite(values);
      if (!result.ok) return setServerError(result.error);
      setCreated(result.data!);
    });
  });

  if (created) {
    const smsHref = `sms:${created.phone ?? ""}?&body=${encodeURIComponent(`${t("inviteForm.textBody")} ${created.url}`)}`;
    return (
      <Card className="mx-auto max-w-md space-y-5 text-center">
        <h2 className="text-xl font-bold text-navy-900">{t("inviteForm.readyTitle", { name: created.fullName })}</h2>
        <p className="text-sm text-ink-muted">{t("inviteForm.scan")}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
        <img src={created.qrDataUrl} alt="" width={256} height={256} className="mx-auto rounded-2xl border border-cream-200" />
        <p className="text-xs text-ink-muted">
          {t("inviteForm.expires", { date: format.dateTime(new Date(created.expiresAt), { dateStyle: "medium" }) })}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(created.url);
              setCopied(true);
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? t("inviteForm.copied") : t("inviteForm.copy")}
          </Button>
          <Button asChild variant="outline">
            <a href={smsHref}>
              <MessageSquareText aria-hidden />
              {t("inviteForm.text")}
            </a>
          </Button>
        </div>
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => {
            setCreated(null);
            setCopied(false);
            form.reset();
          }}
        >
          {t("inviteForm.another")}
        </Button>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-md">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <div>
          <Label htmlFor="fullName">{t("inviteForm.fullName")}</Label>
          <Input id="fullName" autoComplete="off" aria-invalid={Boolean(errors.fullName)} {...form.register("fullName")} />
          <FieldError>{errors.fullName?.message && t(errors.fullName.message)}</FieldError>
        </div>

        <div>
          <Label htmlFor="phone">{t("inviteForm.phone")}</Label>
          <Input id="phone" type="tel" inputMode="tel" aria-invalid={Boolean(errors.phone)} {...form.register("phone")} />
          <FieldHint>{t("inviteForm.phoneHint")}</FieldHint>
          <FieldError>{errors.phone?.message && t(errors.phone.message)}</FieldError>
        </div>

        {allowedRoles.length > 1 && (
          <div>
            <Label htmlFor="role">{t("inviteForm.role")}</Label>
            <Select id="role" {...form.register("role")}>
              {allowedRoles.map((r) => (
                <option key={r} value={r}>{t(`roles.${r}`)}</option>
              ))}
            </Select>
          </div>
        )}

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-navy-900">{t("inviteForm.locations")}</legend>
          <div className="space-y-2">
            {locations.map((loc) => (
              <label key={loc.id} className="flex min-h-12 items-center gap-3 rounded-2xl border-2 border-cream-200 bg-white px-4 has-checked:border-navy-700">
                <input type="checkbox" value={loc.id} className="size-5 accent-navy-800" {...form.register("locationIds")} />
                <span className="font-medium">{loc.name}</span>
              </label>
            ))}
          </div>
          <FieldError>{errors.locationIds?.message && t(errors.locationIds.message)}</FieldError>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-navy-900">{t("inviteForm.jobRoles")}</legend>
          {jobRoles.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("inviteForm.noJobRoles")}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {jobRoles.map((jr) => (
                <label key={jr.id} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-cream-200 bg-white px-4 has-checked:border-navy-700 has-checked:bg-navy-100">
                  <input type="checkbox" value={jr.id} className="size-4 accent-navy-800" {...form.register("jobRoleIds")} />
                  <span className="text-sm font-medium">{jr.name}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <div>
          <Label htmlFor="locale">{t("inviteForm.language")}</Label>
          <Select id="locale" {...form.register("locale")}>
            {locales.map((l) => (
              <option key={l} value={l}>{localeNames[l]}</option>
            ))}
          </Select>
        </div>

        {serverError && <Alert>{t(serverError)}</Alert>}

        <Button type="submit" size="lg" disabled={pending}>
          <UserPlus aria-hidden />
          {pending ? t("inviteForm.creating") : t("inviteForm.create")}
        </Button>
      </form>
    </Card>
  );
}
