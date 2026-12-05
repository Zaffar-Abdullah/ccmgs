import Link from "next/link";
import { Card, PageHeader, Stat, StatusBadge, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Platform reports" };

type Report = {
  accounts: Record<string, number>;
  clubs: Record<string, number>;
  active_memberships: number;
  events: Record<string, number>;
  registrations_confirmed: number;
  attendance: number;
  certificates_valid: number;
  certificates_revoked: number;
  open_chat_reports: number;
  email_pending: number;
  email_dead: number;
  clubs_table: { id: string; name: string; status: string; members: number; events: number; attendance: number; certificates: number }[];
};

export default async function AdminReportsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_report");
  if (error || !data) return <p className="text-sm text-danger">The report could not be loaded.</p>;
  const r = data as Report;
  return (
    <div className="space-y-6">
      <PageHeader title="Platform reports" description="Live counts computed by database queries at the moment you open this page." />
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
        <Stat label="Active accounts" value={r.accounts.active ?? 0} hint={`${r.accounts.pending_approval ?? 0} pending`} />
        <Stat label="Active clubs" value={r.clubs.active ?? 0} />
        <Stat label="Active memberships" value={r.active_memberships} />
        <Stat label="Published / completed events" value={(r.events.published ?? 0) + (r.events.completed ?? 0)} />
        <Stat label="Confirmed registrations" value={r.registrations_confirmed} />
        <Stat label="Check-ins" value={r.attendance} />
        <Stat label="Valid certificates" value={r.certificates_valid} hint={`${r.certificates_revoked} revoked`} />
        <Stat label="Open chat reports" value={r.open_chat_reports} />
      </div>
      <Card title="Clubs">
        <Table head={["Club", "Status", "Members", "Events", "Check-ins", "Certificates"]}>
          {r.clubs_table.map((c) => (
            <tr key={c.id}>
              <Td><Link className="text-primary hover:underline" href={`/clubs/${c.id}/reports`}>{c.name}</Link></Td>
              <Td><StatusBadge status={c.status} /></Td>
              <Td>{c.members}</Td>
              <Td>{c.events}</Td>
              <Td>{c.attendance}</Td>
              <Td>{c.certificates}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
