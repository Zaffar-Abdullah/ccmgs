import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/fields";
import { EmptyState, PageHeader, Pagination, parsePage, StatusBadge, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { decideAccountAction, setAccountStatusAction } from "@/modules/governance/actions";

export const metadata = { title: "Accounts" };

const STATUSES = ["pending_approval", "active", "rejected", "suspended", "deactivated", "incomplete"] as const;
const PAGE_SIZE = 20;

type Row = {
  user_id: string;
  email: string;
  full_name: string | null;
  student_id: string | null;
  department: string | null;
  batch: string | null;
  account_status: string;
  submitted_at: string | null;
  created_at: string;
};

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const status = STATUSES.includes(params.status as (typeof STATUSES)[number]) ? params.status! : "pending_approval";
  // Only safe characters reach the filter string.
  const q = (params.q ?? "").replace(/[^\p{L}\p{N}@._\- ]/gu, "").trim().slice(0, 60);
  const page = parsePage(params.page);

  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select("user_id, email, full_name, student_id, department, batch, account_status, submitted_at, created_at")
    .eq("account_status", status)
    .order("submitted_at", { ascending: true, nullsFirst: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  if (q) query = query.or(`email.ilike.%${q}%,full_name.ilike.%${q}%,student_id.ilike.%${q}%`);
  const { data } = await query;
  const rows = (data ?? []) as Row[];
  const hasNext = rows.length > PAGE_SIZE;

  return (
    <div>
      <PageHeader title="Accounts" description="Approve new students after checking their student ID. Every decision is audited." />
      <form className="mb-4 flex flex-wrap gap-2" action="/admin/accounts">
        <Select name="status" defaultValue={status} className="w-auto">
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace("_", " ")}</option>
          ))}
        </Select>
        <Input name="q" defaultValue={q} placeholder="Search name, email or student ID" className="w-72" />
        <button className="rounded-[var(--radius-md)] border border-border bg-surface px-4 text-sm">Filter</button>
      </form>
      {rows.length === 0 ? (
        <EmptyState title="No accounts match">Try another status or search.</EmptyState>
      ) : (
        <Table head={["Student", "Student ID", "Department / batch", "Submitted", "Status", "Actions"]}>
          {rows.slice(0, PAGE_SIZE).map((row) => (
            <tr key={row.user_id}>
              <Td>
                <p className="font-medium">{row.full_name ?? "—"}</p>
                <p className="text-xs text-muted-foreground">{row.email}</p>
              </Td>
              <Td>{row.student_id ?? "—"}</Td>
              <Td>{[row.department, row.batch].filter(Boolean).join(" · ") || "—"}</Td>
              <Td>{formatDateTime(row.submitted_at ?? row.created_at)}</Td>
              <Td><StatusBadge status={row.account_status} /></Td>
              <Td className="min-w-72">
                {row.account_status === "pending_approval" ? (
                  <div className="space-y-2">
                    <ActionForm action={decideAccountAction} inline>
                      <input type="hidden" name="user_id" value={row.user_id} />
                      <input type="hidden" name="decision" value="approve" />
                      <input type="hidden" name="reason" value="" />
                      <SubmitButton size="sm">Approve</SubmitButton>
                    </ActionForm>
                    <ActionForm action={decideAccountAction} inline>
                      <input type="hidden" name="user_id" value={row.user_id} />
                      <input type="hidden" name="decision" value="reject" />
                      <Input name="reason" placeholder="Reason for rejecting" className="h-8 w-48" />
                      <SubmitButton size="sm" variant="danger">Reject</SubmitButton>
                    </ActionForm>
                  </div>
                ) : ["active", "suspended", "deactivated"].includes(row.account_status) ? (
                  <ActionForm action={setAccountStatusAction} inline>
                    <input type="hidden" name="user_id" value={row.user_id} />
                    <Select name="status" className="h-8 w-32 py-0" defaultValue={row.account_status === "active" ? "suspended" : "active"}>
                      <option value="active">activate</option>
                      <option value="suspended">suspend</option>
                      <option value="deactivated">deactivate</option>
                    </Select>
                    <Input name="reason" placeholder="Reason" className="h-8 w-36" required />
                    <SubmitButton size="sm" variant="secondary">Apply</SubmitButton>
                  </ActionForm>
                ) : (
                  <span className="text-xs text-muted-foreground">Waiting for the student</span>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={page} hasNext={hasNext} basePath="/admin/accounts" params={{ status, q }} />
      <p className="mt-4 text-xs text-muted-foreground">
        Email confirmation proves only email ownership. Check the student ID against department records before approving.{" "}
        <Link href="/admin/audit" className="text-primary hover:underline">See decisions in the audit log.</Link>
      </p>
    </div>
  );
}
