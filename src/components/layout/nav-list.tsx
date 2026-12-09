"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, type NavGroup, type NavIcon } from "@/config/navigation";
import { NAV_ICONS } from "@/components/layout/nav-icons";
import { cn } from "@/lib/cn";

export type ShellNavItem = { href: string; label: string; group: NavGroup; icon: NavIcon };

// The current page is the longest nav href that prefixes the path, so /admin/accounts
// highlights "Accounts" and not "Admin overview".
function activeHref(pathname: string, items: ShellNavItem[]): string | undefined {
  return items
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

export function NavList({ items }: { items: ShellNavItem[] }) {
  const pathname = usePathname();
  const current = activeHref(pathname, items);
  return (
    <div className="space-y-5">
      {NAV_GROUPS.map((group) => {
        const groupItems = items.filter((i) => i.group === group);
        if (groupItems.length === 0) return null;
        return (
          <div key={group}>
            <p className="px-3 pb-1.5 text-xs font-semibold text-muted-foreground">{group}</p>
            <ul className="space-y-0.5">
              {groupItems.map((item) => {
                const Icon = NAV_ICONS[item.icon];
                const active = item.href === current;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-sm transition-colors",
                        active ? "bg-accent font-semibold text-accent-foreground" : "text-foreground/85 hover:bg-surface-muted",
                      )}
                    >
                      {active ? <span aria-hidden className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-marigold" /> : null}
                      <Icon aria-hidden className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
