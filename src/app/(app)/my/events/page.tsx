import Link from "next/link";
import { EmptyState, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "My events" };

type Row = { id: string; status: string; registered_at: string; events: { id: string; title: string; starts_at: string; status: string } | null };

export default async function MyEventsPage() {
  const viewer = await requireActiveViewer();
  const supabase = await createClient();
  const { data } = await supabase
    .from("event_registrations")
    .select("id, status, registered_at, events(id, title, starts_at, status)")
    .eq("user_id", viewer.user_id)
    .order("registered_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div>
      <PageHeader title="My events" description="Your registrations, waitlist places and past events." />
      {rows.length === 0 ? <EmptyState title="You have not registered for any events" action={<Link href="/events" className="text-primary hover:underline">Browse events</Link>} /> : (
        <Table head={["Event", "Starts", "Event status", "My registration"]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td>{r.events ? <Link className="text-primary hover:underline" href={`/events/${r.events.id}`}>{r.events.title}</Link> : "—"}</Td>
              <Td>{formatDateTime(r.events?.starts_at)}</Td>
              <Td>{r.events ? <StatusBadge status={r.events.status} /> : null}</Td>
              <Td><StatusBadge status={r.status} /></Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
