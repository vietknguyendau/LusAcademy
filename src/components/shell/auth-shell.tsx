import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";

/** Full-bleed navy header + cream card area used by sign-in and invite screens. */
export async function AuthShell({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("common");
  return (
    <main className="flex min-h-dvh flex-col">
      <header className="relative overflow-hidden bg-navy-800 px-6 pb-16 pt-[max(3rem,env(safe-area-inset-top))] text-center">
        <div aria-hidden className="absolute -right-16 -top-16 size-56 rounded-full bg-brick-600" />
        <div className="relative">
          <Wordmark inverted className="text-3xl" />
          <p className="mt-2 text-sm font-medium tracking-wide text-mustard-400">{t("tagline")}</p>
        </div>
      </header>
      <div className="-mt-10 flex flex-1 justify-center px-4 pb-10">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}
