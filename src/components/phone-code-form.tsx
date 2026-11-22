"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/input";
import { formatPhone } from "@/lib/phone";
import type { ActionResult } from "@/lib/action-result";

type Props = {
  phoneLabel: string;
  phoneHint?: string;
  sendLabel: string;
  verifyLabel: string;
  sendCode: (phone: string) => Promise<ActionResult<{ phone: string }>>;
  verifyCode: (phone: string, code: string) => Promise<ActionResult>;
};

/**
 * Two-step phone sign-in: enter number → enter the 6-digit SMS code.
 * Used by both /login and /invite/[token].
 */
export function PhoneCodeForm({ phoneLabel, phoneHint, sendLabel, verifyLabel, sendCode, verifyCode }: Props) {
  const t = useTranslations("login");
  const tc = useTranslations();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [e164, setE164] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSend(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await sendCode(phone);
      if (!result.ok) return setError(result.error);
      setE164(result.data!.phone);
      setStep("code");
    });
  }

  function onVerify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      // On success the action redirects, so we only handle failures here.
      const result = await verifyCode(e164, code);
      if (result && !result.ok) setError(result.error);
    });
  }

  if (step === "phone") {
    return (
      <form onSubmit={onSend} noValidate className="space-y-5">
        <div>
          <Label htmlFor="phone">{phoneLabel}</Label>
          <Input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="(612) 555-0123"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby="phone-hint phone-error"
            required
          />
          {phoneHint && <FieldHint id="phone-hint">{phoneHint}</FieldHint>}
          <FieldError id="phone-error">{error && tc(error)}</FieldError>
        </div>
        <Button type="submit" size="lg" disabled={pending || phone.trim().length < 7}>
          <MessageSquareText aria-hidden />
          {sendLabel}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={onVerify} noValidate className="space-y-5">
      <p className="text-sm text-ink-muted">{t("codeSent", { phone: formatPhone(e164) })}</p>
      <div>
        <Label htmlFor="code">{t("codeLabel")}</Label>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          className="text-center text-2xl font-semibold tracking-[0.5em]"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          aria-invalid={Boolean(error)}
          aria-describedby="code-error"
          autoFocus
        />
        <FieldError id="code-error">{error && tc(error)}</FieldError>
      </div>
      <Button type="submit" size="lg" disabled={pending || code.length !== 6}>
        {verifyLabel}
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="w-full"
        onClick={() => {
          setStep("phone");
          setCode("");
          setError(null);
        }}
      >
        <ArrowLeft aria-hidden />
        {t("changeNumber")}
      </Button>
    </form>
  );
}
