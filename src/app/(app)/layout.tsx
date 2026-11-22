import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { AppNav, type NavItem } from "@/components/shell/app-nav";
import { isStaff, requireMember } from "@/lib/auth";

/** Signed-in shell. Every page under (app) requires an active membership. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const member = await requireMember();
  const t = await getTranslations("nav");

  const items: NavItem[] = isStaff(member.role)
    ? [
        { href: "/manage", label: t("overview"), icon: "overview" },
        { href: "/manage/invite", label: t("invite"), icon: "invite" },
        { href: "/courses", label: t("courses"), icon: "courses" },
        { href: "/me", label: t("me"), icon: "me" },
      ]
    : [
        { href: "/learn", label: t("home"), icon: "home" },
        { href: "/courses", label: t("courses"), icon: "courses" },
        { href: "/me", label: t("me"), icon: "me" },
      ];

  return (
    <div className="min-h-dvh pb-24 md:pb-10">
      <header className="sticky top-0 z-10 bg-navy-800 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link href="/" aria-label="Home">
            <Wordmark inverted className="text-lg" />
          </Link>
          <AppNav items={items} />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-6">{children}</main>
    </div>
  );
}
