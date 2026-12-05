import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { isModuleEnabled } from "@/lib/env";

export default function LandingPage() {
  return (
    <div className="py-10">
      <section className="max-w-3xl">
        <p className="text-sm font-medium uppercase tracking-wide text-primary">Department club platform</p>
        <h1 className="mt-2 text-3xl font-semibold leading-tight sm:text-4xl">
          One trusted place for clubs, memberships, events and certificates.
        </h1>
        <p className="mt-4 text-muted-foreground">
          Students join clubs with a verified university account. Club Heads run their clubs. The department keeps
          oversight with a full audit trail.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/signup" className={buttonClass("primary")}>
            Create an account
          </Link>
          <Link href="/login" className={buttonClass("secondary")}>
            Sign in
          </Link>
          {isModuleEnabled("clubs") ? (
            <Link href="/directory" className={buttonClass("ghost")}>
              Browse clubs
            </Link>
          ) : null}
        </div>
      </section>
      <section className="mt-12 grid gap-4 sm:grid-cols-3">
        {[
          ["Verified accounts", "Sign up with your university email, confirm it, and get approved by the department."],
          ["Club-scoped roles", "Heads and Moderators act only inside the clubs they are assigned to."],
          ["Verifiable records", "Attendance is recorded by QR check-in, and certificates can be verified publicly."],
        ].map(([title, text]) => (
          <div key={title} className="rounded-[var(--radius-lg)] border border-border bg-surface p-5">
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
