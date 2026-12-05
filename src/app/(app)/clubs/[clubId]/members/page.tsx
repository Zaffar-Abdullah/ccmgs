import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/fields";
import { Alert, EmptyState, StatusBadge, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { setMembershipStatusAction } from "@/modules/membership/actions";

export const metadata = { title: "Members" };

type Member = {
  membership_id: string; user_id: string; full_name: string | null; department: string | null; batch: string | null;
  email: string | null; student_id: string | null; status: string; joined_at: string; valid_until: string | null;
};

export default async function MembersPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_member_directory", { p_club_id: clubId });
  if (error) {
    return <Alert tone="info">The member directory is visible only to club leaders in this club.</Alert>;
  }
  const members = (data ?? []) as Member[];
  const manage = can(club, "members.manage");
  const full = members.some((m) => m.email !== null);

  if (members.length === 0) return <EmptyState title="No members yet">Approve applications to add members.</EmptyState>;
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">{members.length} people · {full ? "contact details visible to leaders only" : "names only"}</p>
      <Table head={full ? ["Name", "Student ID", "Email", "Department / batch", "Joined", "Status", ...(manage ? ["Manage"] : [])] : ["Name", "Department / batch"]}>
        {members.map((m) => (
          <tr key={m.membership_id}>
            <Td className="font-medium">{m.full_name}</Td>
            {full ? <Td>{m.student_id}</Td> : null}
            {full ? <Td>{m.email}</Td> : null}
            <Td>{[m.department, m.batch].filter(Boolean).join(" · ")}</Td>
            {full ? <Td>{formatDate(m.joined_at)}{m.valid_until ? <span className="block text-xs text-muted-foreground">until {formatDate(m.valid_until)}</span> : null}</Td> : null}
            {full ? <Td><StatusBadge status={m.status} /></Td> : null}
            {full && manage ? (
              <Td className="min-w-72">
                {m.user_id === viewer.user_id ? <span className="text-xs text-muted-foreground">You</span> : (
                  <ActionForm action={setMembershipStatusAction} inline>
                    <input type="hidden" name="membership_id" value={m.membership_id} />
                    <input type="hidden" name="club_id" value={clubId} />
                    <Select name="action" className="h-8 w-28 py-0" defaultValue={m.status === "active" ? "suspend" : "restore"}>
                      {m.status === "active" ? <option value="suspend">suspend</option> : <option value="restore">restore</option>}
                      {m.status === "active" ? <option value="renew">renew</option> : null}
                      <option value="remove">remove</option>
                    </Select>
                    <Input name="reason" placeholder="Reason" className="h-8 w-32" />
                    <SubmitButton size="sm" variant="secondary">Apply</SubmitButton>
                  </ActionForm>
                )}
              </Td>
            ) : null}
          </tr>
        ))}
      </Table>
    </div>
  );
}
