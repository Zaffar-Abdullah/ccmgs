import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/fields";
import { Badge, EmptyState, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { LinkButton } from "@/components/ui/button";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { leaveClubAction } from "@/modules/membership/actions";

export const metadata = { title: "My clubs" };

type Membership = { id: string; club_id: string; status: string; joined_at: string; valid_until: string | null; clubs: { name: string } | null };

export default async function MyClubsPage() {
  const viewer = await requireActiveViewer();
  const supabase = await createClient();
  const { data } = await supabase
    .from("club_memberships")
    .select("id, club_id, status, joined_at, valid_until, clubs(name)")
    .eq("user_id", viewer.user_id)
    .order("joined_at", { ascending: false });
  const memberships = (data ?? []) as unknown as Membership[];
  const current = memberships.filter((m) => m.status === "active" || m.status === "suspended");
  const past = memberships.filter((m) => !(m.status === "active" || m.status === "suspended"));

  return (
    <div className="space-y-6">
      <PageHeader
        title="My clubs"
        description="Clubs you belong to and the roles you hold."
        actions={<><LinkButton href="/directory" variant="secondary">Find clubs</LinkButton><LinkButton href="/my/applications" variant="ghost">My applications</LinkButton></>}
      />
      {viewer.roles.length > 0 ? (
        <Table head={["Club", "Role", ""]}>
          {viewer.roles.map((r) => (
            <tr key={`${r.club_id}-${r.role}`}>
              <Td>{r.club_name}</Td>
              <Td><Badge tone="info">{r.role === "head" ? "Club Head" : "Moderator"}</Badge></Td>
              <Td><Link className="text-primary hover:underline" href={`/clubs/${r.club_id}`}>Open workspace</Link></Td>
            </tr>
          ))}
        </Table>
      ) : null}
      {current.length === 0 ? (
        <EmptyState title="You are not a member of any club yet" action={<LinkButton href="/directory">Browse the club directory</LinkButton>} />
      ) : (
        <Table head={["Club", "Status", "Joined", "Valid until", ""]}>
          {current.map((m) => (
            <tr key={m.id}>
              <Td><Link className="font-medium text-primary hover:underline" href={`/clubs/${m.club_id}`}>{m.clubs?.name}</Link></Td>
              <Td><StatusBadge status={m.status} /></Td>
              <Td>{formatDate(m.joined_at)}</Td>
              <Td>{m.valid_until ? formatDate(m.valid_until) : "No expiry"}</Td>
              <Td>
                <ActionForm action={leaveClubAction} inline>
                  <input type="hidden" name="club_id" value={m.club_id} />
                  <Input name="confirm" placeholder="Type LEAVE" className="h-8 w-28" aria-label="Type LEAVE to confirm" />
                  <SubmitButton size="sm" variant="secondary">Leave</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {past.length > 0 ? (
        <div>
          <h2 className="mb-2 text-base font-semibold">Past memberships</h2>
          <Table head={["Club", "Status", "Joined"]}>
            {past.map((m) => (
              <tr key={m.id}><Td>{m.clubs?.name}</Td><Td><StatusBadge status={m.status} /></Td><Td>{formatDate(m.joined_at)}</Td></tr>
            ))}
          </Table>
        </div>
      ) : null}
    </div>
  );
}
