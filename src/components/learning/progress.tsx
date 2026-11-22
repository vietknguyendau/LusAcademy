import { cn } from "@/lib/utils";

/** Accessible circular progress (percent 0–100). */
export function ProgressRing({ percent, size = 96, label }: { percent: number; size?: number; label: string }) {
  const stroke = 9;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-white/15" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className="stroke-mustard-500 transition-[stroke-dashoffset] duration-700"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-xl font-bold">{Math.round(clamped)}%</span>
    </div>
  );
}

export function ProgressBar({ percent, className, tone = "navy" }: { percent: number; className?: string; tone?: "navy" | "success" }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-cream-200", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-700", tone === "success" ? "bg-success" : "bg-navy-800")}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export const percentOf = (done: number, total: number) => (total > 0 ? (done / total) * 100 : 0);
