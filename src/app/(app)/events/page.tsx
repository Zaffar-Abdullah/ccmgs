import Link from "next/link";
import { Badge, EmptyState, PageHeader, StatusBadge } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Events" };

type Row = { id: string; title: string; starts_at: string; status: string; visibility: string; location_text: string | null; clubs: { name: string } | null };

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ past?: string }> }) {
  await requireActiveViewer();
  const { past } = await searchParams;
  const showPast = past === "1";
  const supabase = await createClient();
  // RLS returns only events this viewer may see.
  let query = supabase.from("events").select("id, title, starts_at, status, visibility, location_text, clubs(name)").neq("status", "draft").limit(60);
  query = showPast
    ? query.lt("ends_at", new Date().toISOString()).order("starts_at", { ascending: false })
    : query.gte("ends_at", new Date().toISOString()).order("starts_at", { ascending: true });
  const { data } = await query;
  const events = (data ?? []) as unknown as Row[];
  return (
    <div>
      <PageHeader
        title="Events"
        description="Events from your clubs, plus events open to every approved student."
        actions={<Link href={showPast ? "/events" : "/events?past=1"} className="text-sm text-primary hover:underline">{showPast ? "Upcoming events" : "Past events"}</Link>}
      />
      {events.length === 0 ? <EmptyState title={showPast ? "No past events" : "No upcoming events"} /> : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/events/${e.id}`} className="block rounded-[var(--radius-lg)] border border-border bg-surface p-4 hover:border-primary">
                <p className="text-xs text-muted-foreground">{e.clubs?.name}</p>
                <p className="mt-1 font-semibold">{e.title}</p>
                <p className="mt-1 text-sm">{formatDateTime(e.starts_at)}{e.location_text ? ` · ${e.location_text}` : ""}</p>
                <div className="mt-2 flex gap-2">
                  {e.status !== "published" ? <StatusBadge status={e.status} /> : null}
                  <Badge>{e.visibility === "campus" ? "Open to all students" : "Members only"}</Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
