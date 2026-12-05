import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { Card, EmptyState, StatusBadge } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { recordAttendanceAction, saveMeetingAction, setMeetingStatusAction } from "@/modules/meetings/actions";

export const metadata = { title: "Meetings" };

type Meeting = { id: string; title: string; agenda: string | null; location: string | null; starts_at: string; ends_at: string; status: string; minutes: string | null };
type Person = { user_id: string; full_name: string | null; role: string };
type Att = { user_id: string; status: string };

export default async function MeetingsPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const manage = can(club, "meetings.manage");
  const supabase = await createClient();
  const { data } = await supabase
    .from("club_meetings")
    .select("id, title, agenda, location, starts_at, ends_at, status, minutes")
    .eq("club_id", clubId)
    .order("starts_at", { ascending: false })
    .limit(30);
  const meetings = (data ?? []) as Meeting[];
  const people = manage ? (((await supabase.rpc("list_club_people", { p_club_id: clubId })).data ?? []) as Person[]) : [];
  const attendance = new Map<string, Att[]>();
  if (manage) {
    await Promise.all(
      meetings.filter((m) => m.status !== "cancelled").slice(0, 5).map(async (m) => {
        const { data: rows } = await supabase.rpc("get_meeting_attendance", { p_meeting_id: m.id });
        attendance.set(m.id, (rows ?? []) as Att[]);
      }),
    );
  }

  return (
    <div className="space-y-6">
      {manage ? (
        <Card title="Schedule a meeting">
          <ActionForm action={saveMeetingAction} resetOnSuccess>
            <input type="hidden" name="club_id" value={clubId} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" name="title"><Input name="title" required maxLength={150} /></Field>
              <Field label="Location" name="location"><Input name="location" maxLength={200} /></Field>
              <Field label="Starts" name="starts_at"><Input name="starts_at" type="datetime-local" required /></Field>
              <Field label="Ends" name="ends_at"><Input name="ends_at" type="datetime-local" required /></Field>
            </div>
            <Field label="Agenda" name="agenda"><Textarea name="agenda" rows={3} maxLength={5000} /></Field>
            <SubmitButton>Schedule</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}
      {meetings.length === 0 ? <EmptyState title="No meetings yet" /> : meetings.map((m) => {
        const att = new Map((attendance.get(m.id) ?? []).map((a) => [a.user_id, a.status]));
        return (
          <Card key={m.id} title={m.title} actions={<StatusBadge status={m.status} />}>
            <p className="text-sm text-muted-foreground">{formatDateTime(m.starts_at)} – {formatDateTime(m.ends_at)}{m.location ? ` · ${m.location}` : ""}</p>
            {m.agenda ? <p className="mt-2 whitespace-pre-line text-sm">{m.agenda}</p> : null}
            {m.minutes ? <><h3 className="mt-3 text-sm font-semibold">Minutes</h3><p className="whitespace-pre-line text-sm">{m.minutes}</p></> : null}
            {manage && m.status !== "cancelled" && attendance.has(m.id) ? (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm text-primary">Record attendance ({att.size} recorded)</summary>
                <ActionForm action={recordAttendanceAction} className="mt-3 space-y-2">
                  <input type="hidden" name="meeting_id" value={m.id} />
                  <input type="hidden" name="club_id" value={clubId} />
                  {people.map((p) => (
                    <div key={p.user_id} className="flex items-center justify-between gap-3 text-sm">
                      <span>{p.full_name}</span>
                      <Select name={`att_${p.user_id}`} defaultValue={att.get(p.user_id) ?? ""} className="h-8 w-32 py-0" aria-label={`Attendance for ${p.full_name}`}>
                        <option value="">—</option>
                        <option value="present">present</option>
                        <option value="absent">absent</option>
                        <option value="excused">excused</option>
                      </Select>
                    </div>
                  ))}
                  <SubmitButton size="sm">Save attendance</SubmitButton>
                </ActionForm>
              </details>
            ) : null}
            {manage && m.status === "scheduled" ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-primary">Complete or cancel</summary>
                <ActionForm action={setMeetingStatusAction} className="mt-3 space-y-3">
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="club_id" value={clubId} />
                  <Field label="Minutes (optional)" name="minutes"><Textarea name="minutes" rows={3} /></Field>
                  <Select name="status" defaultValue="completed" className="w-40" aria-label="New status">
                    <option value="completed">completed</option>
                    <option value="cancelled">cancelled</option>
                  </Select>
                  <SubmitButton size="sm" variant="secondary">Save</SubmitButton>
                </ActionForm>
              </details>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}
