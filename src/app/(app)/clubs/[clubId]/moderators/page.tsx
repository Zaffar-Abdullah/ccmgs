import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/fields";
import { Badge, Card, EmptyState } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { DELEGABLE_PERMISSIONS, PERMISSIONS } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { appointModeratorAction, endModeratorAction, setModeratorPermissionsAction } from "@/modules/moderators/actions";

export const metadata = { title: "Moderators" };

type Role = { assignment_id: string; user_id: string; full_name: string | null; role: string; status: string; assigned_at: string; permissions: string[] | null };
type Member = { user_id: string; full_name: string | null; status: string };

function PermissionChecks({ selected }: { selected: string[] }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-1 text-sm font-medium">Permissions</legend>
      {DELEGABLE_PERMISSIONS.map((code) => (
        <label key={code} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="codes" value={code} defaultChecked={selected.includes(code)} className="h-4 w-4" />
          {PERMISSIONS[code].label}
        </label>
      ))}
    </fieldset>
  );
}

export default async function ModeratorsPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club || !(can(club, "moderators.manage") || club.isAdmin)) notFound();
  const supabase = await createClient();
  const [{ data: roles }, { data: members }] = await Promise.all([
    supabase.rpc("list_club_roles", { p_club_id: clubId }),
    supabase.rpc("get_member_directory", { p_club_id: clubId }),
  ]);
  const roleRows = (roles ?? []) as Role[];
  const mods = roleRows.filter((r) => r.role === "moderator");
  const modIds = new Set(roleRows.map((r) => r.user_id));
  const eligible = ((members ?? []) as Member[]).filter((m) => m.status === "active" && !modIds.has(m.user_id));
  const manage = can(club, "moderators.manage");

  return (
    <div className="space-y-6">
      {manage ? (
        <Card title="Appoint a Moderator">
          {eligible.length === 0 ? (
            <p className="text-sm text-muted-foreground">Only active members can become Moderators. Approve members first.</p>
          ) : (
            <ActionForm action={appointModeratorAction} resetOnSuccess>
              <input type="hidden" name="club_id" value={clubId} />
              <Field label="Member" name="user_id">
                <Select name="user_id" required defaultValue="">
                  <option value="" disabled>Choose a member</option>
                  {eligible.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}
                </Select>
              </Field>
              <PermissionChecks selected={["events.checkin"]} />
              <SubmitButton>Appoint Moderator</SubmitButton>
            </ActionForm>
          )}
        </Card>
      ) : null}
      {mods.length === 0 ? (
        <EmptyState title="No Moderators yet" />
      ) : (
        mods.map((m) => (
          <Card key={m.assignment_id} title={m.full_name ?? "Moderator"} actions={<Badge>since {formatDate(m.assigned_at)}</Badge>}>
            {manage ? (
              <div className="space-y-4">
                <ActionForm action={setModeratorPermissionsAction}>
                  <input type="hidden" name="club_id" value={clubId} />
                  <input type="hidden" name="assignment_id" value={m.assignment_id} />
                  <PermissionChecks selected={m.permissions ?? []} />
                  <SubmitButton size="sm" variant="secondary">Save permissions</SubmitButton>
                </ActionForm>
                <ActionForm action={endModeratorAction} inline>
                  <input type="hidden" name="club_id" value={clubId} />
                  <input type="hidden" name="assignment_id" value={m.assignment_id} />
                  <Input name="reason" placeholder="Reason" className="h-8 w-56" required />
                  <SubmitButton size="sm" variant="danger">End role</SubmitButton>
                </ActionForm>
              </div>
            ) : (
              <p className="text-sm">{(m.permissions ?? []).map((c) => PERMISSIONS[c as keyof typeof PERMISSIONS]?.label ?? c).join(", ")}</p>
            )}
          </Card>
        ))
      )}
      <p className="text-xs text-muted-foreground">
        Moderators act only in this club and only with the permissions ticked here. They cannot change their own permissions.
      </p>
    </div>
  );
}
