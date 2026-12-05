import { notFound } from "next/navigation";
import { Card, Stat, StatusBadge, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";

export const metadata = { title: "Club reports" };

type Report = {
  members_active: number;
  members_suspended: number;
  members_joined_30d: number;
  applications: Record<string, number>;
  events: Record<string, number>;
  tasks: Record<string, number>;
  meetings_completed: number;
  kpi: { approval_rate: number | null; retention_90d: number | null; fill_rate: number | null; attendance_rate: number | null; certificate_issue_rate: number | null };
  events_table: { id: string; title: string; status: string; starts_at: string; capacity: number | null; confirmed: number; waitlisted: number; attended: number; avg_rating: number | null }[];
};

const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

export default async function ClubReportsPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club || !(can(club, "reports.view") || club.isAdmin)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("club_report", { p_club_id: clubId });
  if (error || !data) return <p className="text-sm text-danger">The report could not be loaded.</p>;
  const r = data as Report;
  const exports = [
    ["club_members", "Members CSV"],
    ["club_events", "Events CSV"],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 text-sm">
        {exports.map(([kind, label]) => (
          <a key={kind} className="text-primary hover:underline" href={`/api/reports/export?kind=${kind}&id=${clubId}`}>{label}</a>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Active members" value={r.members_active} hint={`${r.members_joined_30d} joined in 30 days`} />
        <Stat label="Approval rate" value={pct(r.kpi.approval_rate)} hint="approved ÷ decided applications" />
        <Stat label="90-day retention" value={pct(r.kpi.retention_90d)} hint="members joined 90+ days ago still active" />
        <Stat label="Event fill rate" value={pct(r.kpi.fill_rate)} hint="confirmed ÷ capacity" />
        <Stat label="Attendance rate" value={pct(r.kpi.attendance_rate)} hint="checked in ÷ confirmed (completed events)" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Certificate issue rate" value={pct(r.kpi.certificate_issue_rate)} hint="issued ÷ eligible attendees" />
        <Stat label="Tasks done" value={r.tasks.done ?? 0} hint={`${(r.tasks.todo ?? 0) + (r.tasks.in_progress ?? 0)} open`} />
        <Stat label="Meetings held" value={r.meetings_completed} />
      </div>
      <Card title="Events">
        <Table head={["Event", "Starts", "Status", "Confirmed", "Waitlisted", "Attended", "Avg rating", "CSV"]}>
          {r.events_table.map((e) => (
            <tr key={e.id}>
              <Td>{e.title}</Td>
              <Td>{formatDateTime(e.starts_at)}</Td>
              <Td><StatusBadge status={e.status} /></Td>
              <Td>{e.confirmed}{e.capacity ? ` / ${e.capacity}` : ""}</Td>
              <Td>{e.waitlisted}</Td>
              <Td>{e.attended}</Td>
              <Td>{e.avg_rating ?? "—"}</Td>
              <Td>
                <a className="text-primary hover:underline" href={`/api/reports/export?kind=event_participants&id=${e.id}`}>participants</a>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
