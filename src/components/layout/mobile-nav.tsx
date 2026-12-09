"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogOut, Menu, X } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { NavList, type ShellNavItem } from "@/components/layout/nav-list";

export function MobileNav({
  items,
  name,
  signOut,
}: {
  items: ShellNavItem[];
  name: string;
  signOut: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    // Close the menu after navigating.
    setLastPath(pathname);
    setOpen(false);
  }

  return (
    <div className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur md:hidden">
      <div className="flex items-center justify-between px-4 py-2.5">
        <Link href="/home" className="flex items-center gap-2">
          <LogoMark className="h-8 w-8" />
          <span className="font-display text-lg font-bold">CCMGS</span>
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
          className="rounded-[var(--radius-md)] border border-border p-2"
        >
          {open ? <X aria-hidden className="h-5 w-5" /> : <Menu aria-hidden className="h-5 w-5" />}
        </button>
      </div>
      {open ? (
        <nav id="mobile-menu" aria-label="Main" className="max-h-[75vh] overflow-y-auto border-t border-border px-3 py-4">
          <NavList items={items} />
          <div className="mt-4 flex items-center justify-between border-t border-border px-3 pt-3 text-sm">
            <span className="truncate text-muted-foreground">{name}</span>
            <form action={signOut}>
              <button type="submit" className="inline-flex items-center gap-1.5 font-medium text-primary">
                <LogOut aria-hidden className="h-4 w-4" /> Sign out
              </button>
            </form>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
