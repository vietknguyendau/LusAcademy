import { cn } from "@/lib/utils";

/**
 * Text wordmark in LU's colors. The official logo file is only swapped in
 * once LU's provides it and approves its use.
 */
export function Wordmark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 font-bold tracking-tight", className)}>
      <span className={inverted ? "text-mustard-500" : "text-brick-600"}>LU&apos;s</span>
      <span className={inverted ? "text-cream-50" : "text-navy-800"}>Academy</span>
    </span>
  );
}
