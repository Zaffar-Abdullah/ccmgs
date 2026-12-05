import Link from "next/link";
import { isModuleEnabled } from "@/lib/env";
import { getViewer } from "@/lib/auth/context";
import { buttonClass } from "@/components/ui/button";

export async function PublicHeader() {
  const viewer = await getViewer();
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="text-lg font-semibold text-primary">
          CCMGS
        </Link>
        <nav aria-label="Public" className="flex items-center gap-3 text-sm">
          {isModuleEnabled("clubs") ? (
            <Link href="/directory" className="text-foreground hover:text-primary">
              Clubs
            </Link>
          ) : null}
          {isModuleEnabled("events") ? (
            <Link href="/verify" className="text-foreground hover:text-primary">
              Verify certificate
            </Link>
          ) : null}
          {viewer ? (
            <Link href="/home" className={buttonClass("primary", "sm")}>
              Open app
            </Link>
          ) : (
            <>
              <Link href="/login" className="text-foreground hover:text-primary">
                Sign in
              </Link>
              <Link href="/signup" className={buttonClass("primary", "sm")}>
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
