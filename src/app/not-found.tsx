import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/brand/wordmark";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="space-y-4">
        <Wordmark className="text-2xl" />
        <p className="text-ink-muted">404</p>
        <Button asChild><Link href="/">←</Link></Button>
      </div>
    </main>
  );
}
