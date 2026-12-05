"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export function MobileNav({
  items,
  name,
  signOut,
}: {
  items: { href: string; label: string }[];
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
    <div className="border-b border-border bg-surface md:hidden">
      <div className="flex items-center justify-between px-4 py-3">
        <Link href="/home" className="text-lg font-semibold text-primary">
          CCMGS
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((v) => !v)}
          className="rounded-[var(--radius-md)] border border-border px-3 py-1 text-sm"
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      {open ? (
        <nav id="mobile-menu" aria-label="Main" className="border-t border-border px-4 py-3">
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="block rounded-[var(--radius-md)] px-3 py-2 text-sm hover:bg-accent">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-border pt-3 text-sm">
            <p className="text-muted-foreground">{name}</p>
            <form action={signOut}>
              <button type="submit" className="mt-1 text-primary hover:underline">
                Sign out
              </button>
            </form>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
