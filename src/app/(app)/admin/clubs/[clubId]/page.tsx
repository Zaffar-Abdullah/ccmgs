import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/fields";
import { Card, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { appointHeadAction, renameClubAction, setClubStatusAction, setHeadStatusAction } from "@/modules/governance/actions";

export const metadata = { title: "Manage club" };

type Assignment = {
  id: string;
  status: string;
  assigned_at: string;
  ended_at: string | null;
  end_reason: string | null;
  profiles: { full_name: string | null; email: string } | null;
};

const NEXT_STATUSES: Record<string, string[]> = {
  draft: ["active", "archived"],
  active: ["suspended", "archived"],
  suspended: ["active", "archived"],
  archived: [],
};

export default async function AdminClubPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(clubId)) notFound();
  const supabase = await createClient();
  const { data: club } = await supabase.from("clubs").select("id, name, slug, status, status_reason").eq("id", clubId).maybeSingle();
  if (!club) notFound();
  const { data: heads } = await supabase
    .from("club_role_assignments")
    .select("id, status, assigned_at, ended_at, end_reason, profiles!club_role_assignments_user_id_fkey(full_name, email)")
    .eq("club_id", clubId)
    .eq("role", "head")
    .order("assigned_at", { ascending: false });
  const history = (heads ?? []) as unknown as Assignment[];
  const current = history.find((h) => h.status !== "ended");

  return (
    <div className="space-y-6">
      <PageHeader
        title={club.name as string}
        description={`/${club.slug} · status changes and Head appointments are audited`}
        actions={<Link href="/admin/clubs" className="text-sm text-primary hover:underline">← All clubs</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Lifecycle" actions={<StatusBadge status={club.status as string} />}>
          {club.status_reason ? <p className="mb-3 text-sm text-muted-foreground">Reason: {club.status_reason as string}</p> : null}
          {NEXT_STATUSES[club.status as string]?.length ? (
            <ActionForm action={setClubStatusAction}>
              <input type="hidden" name="club_id" value={clubId} />
              <Field label="New status" name="status">
                <Select name="status">
                  {NEXT_STATUSES[club.status as string]!.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Reason" name="reason" hint="Required for suspend and archive.">
                <Input name="reason" maxLength={500} />
              </Field>
              <SubmitButton variant="secondary">Change status</SubmitButton>
            </ActionForm>
          ) : (
            <p className="text-sm text-muted-foreground">Archived clubs are read-only.</p>
          )}
          <div className="mt-6 border-t border-border pt-4">
            <ActionForm action={renameClubAction} inline>
              <input type="hidden" name="club_id" value={clubId} />
              <Input name="name" defaultValue={club.name as string} className="w-64" required />
              <SubmitButton size="sm" variant="secondary">Rename</SubmitButton>
            </ActionForm>
          </div>
        </Card>

        <Card title={current ? "Replace Club Head" : "Appoint Club Head"}>
          {current?.profiles ? (
            <p className="mb-3 text-sm">
              Current Head: <span className="font-medium">{current.profiles.full_name ?? current.profiles.email}</span>{" "}
              <StatusBadge status={current.status} />
            </p>
          ) : null}
          {club.status !== "archived" ? (
            <ActionForm action={appointHeadAction} resetOnSuccess>
              <input type="hidden" name="club_id" value={clubId} />
              <Field label="Email of the new Head" name="email" hint="Must be an active account. A person may head several clubs.">
                <Input name="email" type="email" required />
              </Field>
              <Field label="Reason (optional)" name="reason">
                <Input name="reason" maxLength={500} />
              </Field>
              <SubmitButton>{current ? "Replace Head" : "Appoint Head"}</SubmitButton>
            </ActionForm>
          ) : null}
          {current ? (
            <div className="mt-6 border-t border-border pt-4">
              <ActionForm action={setHeadStatusAction}>
                <input type="hidden" name="assignment_id" value={current.id} />
                <input type="hidden" name="club_id" value={clubId} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Change current Head" name="status">
                    <Select name="status">
                      {current.status === "active" ? <option value="suspended">suspend</option> : <option value="active">restore</option>}
                      <option value="ended">remove</option>
                    </Select>
                  </Field>
                  <Field label="Reason" name="reason">
                    <Input name="reason" required maxLength={500} />
                  </Field>
                </div>
                <SubmitButton variant="danger" size="sm">Apply</SubmitButton>
              </ActionForm>
            </div>
          ) : null}
        </Card>
      </div>

      <Card title="Head history">
        <Table head={["Person", "Status", "From", "Until", "Reason"]}>
          {history.map((h) => (
            <tr key={h.id}>
              <Td>{h.profiles?.full_name ?? h.profiles?.email ?? "—"}</Td>
              <Td><StatusBadge status={h.status} /></Td>
              <Td>{formatDateTime(h.assigned_at)}</Td>
              <Td>{formatDateTime(h.ended_at)}</Td>
              <Td>{h.end_reason ?? "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
