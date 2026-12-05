import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Select, Textarea } from "@/components/ui/fields";
import { Alert, Badge, Card, PageHeader, StatusBadge } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { cancelRegistrationAction, registerAction, submitFeedbackAction } from "@/modules/events/actions";
import { TicketQr } from "@/modules/events/components/ticket-qr";

type EventRow = {
  id: string; club_id: string; title: string; description: string | null; location_text: string | null; starts_at: string; ends_at: string;
  registration_opens_at: string | null; registration_closes_at: string | null; published_at: string | null; status: string; visibility: string;
  cancel_reason: string | null; capacity: number | null; clubs: { name: string } | null; venues: { name: string } | null;
};

export default async function EventPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const viewer = await requireActiveViewer();
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("id, club_id, title, description, location_text, starts_at, ends_at, registration_opens_at, registration_closes_at, published_at, status, visibility, cancel_reason, capacity, clubs(name), venues(name)")
    .eq("id", eventId)
    .maybeSingle();
  const event = data as unknown as EventRow | null;
  if (!event) notFound();
  const [{ data: reg }, { data: counts }, { data: attendance }, { data: cert }] = await Promise.all([
    supabase.rpc("get_my_registration", { p_event_id: eventId }),
    supabase.rpc("get_event_counts", { p_event_id: eventId }),
    supabase.from("event_attendance").select("id").eq("event_id", eventId).eq("user_id", viewer.user_id).maybeSingle(),
    supabase.from("certificates").select("id").eq("event_id", eventId).eq("user_id", viewer.user_id).eq("status", "valid").maybeSingle(),
  ]);
  const myReg = reg as { status: string; waitlist_position: number | null } | null;
  const c = counts as { confirmed: number; waitlisted: number; capacity: number | null };
  const manager = viewer.is_admin || viewer.roles.some((r) => r.club_id === event.club_id && (r.permissions.includes("events.manage") || r.permissions.includes("events.checkin")));

  return (
    <div className="space-y-6">
      <PageHeader
        title={event.title}
        description={`${event.clubs?.name ?? ""} · ${formatDateTime(event.starts_at)} – ${formatDateTime(event.ends_at)}`}
        actions={manager ? <Link href={`/clubs/${event.club_id}/events/${event.id}`} className="text-sm text-primary hover:underline">Manage event</Link> : null}
      />
      {event.status === "cancelled" ? <Alert tone="danger" title="This event was cancelled">{event.cancel_reason}</Alert> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-2">
          <div className="mb-3 flex flex-wrap gap-2">
            <StatusBadge status={event.status} />
            <Badge>{event.visibility === "campus" ? "Open to all students" : "Members only"}</Badge>
          </div>
          <p className="text-sm">Place: {[event.venues?.name, event.location_text].filter(Boolean).join(" · ") || "To be announced"}</p>
          <p className="mt-1 text-sm">Seats: {c.confirmed}{c.capacity ? ` of ${c.capacity}` : " (no limit)"}{c.waitlisted ? ` · ${c.waitlisted} on waitlist` : ""}</p>
          {event.registration_closes_at ? <p className="mt-1 text-sm">Registration closes {formatDateTime(event.registration_closes_at)}</p> : null}
          {event.description ? <p className="mt-4 whitespace-pre-line text-sm">{event.description}</p> : null}
        </Card>
        <Card title="Your registration">
          {myReg ? (
            <div className="space-y-4">
              <p className="text-sm">Status: <StatusBadge status={myReg.status} />{myReg.waitlist_position ? ` · position ${myReg.waitlist_position} on the waitlist` : ""}</p>
              {attendance ? <Alert tone="success">You attended this event.</Alert> : null}
              {myReg.status === "confirmed" && event.status === "published" && !attendance ? <TicketQr eventId={event.id} /> : null}
              {event.status === "published" && !attendance ? (
                <ActionForm action={cancelRegistrationAction}>
                  <input type="hidden" name="event_id" value={event.id} />
                  <SubmitButton variant="secondary" size="sm">Cancel my registration</SubmitButton>
                </ActionForm>
              ) : null}
            </div>
          ) : event.status === "published" ? (
            <ActionForm action={registerAction}>
              <input type="hidden" name="event_id" value={event.id} />
              <SubmitButton>Register</SubmitButton>
            </ActionForm>
          ) : (
            <p className="text-sm text-muted-foreground">Registration is not open.</p>
          )}
          {cert ? <p className="mt-4 text-sm"><Link href="/my/certificates" className="text-primary hover:underline">Your certificate is ready</Link></p> : null}
        </Card>
      </div>
      {attendance ? (
        <Card title="Feedback">
          <ActionForm action={submitFeedbackAction}>
            <input type="hidden" name="event_id" value={event.id} />
            <Field label="Rating" name="rating">
              <Select name="rating" defaultValue="5" className="w-40">
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}
              </Select>
            </Field>
            <Field label="Comment (optional)" name="comment"><Textarea name="comment" maxLength={1000} rows={3} /></Field>
            <SubmitButton variant="secondary">Send feedback</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}
    </div>
  );
}
