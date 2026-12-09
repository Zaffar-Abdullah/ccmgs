import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, Bell, CalendarDays, Users } from "lucide-react";
import { Badge, Card, EmptyState, StatusBadge } from "@/components/ui/display";
import { buttonClass } from "@/components/ui/button";
import { requireViewer } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Home" };

type MyClub = { club_id: string; clubs: { name: string; slug: string } | null };
type MyRegistration = { status: string; events: { id: string; title: string; starts_at: string; status: string } | null };

function greeting(date: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(date));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function HomePage() {
  const viewer = await requireViewer();
  if (viewer.account_status !== "active") redirect("/account");
  const supabase = await createClient();
  const clubsOn = isModuleEnabled("clubs");
  const eventsOn = isModuleEnabled("events");
  const now = new Date();

  const [clubsRes, regsRes, unreadRes, certRes] = await Promise.all([
    clubsOn
      ? supabase.from("club_memberships").select("club_id, clubs(name, slug)").eq("user_id", viewer.user_id).eq("status", "active")
      : Promise.resolve({ data: [] }),
    eventsOn
      ? supabase
          .from("event_registrations")
          .select("status, events(id, title, starts_at, status)")
          .eq("user_id", viewer.user_id)
          .in("status", ["confirmed", "waitlisted"])
      : Promise.resolve({ data: [] }),
    eventsOn
      ? supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", viewer.user_id).is("read_at", null)
      : Promise.resolve({ count: 0 }),
    eventsOn
      ? supabase.from("certificates").select("id", { count: "exact", head: true }).eq("user_id", viewer.user_id).eq("status", "valid")
      : Promise.resolve({ count: 0 }),
  ]);

  const myClubs = ((clubsRes.data ?? []) as unknown as MyClub[]).filter((c) => c.clubs);
  const upcoming = ((regsRes.data ?? []) as unknown as MyRegistration[])
    .filter((r) => r.events && r.events.status === "published" && new Date(r.events.starts_at) >= now)
    .sort((a, b) => a.events!.starts_at.localeCompare(b.events!.starts_at))
    .slice(0, 5);
  const unread = ("count" in unreadRes ? unreadRes.count : 0) ?? 0;
  const certificates = ("count" in certRes ? certRes.count : 0) ?? 0;
  const firstName = (viewer.full_name ?? "").split(" ")[0] || "there";

  const tiles = [
    clubsOn && { href: "/my/clubs", icon: Users, label: "My clubs", value: myClubs.length },
    eventsOn && { href: "/my/events", icon: CalendarDays, label: "Upcoming events", value: upcoming.length },
    eventsOn && { href: "/notifications", icon: Bell, label: "Unread notifications", value: unread },
    eventsOn && { href: "/my/certificates", icon: Award, label: "Certificates", value: certificates },
  ].filter(Boolean) as { href: string; icon: typeof Users; label: string; value: number }[];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-muted-foreground">{greeting(now)},</p>
        <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">{firstName}</h1>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} className="group rounded-[var(--radius-lg)] border border-border bg-surface p-4 hover:border-primary">
            <t.icon aria-hidden className="h-5 w-5 text-primary" />
            <p className="mt-3 font-display text-3xl font-bold tabular-nums">{t.value}</p>
            <p className="text-sm text-muted-foreground group-hover:text-foreground">{t.label}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {eventsOn ? (
          <Card title="Your next events" actions={<Link href="/events" className="text-sm font-semibold text-primary hover:underline">All events</Link>}>
            {upcoming.length === 0 ? (
              <EmptyState title="No upcoming registrations" action={<Link href="/events" className={buttonClass("secondary", "sm")}>Find an event</Link>}>
                Events you register for appear here with their date and your seat status.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {upcoming.map((r) => (
                  <li key={r.events!.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link href={`/events/${r.events!.id}`} className="block truncate font-medium hover:text-primary">
                        {r.events!.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">{formatDateTime(r.events!.starts_at)}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}

        <div className="space-y-6">
          {viewer.roles.length > 0 ? (
            <Card title="Clubs you lead">
              <ul className="divide-y divide-border">
                {viewer.roles.map((role) => (
                  <li key={`${role.club_id}-${role.role}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href={`/clubs/${role.club_id}`} className="font-medium hover:text-primary">
                      {role.club_name}
                    </Link>
                    <Badge tone={role.role === "head" ? "info" : "neutral"}>{role.role === "head" ? "Club Head" : "Moderator"}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {clubsOn ? (
            <Card title="Your clubs" actions={<Link href="/directory" className="text-sm font-semibold text-primary hover:underline">Directory</Link>}>
              {myClubs.length === 0 ? (
                <p className="text-sm text-muted-foreground">You have not joined a club yet. Browse the directory and apply to one that is recruiting.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {myClubs.map((c) => (
                    <li key={c.club_id}>
                      <Link href={`/clubs/${c.club_id}`} className="inline-flex rounded-full border border-border px-3 py-1 text-sm hover:border-primary">
                        {c.clubs!.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
