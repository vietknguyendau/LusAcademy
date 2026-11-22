import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)] animate-rise", className)}
      {...props}
    />
  );
}

export function Alert({
  tone = "danger",
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { tone?: "danger" | "info" | "success" }) {
  const tones = {
    danger: "bg-brick-100 text-brick-700",
    info: "bg-navy-100 text-navy-900",
    success: "bg-[#E3F1E8] text-success",
  };
  return <div role="status" className={cn("rounded-2xl px-4 py-3 text-sm font-medium", tones[tone], className)} {...props} />;
}
