import Link from "next/link";
import { Input } from "@/components/ui/fields";
import { EmptyState, PageHeader, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Audit log" };

const PAGE_SIZE = 30;

type Row = {
  id: number;
  occurred_at: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  actor: { full_name: string | null; email: string } | null;
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const action = (params.action ?? "").replace(/[^a-z_.]/g, "").slice(0, 60);
  const before = Number(params.before);

  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select("id, occurred_at, action, entity_type, entity_id, summary")
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (action) query = query.like("action", `${action}%`);
  if (Number.isInteger(before) && before > 0) query = query.lt("id", before);
  const { data } = await query;
  const rows = ((data ?? []) as Omit<Row, "actor">[]).slice(0, PAGE_SIZE);
  const hasMore = (data?.length ?? 0) > PAGE_SIZE;
  const last = rows.at(-1);

  return (
    <div>
      <PageHeader title="Audit log" description="Append-only history of administrative actions. Nobody can edit or delete it." />
      <form action="/admin/audit" className="mb-4 flex gap-2">
        <Input name="action" defaultValue={action} placeholder="Filter by action, e.g. club_head" className="w-72" />
        <button className="rounded-[var(--radius-md)] border border-border bg-surface px-4 text-sm">Filter</button>
      </form>
      {rows.length === 0 ? (
        <EmptyState title="No audit entries" />
      ) : (
        <Table head={["When", "Action", "Summary", "Entity"]}>
          {rows.map((row) => (
            <tr key={row.id}>
              <Td className="whitespace-nowrap">{formatDateTime(row.occurred_at)}</Td>
              <Td><code className="text-xs">{row.action}</code></Td>
              <Td>{row.summary}</Td>
              <Td className="text-xs text-muted-foreground">{row.entity_type}</Td>
            </tr>
          ))}
        </Table>
      )}
      <div className="mt-4 flex justify-between text-sm">
        {params.before ? <Link href={`/admin/audit${action ? `?action=${action}` : ""}`} className="text-primary hover:underline">← Newest</Link> : <span />}
        {hasMore && last ? (
          <Link href={`/admin/audit?${new URLSearchParams({ ...(action ? { action } : {}), before: String(last.id) })}`} className="text-primary hover:underline">
            Older →
          </Link>
        ) : null}
      </div>
    </div>
  );
}
