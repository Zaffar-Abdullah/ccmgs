import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { EmptyState, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { withdrawApplicationAction } from "@/modules/membership/actions";

export const metadata = { title: "My applications" };

type App = { id: string; status: string; submitted_at: string; decided_at: string | null; decision_remarks: string | null; clubs: { name: string } | null };

export default async function MyApplicationsPage() {
  const viewer = await requireActiveViewer();
  const supabase = await createClient();
  const { data } = await supabase
    .from("membership_applications")
    .select("id, status, submitted_at, decided_at, decision_remarks, clubs(name)")
    .eq("applicant_id", viewer.user_id)
    .order("submitted_at", { ascending: false })
    .limit(100);
  const apps = (data ?? []) as unknown as App[];
  return (
    <div>
      <PageHeader title="My applications" description="History of your club applications." />
      {apps.length === 0 ? (
        <EmptyState title="No applications yet" />
      ) : (
        <Table head={["Club", "Status", "Submitted", "Decided", "Remarks", ""]}>
          {apps.map((a) => (
            <tr key={a.id}>
              <Td>{a.clubs?.name ?? "—"}</Td>
              <Td><StatusBadge status={a.status} /></Td>
              <Td>{formatDateTime(a.submitted_at)}</Td>
              <Td>{formatDateTime(a.decided_at)}</Td>
              <Td>{a.decision_remarks ?? "—"}</Td>
              <Td>
                {a.status === "pending" ? (
                  <ActionForm action={withdrawApplicationAction} inline>
                    <input type="hidden" name="application_id" value={a.id} />
                    <SubmitButton size="sm" variant="secondary">Withdraw</SubmitButton>
                  </ActionForm>
                ) : null}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
