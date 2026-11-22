"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Home, LayoutDashboard, UserPlus, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const icons = { home: Home, courses: BookOpen, overview: LayoutDashboard, invite: UserPlus, me: UserRound };
export type NavItem = { href: string; label: string; icon: keyof typeof icons };

function isActive(pathname: string, href: string) {
  if (href === "/courses" && pathname.startsWith("/lessons/")) return true;
  return pathname === href || (href !== "/manage" && pathname.startsWith(`${href}/`));
}

/** Bottom tab bar on phones, inline links on larger screens. */
export function AppNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
        {items.map((item) => {
          const Icon = icons[item.icon];
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold text-cream-50/80 hover:text-cream-50",
                active && "bg-white/10 text-cream-50",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-cream-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="mx-auto flex max-w-md">
          {items.map((item) => {
            const Icon = icons[item.icon];
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold text-ink-muted",
                    active && "text-navy-800",
                  )}
                >
                  <span className={cn("rounded-full px-4 py-1", active && "bg-mustard-100")}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
