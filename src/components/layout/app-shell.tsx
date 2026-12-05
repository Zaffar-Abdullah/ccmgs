import Link from "next/link";
import type { ReactNode } from "react";
import { NAV_ITEMS } from "@/config/navigation";
import { isModuleEnabled } from "@/lib/env";
import type { Viewer } from "@/lib/auth/context";
import { signOutAction } from "@/modules/auth/actions";
import { MobileNav } from "@/components/layout/mobile-nav";

export function visibleNav(viewer: Viewer) {
  const active = viewer.account_status === "active";
  return NAV_ITEMS.filter((item) => {
    if (!isModuleEnabled(item.module)) return false;
    if (!active) return item.href === "/account";
    if (item.audience === "admin") return viewer.is_admin;
    if (item.audience === "leader") return viewer.is_admin || viewer.roles.length > 0;
    return true;
  });
}

export function AppShell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const items = visibleNav(viewer).map(({ href, label }) => ({ href, label }));
  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface md:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <Link href="/home" className="block border-b border-border px-5 py-4 text-lg font-semibold text-primary">
            CCMGS
          </Link>
          <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4">
            <ul className="space-y-1">
              {items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="block rounded-[var(--radius-md)] px-3 py-2 text-sm text-foreground hover:bg-accent">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="border-t border-border px-5 py-4 text-sm">
            <p className="truncate font-medium text-foreground">{viewer.full_name ?? viewer.email}</p>
            <p className="truncate text-xs text-muted-foreground">{viewer.email}</p>
            <form action={signOutAction} className="mt-3">
              <button type="submit" className="text-sm text-primary hover:underline">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>
      <div className="flex-1">
        <MobileNav items={items} name={viewer.full_name ?? viewer.email} signOut={signOutAction} />
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
