import Link from "next/link";
import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { NAV_ITEMS } from "@/config/navigation";
import { isModuleEnabled } from "@/lib/env";
import type { Viewer } from "@/lib/auth/context";
import { signOutAction } from "@/modules/auth/actions";
import { Logo } from "@/components/brand/logo";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NavList } from "@/components/layout/nav-list";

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

function initials(name: string): string {
  return name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function AppShell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const items = visibleNav(viewer).map(({ href, label, group, icon }) => ({ href, label, group, icon }));
  const name = viewer.full_name ?? viewer.email;
  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface md:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <Link href="/home" className="block px-5 pb-4 pt-5">
            <Logo />
          </Link>
          <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
            <NavList items={items} />
          </nav>
          <div className="flex items-center gap-3 border-t border-border px-4 py-3">
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-foreground">
              {initials(name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{viewer.is_admin ? "Master Admin" : viewer.email}</p>
            </div>
            <form action={signOutAction}>
              <button type="submit" title="Sign out" className="rounded-[var(--radius-md)] p-2 text-muted-foreground hover:bg-surface-muted hover:text-foreground">
                <LogOut aria-hidden className="h-4 w-4" />
                <span className="sr-only">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <MobileNav items={items} name={name} signOut={signOutAction} />
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
