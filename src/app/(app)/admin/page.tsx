import Link from "next/link";
import { Card, PageHeader, Stat, StatusBadge } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Admin overview" };

export default async function AdminOverviewPage() {
  const supabase = await createClient();
  const count = async (table: string, column: string, value: string) => {
    const { count: n } = await supabase.from(table).select("*", { count: "exact", head: true }).eq(column, value);
    return n ?? 0;
  };
  const [pending, active, suspended, activeClubs, draftClubs, heads] = await Promise.all([
    count("profiles", "account_status", "pending_approval"),
    count("profiles", "account_status", "active"),
    count("profiles", "account_status", "suspended"),
    count("clubs", "status", "active"),
    count("clubs", "status", "draft"),
    supabase
      .from("club_role_assignments")
      .select("*", { count: "exact", head: true })
      .eq("role", "head")
      .eq("status", "active")
      .then((r) => r.count ?? 0),
  ]);
  const { data: recent } = await supabase
    .from("audit_logs")
    .select("id, occurred_at, action, summary")
    .order("occurred_at", { ascending: false })
    .limit(8);

  return (
    <div className="space-y-6">
      <PageHeader title="Admin overview" description="All numbers are live database counts." />
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Link href="/admin/accounts?status=pending_approval"><Stat label="Pending accounts" value={pending} /></Link>
        <Stat label="Active accounts" value={active} />
        <Stat label="Suspended accounts" value={suspended} />
        <Stat label="Active clubs" value={activeClubs} />
        <Stat label="Draft clubs" value={draftClubs} />
        <Stat label="Active Club Heads" value={heads} />
      </div>
      <Card title="Recent audit activity" actions={<Link href="/admin/audit" className="text-sm text-primary hover:underline">Open audit log</Link>}>
        {recent && recent.length > 0 ? (
          <ul className="divide-y divide-border text-sm">
            {(recent as { id: number; occurred_at: string; action: string; summary: string }[]).map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{row.summary}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <StatusBadge status={row.action.split(".").at(-1) ?? row.action} />
                  {formatDateTime(row.occurred_at)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        )}
      </Card>
    </div>
  );
}
