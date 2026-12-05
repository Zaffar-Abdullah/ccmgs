import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, PageHeader, Stat, StatusBadge, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { processOutboxNowAction } from "@/modules/notifications/actions";

export const metadata = { title: "System health" };

type Job = { id: number; job_name: string; started_at: string; status: string; processed_count: number; error: string | null };
type Failed = { id: string; subject: string; status: string; attempts: number; last_error: string | null; created_at: string };

export default async function HealthPage() {
  const supabase = await createClient();
  const count = async (statuses: string[]) => {
    const { count: n } = await supabase.from("email_outbox").select("*", { count: "exact", head: true }).in("status", statuses);
    return n ?? 0;
  };
  const [pending, sent, dead, { data: jobs }, { data: failed }] = await Promise.all([
    count(["pending", "failed", "sending"]),
    count(["sent"]),
    count(["dead"]),
    supabase.from("job_runs").select("id, job_name, started_at, status, processed_count, error").order("id", { ascending: false }).limit(15),
    supabase.from("email_outbox").select("id, subject, status, attempts, last_error, created_at").in("status", ["failed", "dead"]).order("created_at", { ascending: false }).limit(10),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="System health" description="Email queue and scheduled jobs, read from the database." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Emails waiting" value={pending} />
        <Stat label="Emails sent (kept 90 days)" value={sent} />
        <Stat label="Emails that gave up" value={dead} />
      </div>
      <Card title="Process the email queue now">
        <p className="mb-3 text-sm text-muted-foreground">Normally the scheduler does this every few minutes. Use this button while setting it up.</p>
        <ActionForm action={processOutboxNowAction} inline>
          <SubmitButton variant="secondary">Process queue</SubmitButton>
        </ActionForm>
      </Card>
      <Card title="Recent job runs">
        {((jobs ?? []) as Job[]).length === 0 ? <p className="text-sm text-muted-foreground">No job has run yet. See docs/deployment.md to schedule them.</p> : (
          <Table head={["Job", "When", "Status", "Processed", "Error"]}>
            {((jobs ?? []) as Job[]).map((j) => (
              <tr key={j.id}>
                <Td>{j.job_name}</Td>
                <Td>{formatDateTime(j.started_at)}</Td>
                <Td><StatusBadge status={j.status === "ok" ? "completed" : "failed"} /></Td>
                <Td>{j.processed_count}</Td>
                <Td className="text-xs">{j.error ?? "—"}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {((failed ?? []) as Failed[]).length > 0 ? (
        <Card title="Failed emails">
          <Table head={["Subject", "Status", "Attempts", "Last error", "Queued"]}>
            {((failed ?? []) as Failed[]).map((f) => (
              <tr key={f.id}>
                <Td>{f.subject}</Td>
                <Td><StatusBadge status={f.status} /></Td>
                <Td>{f.attempts}</Td>
                <Td className="text-xs">{f.last_error ?? "—"}</Td>
                <Td>{formatDateTime(f.created_at)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : null}
    </div>
  );
}
