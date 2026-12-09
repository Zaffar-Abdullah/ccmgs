import Link from "next/link";
import { isModuleEnabled } from "@/lib/env";
import { getViewer } from "@/lib/auth/context";
import { buttonClass } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export async function PublicHeader() {
  const viewer = await getViewer();
  return (
    <header className="border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" aria-label="CCMGS home">
          <Logo />
        </Link>
        <nav aria-label="Public" className="flex items-center gap-1 text-sm sm:gap-2">
          {isModuleEnabled("clubs") ? (
            <Link href="/directory" className="hidden rounded-[var(--radius-md)] px-3 py-2 text-foreground hover:bg-surface-muted sm:block">
              Clubs
            </Link>
          ) : null}
          {isModuleEnabled("events") ? (
            <Link href="/verify" className="hidden rounded-[var(--radius-md)] px-3 py-2 text-foreground hover:bg-surface-muted sm:block">
              Verify certificate
            </Link>
          ) : null}
          {viewer ? (
            <Link href="/home" className={buttonClass("primary", "sm", "whitespace-nowrap")}>
              Open app
            </Link>
          ) : (
            <>
              <Link href="/login" className="whitespace-nowrap rounded-[var(--radius-md)] px-3 py-2 text-foreground hover:bg-surface-muted">
                Sign in
              </Link>
              <Link href="/signup" className={buttonClass("primary", "sm", "whitespace-nowrap")}>
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
