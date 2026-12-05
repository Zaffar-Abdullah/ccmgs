import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { QrScanner } from "@/modules/events/components/qr-scanner";

export const metadata = { title: "Check-in scanner" };

export default async function CheckInPage({ params }: { params: Promise<{ clubId: string; eventId: string }> }) {
  const { clubId, eventId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club || !(can(club, "events.checkin") || can(club, "events.manage"))) notFound();
  const supabase = await createClient();
  const { data: event } = await supabase.from("events").select("id, title, status").eq("id", eventId).eq("club_id", clubId).maybeSingle();
  if (!event) notFound();
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-semibold">Check-in: {event.title as string}</h2>
        <Link href={`/clubs/${clubId}/events/${eventId}`} className="text-sm text-primary hover:underline">← Back to event</Link>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        Ask each student to open their event page and tap &quot;Show my check-in QR&quot;. Each code works once. Use manual check-in on the event page if a phone fails.
      </p>
      <QrScanner eventId={eventId} />
    </div>
  );
}
