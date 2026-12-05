import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/fields";
import { Card, EmptyState, Stat, StatusBadge, Table, Td } from "@/components/ui/display";
import { LinkButton } from "@/components/ui/button";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { changeCertificateAction, issueCertificatesAction } from "@/modules/certificates/actions";
import { manualCheckInAction, organizerCancelAction, setEventStatusAction } from "@/modules/events/actions";
import { EventForm, type EventRow } from "@/modules/events/components/event-form";

export const metadata = { title: "Manage event" };

type Participant = {
  registration_id: string; full_name: string | null; student_id: string | null; email: string | null; status: string;
  registered_at: string; checked_in_at: string | null; check_in_method: string | null;
};
type Cert = { id: string; certificate_no: string; recipient_name_snapshot: string; status: string; issued_at: string };

export default async function ManageEventPage({ params }: { params: Promise<{ clubId: string; eventId: string }> }) {
  const { clubId, eventId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const manage = can(club, "events.manage") || club.isAdmin;
  const checkin = can(club, "events.checkin");
  const certs = can(club, "certificates.manage") || club.isAdmin;
  if (!manage && !checkin) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("id, club_id, title, description, venue_id, location_text, starts_at, ends_at, registration_opens_at, registration_closes_at, capacity, waitlist_enabled, visibility, status, certificates_enabled")
    .eq("id", eventId)
    .eq("club_id", clubId)
    .maybeSingle();
  const event = data as EventRow | null;
  if (!event) notFound();
  const path = `/clubs/${clubId}/events/${eventId}`;
  const [{ data: participants }, { data: venues }, { data: certificates }, { data: feedback }] = await Promise.all([
    supabase.rpc("list_event_participants", { p_event_id: eventId }),
    manage ? supabase.from("venues").select("id, name").eq("is_active", true).order("name") : Promise.resolve({ data: [] }),
    certs ? supabase.from("certificates").select("id, certificate_no, recipient_name_snapshot, status, issued_at").eq("event_id", eventId).order("certificate_no") : Promise.resolve({ data: [] }),
    manage ? supabase.from("event_feedback").select("rating").eq("event_id", eventId) : Promise.resolve({ data: [] }),
  ]);
  const people = (participants ?? []) as Participant[];
  const confirmed = people.filter((p) => p.status === "confirmed").length;
  const attended = people.filter((p) => p.checked_in_at).length;
  const ratings = ((feedback ?? []) as { rating: number }[]).map((f) => f.rating);
  const avg = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2) : "—";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{event.title}</h2>
          <p className="text-sm text-muted-foreground">{formatDateTime(event.starts_at)} – {formatDateTime(event.ends_at)} · <StatusBadge status={event.status} /></p>
        </div>
        <div className="flex flex-wrap gap-2">
          {event.status === "published" && (checkin || manage) ? <LinkButton href={`${path}/check-in`}>Open check-in scanner</LinkButton> : null}
          <LinkButton href={`/events/${eventId}`} variant="secondary">Public view</LinkButton>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Confirmed" value={confirmed} hint={event.capacity ? `of ${event.capacity}` : "no limit"} />
        <Stat label="Waitlisted" value={people.filter((p) => p.status === "waitlisted").length} />
        <Stat label="Attended" value={attended} />
        <Stat label="Average rating" value={avg} hint={`${ratings.length} responses`} />
      </div>

      {manage && (event.status === "draft" || event.status === "published") ? (
        <Card title="Lifecycle">
          <div className="flex flex-wrap gap-4">
            {event.status === "draft" ? (
              <ActionForm action={setEventStatusAction} inline>
                <input type="hidden" name="id" value={eventId} /><input type="hidden" name="club_id" value={clubId} />
                <input type="hidden" name="action" value="publish" /><input type="hidden" name="reason" value="" />
                <SubmitButton>Publish</SubmitButton>
              </ActionForm>
            ) : (
              <ActionForm action={setEventStatusAction} inline>
                <input type="hidden" name="id" value={eventId} /><input type="hidden" name="club_id" value={clubId} />
                <input type="hidden" name="action" value="complete" /><input type="hidden" name="reason" value="" />
                <SubmitButton variant="secondary">Mark completed</SubmitButton>
              </ActionForm>
            )}
            <ActionForm action={setEventStatusAction} inline>
              <input type="hidden" name="id" value={eventId} /><input type="hidden" name="club_id" value={clubId} />
              <input type="hidden" name="action" value="cancel" />
              <Input name="reason" placeholder="Reason for cancelling" className="h-10 w-56" required />
              <SubmitButton variant="danger">Cancel event</SubmitButton>
            </ActionForm>
          </div>
        </Card>
      ) : null}

      <Card title="Participants" actions={manage || can(club, "reports.view") ? <a className="text-sm text-primary hover:underline" href={`/api/reports/export?kind=event_participants&id=${eventId}`}>Download CSV</a> : null}>
        {people.length === 0 ? <EmptyState title="No registrations yet" /> : (
          <Table head={["Name", "Student ID", "Status", "Registered", "Checked in", "Actions"]}>
            {people.map((p) => (
              <tr key={p.registration_id}>
                <Td>{p.full_name}{p.email ? <span className="block text-xs text-muted-foreground">{p.email}</span> : null}</Td>
                <Td>{p.student_id}</Td>
                <Td><StatusBadge status={p.status} /></Td>
                <Td>{formatDateTime(p.registered_at)}</Td>
                <Td>{p.checked_in_at ? `${formatDateTime(p.checked_in_at)} (${p.check_in_method})` : "—"}</Td>
                <Td className="min-w-64">
                  <div className="space-y-2">
                    {p.status === "confirmed" && !p.checked_in_at && ["published", "completed"].includes(event.status) && (checkin || manage) ? (
                      <ActionForm action={manualCheckInAction} inline>
                        <input type="hidden" name="registration_id" value={p.registration_id} /><input type="hidden" name="path" value={path} />
                        <Input name="reason" placeholder="Why manual?" className="h-8 w-32" required />
                        <SubmitButton size="sm" variant="secondary">Check in</SubmitButton>
                      </ActionForm>
                    ) : null}
                    {manage && p.status !== "cancelled" && !p.checked_in_at && event.status === "published" ? (
                      <ActionForm action={organizerCancelAction} inline>
                        <input type="hidden" name="registration_id" value={p.registration_id} /><input type="hidden" name="path" value={path} />
                        <Input name="reason" placeholder="Reason" className="h-8 w-32" required />
                        <SubmitButton size="sm" variant="ghost">Remove</SubmitButton>
                      </ActionForm>
                    ) : null}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {certs && event.certificates_enabled ? (
        <Card
          title="Certificates"
          actions={event.status === "completed" ? (
            <ActionForm action={issueCertificatesAction} inline>
              <input type="hidden" name="event_id" value={eventId} /><input type="hidden" name="path" value={path} />
              <SubmitButton size="sm">Issue to all attendees</SubmitButton>
            </ActionForm>
          ) : null}
        >
          {event.status !== "completed" ? <p className="mb-3 text-sm text-muted-foreground">Mark the event completed to issue certificates. Only checked-in attendees are eligible.</p> : null}
          {((certificates ?? []) as Cert[]).length === 0 ? <EmptyState title="No certificates issued yet" /> : (
            <Table head={["Number", "Name", "Status", "Issued", "Actions"]}>
              {((certificates ?? []) as Cert[]).map((c) => (
                <tr key={c.id}>
                  <Td><Link className="text-primary hover:underline" href={`/api/certificates/${c.id}/pdf`}>{c.certificate_no}</Link></Td>
                  <Td>{c.recipient_name_snapshot}</Td>
                  <Td><StatusBadge status={c.status} /></Td>
                  <Td>{formatDateTime(c.issued_at)}</Td>
                  <Td className="min-w-72">
                    {c.status === "valid" ? (
                      <ActionForm action={changeCertificateAction} inline>
                        <input type="hidden" name="certificate_id" value={c.id} /><input type="hidden" name="path" value={path} />
                        <select name="action" className="h-8 rounded-[var(--radius-md)] border border-border px-2 text-sm" aria-label="Certificate action">
                          <option value="reissue">reissue</option>
                          <option value="revoke">revoke</option>
                        </select>
                        <Input name="reason" placeholder="Reason" className="h-8 w-32" required />
                        <SubmitButton size="sm" variant="secondary">Apply</SubmitButton>
                      </ActionForm>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      ) : null}

      {manage && (event.status === "draft" || event.status === "published") ? (
        <Card title="Edit event">
          <EventForm clubId={clubId} event={event} venues={(venues ?? []) as { id: string; name: string }[]} />
        </Card>
      ) : null}
    </div>
  );
}
