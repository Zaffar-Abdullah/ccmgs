import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <section className="relative hidden overflow-hidden bg-ink p-10 text-white lg:flex lg:flex-col">
        <Link href="/" aria-label="CCMGS home">
          <Logo tone="light" />
        </Link>
        <div className="mt-auto max-w-md">
          <p className="font-display text-3xl font-bold leading-tight">
            Clubs, memberships, events and certificates. One university account.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-white/70">
            Sign up with your university email. After an administrator approves your account, you can join clubs and
            register for events.
          </p>
        </div>
        <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 opacity-[0.12]">
          <path d="M147.6 91.3 A50 50 0 1 1 125 56.7" fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
          <circle cx="141" cy="71.3" r="11" fill="var(--color-marigold)" />
        </svg>
      </section>
      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-8 inline-block lg:hidden" aria-label="CCMGS home">
            <Logo />
          </Link>
          <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-6 shadow-[0_12px_40px_-24px_rgba(12,42,37,0.3)] sm:p-8">
            {children}
          </div>
        </div>
      </section>
    </main>
  );
}
