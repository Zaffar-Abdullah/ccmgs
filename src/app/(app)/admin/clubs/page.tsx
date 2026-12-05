import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/fields";
import { Card, EmptyState, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { createClubAction } from "@/modules/governance/actions";

export const metadata = { title: "Clubs & Heads" };

type ClubRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  club_role_assignments: { role: string; status: string; profiles: { full_name: string | null; email: string } | null }[];
};

export default async function AdminClubsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("clubs")
    .select("id, name, slug, status, club_role_assignments(role, status, profiles!club_role_assignments_user_id_fkey(full_name, email))")
    .order("name");
  const clubs = (data ?? []) as unknown as ClubRow[];

  return (
    <div className="space-y-6">
      <PageHeader title="Clubs & Club Heads" description="Create clubs, manage their lifecycle and appoint Heads." />
      <Card title="Create a club">
        <ActionForm action={createClubAction}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Club name" name="name">
              <Input name="name" required maxLength={120} />
            </Field>
            <Field label="Slug (used in links)" name="slug" hint="e.g. robotics-club">
              <Input name="slug" required maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
            </Field>
          </div>
          <SubmitButton>Create club (draft)</SubmitButton>
        </ActionForm>
      </Card>
      {clubs.length === 0 ? (
        <EmptyState title="No clubs yet">Create the first club above.</EmptyState>
      ) : (
        <Table head={["Club", "Status", "Club Head", ""]}>
          {clubs.map((club) => {
            const head = club.club_role_assignments.find((a) => a.role === "head" && a.status !== "ended");
            return (
              <tr key={club.id}>
                <Td>
                  <p className="font-medium">{club.name}</p>
                  <p className="text-xs text-muted-foreground">/{club.slug}</p>
                </Td>
                <Td><StatusBadge status={club.status} /></Td>
                <Td>
                  {head?.profiles ? (
                    <span>
                      {head.profiles.full_name ?? head.profiles.email} {head.status === "suspended" ? <StatusBadge status="suspended" /> : null}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">No Head</span>
                  )}
                </Td>
                <Td>
                  <Link href={`/admin/clubs/${club.id}`} className="text-primary hover:underline">Manage</Link>
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}
