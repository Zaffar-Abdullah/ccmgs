import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, EmptyState, StatusBadge, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { EventForm } from "@/modules/events/components/event-form";

export const metadata = { title: "Club events" };

type Row = { id: string; title: string; starts_at: string; status: string; capacity: number | null };

export default async function ClubEventsPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const manage = can(club, "events.manage");
  const checkin = can(club, "events.checkin");
  const supabase = await createClient();
  const [{ data }, { data: venues }] = await Promise.all([
    supabase.from("events").select("id, title, starts_at, status, capacity").eq("club_id", clubId).order("starts_at", { ascending: false }).limit(100),
    manage ? supabase.from("venues").select("id, name").eq("is_active", true).order("name") : Promise.resolve({ data: [] }),
  ]);
  const events = (data ?? []) as Row[];

  return (
    <div className="space-y-6">
      {manage && club.status === "active" ? (
        <Card title="Create an event">
          <EventForm clubId={clubId} venues={(venues ?? []) as { id: string; name: string }[]} />
        </Card>
      ) : null}
      {events.length === 0 ? <EmptyState title="No events yet" /> : (
        <Table head={["Event", "Starts", "Capacity", "Status", ""]}>
          {events.map((e) => (
            <tr key={e.id}>
              <Td className="font-medium">{e.title}</Td>
              <Td>{formatDateTime(e.starts_at)}</Td>
              <Td>{e.capacity ?? "No limit"}</Td>
              <Td><StatusBadge status={e.status} /></Td>
              <Td>
                {manage || checkin ? (
                  <Link className="text-primary hover:underline" href={`/clubs/${clubId}/events/${e.id}`}>Manage</Link>
                ) : (
                  <Link className="text-primary hover:underline" href={`/events/${e.id}`}>View</Link>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
