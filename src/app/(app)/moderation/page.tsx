import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { EmptyState, PageHeader, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { resolveReportAction } from "@/modules/chat/actions";

export const metadata = { title: "Moderation" };

type Report = {
  report_id: string; channel_id: string; channel_name: string; club_name: string | null; message_body: string;
  sender_name: string | null; reporter_name: string | null; reason: string; details: string | null; created_at: string;
};

export default async function ModerationPage() {
  await requireActiveViewer();
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_open_reports");
  const reports = (data ?? []) as Report[];
  return (
    <div>
      <PageHeader title="Chat moderation" description="Open reports in channels you are allowed to moderate." />
      {reports.length === 0 ? <EmptyState title="No open reports" /> : (
        <Table head={["Channel", "Message", "Reported by", "Reason", "When", "Action"]}>
          {reports.map((r) => (
            <tr key={r.report_id}>
              <Td><Link className="text-primary hover:underline" href={`/chat/${r.channel_id}`}>{r.club_name ? `${r.club_name} · ` : ""}{r.channel_name}</Link></Td>
              <Td><p className="text-xs text-muted-foreground">{r.sender_name}</p><p className="whitespace-pre-line">{r.message_body}</p></Td>
              <Td>{r.reporter_name}</Td>
              <Td>{r.reason}{r.details ? <p className="text-xs text-muted-foreground">{r.details}</p> : null}</Td>
              <Td>{formatDateTime(r.created_at)}</Td>
              <Td>
                <div className="flex gap-2">
                  <ActionForm action={resolveReportAction} inline>
                    <input type="hidden" name="report_id" value={r.report_id} />
                    <input type="hidden" name="action" value="delete" />
                    <SubmitButton size="sm" variant="danger">Delete message</SubmitButton>
                  </ActionForm>
                  <ActionForm action={resolveReportAction} inline>
                    <input type="hidden" name="report_id" value={r.report_id} />
                    <input type="hidden" name="action" value="dismiss" />
                    <SubmitButton size="sm" variant="secondary">Dismiss</SubmitButton>
                  </ActionForm>
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
