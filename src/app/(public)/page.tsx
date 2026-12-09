import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { LogoMark } from "@/components/brand/logo";
import { isModuleEnabled } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { goToCertificateAction } from "@/modules/certificates/verify-action";

type PublicClub = { id: string; slug: string; name: string; tagline: string | null; recruiting: boolean; member_count: number };

const STEPS = [
  { title: "Sign up with your university email", text: "Only the department's email domains can register. An administrator approves each account." },
  { title: "Join the clubs you care about", text: "Apply from the directory. The Club Head reviews your application and adds you to the club." },
  { title: "Register for events", text: "Seats are counted by the database, so an event never overbooks. When it is full you join the waitlist." },
  { title: "Check in with your ticket", text: "Show the QR code on your phone at the door. Each ticket works once." },
  { title: "Receive a certificate anyone can verify", text: "Every certificate carries a code. Scanning it opens a public page that confirms it is genuine." },
];

const ROLES = [
  { who: "Students", does: "Join clubs, follow notices, chat with members, attend events and keep their certificates in one place." },
  { who: "Club Heads and Moderators", does: "Review applications, manage members, post notices, plan meetings and tasks, run events and check-in." },
  { who: "The department", does: "Approves accounts and clubs, books venues, reads reports and keeps a complete audit trail." },
];

async function loadClubs(): Promise<PublicClub[]> {
  if (!isModuleEnabled("clubs")) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_public_clubs");
  return (data ?? []) as PublicClub[];
}

export default async function LandingPage() {
  const clubs = await loadClubs();
  const members = clubs.reduce((sum, c) => sum + Number(c.member_count), 0);
  const recruiting = clubs.filter((c) => c.recruiting).length;

  return (
    <div className="space-y-20 pb-8 pt-4">
      <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-[3.6rem]">
            Every club in the department, run in the open.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
            CCMGS brings memberships, notices, chat, events, attendance and certificates into one place, with clear
            roles for students, club leaders and the department.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className={buttonClass("primary", "md", "h-11 px-5 text-base")}>
              Create your account
            </Link>
            {isModuleEnabled("clubs") ? (
              <Link href="/directory" className={buttonClass("secondary", "md", "h-11 px-5 text-base")}>
                Browse clubs
              </Link>
            ) : null}
          </div>
          {clubs.length > 0 ? (
            <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-4">
              <div>
                <dt className="text-sm text-muted-foreground">Active clubs</dt>
                <dd className="font-display text-3xl font-bold tabular-nums">{clubs.length}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Club members</dt>
                <dd className="font-display text-3xl font-bold tabular-nums">{members}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Recruiting now</dt>
                <dd className="font-display text-3xl font-bold tabular-nums">{recruiting}</dd>
              </div>
            </dl>
          ) : null}
        </div>

        {isModuleEnabled("events") ? (
          <div className="relative">
            <div aria-hidden className="absolute inset-0 hidden -rotate-2 scale-[1.03] rounded-[1.4rem] bg-accent sm:block" />
            <div className="relative rounded-[1.1rem] border border-border bg-surface p-6 shadow-[0_20px_50px_-24px_rgba(12,42,37,0.35)] sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-primary">Certificate check</p>
                  <h2 className="mt-1 font-display text-2xl font-bold leading-snug">Is this certificate genuine?</h2>
                </div>
                <LogoMark className="h-14 w-14" />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Every CCMGS certificate has a QR code and a 32-character code. Type the code to see whether it is valid,
                revoked or replaced. No account needed.
              </p>
              <form action={goToCertificateAction} className="mt-5 space-y-3">
                <label htmlFor="landing-code" className="text-sm font-medium">
                  Verification code
                </label>
                <input
                  id="landing-code"
                  name="code"
                  required
                  maxLength={64}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="32 letters and digits"
                  className="block w-full rounded-[var(--radius-md)] border border-border bg-background px-3 py-2.5 font-mono text-sm tracking-wide focus:border-ring"
                />
                <button className={buttonClass("primary", "md", "w-full")}>Verify certificate</button>
              </form>
            </div>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="how-heading">
        <h2 id="how-heading" className="font-display text-2xl font-bold sm:text-3xl">
          From sign-up to certificate
        </h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-5">
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative md:pr-2">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-primary font-display text-sm font-bold text-white">
                {i + 1}
              </span>
              <h3 className="mt-3 text-base font-semibold leading-snug">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="roles-heading" className="rounded-[1.1rem] bg-ink px-6 py-10 text-white sm:px-10">
        <h2 id="roles-heading" className="font-display text-2xl font-bold sm:text-3xl">
          Built around who does what
        </h2>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          {ROLES.map((role) => (
            <div key={role.who} className="border-l-2 border-marigold pl-4">
              <h3 className="text-lg font-semibold">{role.who}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/75">{role.does}</p>
            </div>
          ))}
        </div>
      </section>

      {clubs.length > 0 ? (
        <section aria-labelledby="clubs-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="clubs-heading" className="font-display text-2xl font-bold sm:text-3xl">
              Clubs on CCMGS
            </h2>
            <Link href="/directory" className="text-sm font-semibold text-primary hover:underline">
              See all clubs
            </Link>
          </div>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {clubs.slice(0, 6).map((club) => (
              <li key={club.id}>
                <Link
                  href={`/directory/${club.slug}`}
                  className="flex h-full flex-col rounded-[var(--radius-lg)] border border-border bg-surface p-5 hover:border-primary"
                >
                  <span className="font-display text-lg font-semibold">{club.name}</span>
                  {club.tagline ? <span className="mt-1 text-sm text-muted-foreground">{club.tagline}</span> : null}
                  <span className="mt-auto flex items-center gap-3 pt-4 text-xs text-muted-foreground">
                    <span>{club.member_count} members</span>
                    {club.recruiting ? <span className="rounded-full bg-marigold-soft px-2 py-0.5 font-medium text-warning">Recruiting</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
