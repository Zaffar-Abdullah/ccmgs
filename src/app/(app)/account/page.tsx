import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input } from "@/components/ui/fields";
import { Alert, Card, PageHeader, StatusBadge } from "@/components/ui/display";
import { requireViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { completeProfileAction } from "@/modules/accounts/actions";
import { changeEmailAction, changePasswordAction } from "@/modules/auth/actions";

export const metadata = { title: "My account" };

type ProfileRow = {
  full_name: string | null;
  student_id: string | null;
  department: string | null;
  batch: string | null;
  account_status: string;
  status_reason: string | null;
};

const STATUS_TEXT: Record<string, string> = {
  incomplete: "Complete your profile to request access.",
  pending_approval: "Your profile is waiting for a Master Admin to approve it.",
  active: "Your account is active.",
  rejected: "Your request was not approved. Update your details and submit again.",
  suspended: "Your account is suspended. Contact the department.",
  deactivated: "Your account is deactivated. Contact the department.",
};

export default async function AccountPage() {
  const viewer = await requireViewer();
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("full_name, student_id, department, batch, account_status, status_reason")
    .eq("user_id", viewer.user_id)
    .single<ProfileRow>();
  const profile = data;
  const editable = profile && ["incomplete", "pending_approval", "rejected"].includes(profile.account_status);

  return (
    <div className="space-y-6">
      <PageHeader title="My account" description={viewer.email} />

      <Card title="Account status" actions={profile ? <StatusBadge status={profile.account_status} /> : null}>
        <p className="text-sm text-foreground">{profile ? STATUS_TEXT[profile.account_status] : "Profile not found."}</p>
        {profile?.status_reason ? (
          <div className="mt-3">
            <Alert tone={profile.account_status === "active" ? "info" : "warning"} title="Note from the department">
              {profile.status_reason}
            </Alert>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-muted-foreground">
          Email confirmation proves you own this address. The department also checks your student ID before approval.
        </p>
      </Card>

      {editable ? (
        <Card title="Student profile">
          <ActionForm action={completeProfileAction}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" name="full_name">
                <Input name="full_name" defaultValue={profile.full_name ?? ""} required maxLength={100} />
              </Field>
              <Field label="Student ID" name="student_id">
                <Input name="student_id" defaultValue={profile.student_id ?? ""} required maxLength={30} />
              </Field>
              <Field label="Department" name="department">
                <Input name="department" defaultValue={profile.department ?? ""} required maxLength={100} />
              </Field>
              <Field label="Batch" name="batch">
                <Input name="batch" defaultValue={profile.batch ?? ""} required maxLength={30} />
              </Field>
            </div>
            <div>
              <Checkbox
                name="accept"
                label={
                  <>
                    I have read the{" "}
                    <Link href="/privacy" className="text-primary underline" target="_blank">
                      privacy notice
                    </Link>
                    .
                  </>
                }
              />
            </div>
            <SubmitButton>{profile.account_status === "incomplete" ? "Submit for approval" : "Update and resubmit"}</SubmitButton>
          </ActionForm>
        </Card>
      ) : profile ? (
        <Card title="Student profile">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Full name</dt><dd>{profile.full_name}</dd></div>
            <div><dt className="text-muted-foreground">Student ID</dt><dd>{profile.student_id}</dd></div>
            <div><dt className="text-muted-foreground">Department</dt><dd>{profile.department}</dd></div>
            <div><dt className="text-muted-foreground">Batch</dt><dd>{profile.batch}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">To correct these details, contact a Master Admin.</p>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Change password">
          <ActionForm action={changePasswordAction} resetOnSuccess>
            <Field label="New password" name="password">
              <Input name="password" type="password" autoComplete="new-password" required minLength={10} />
            </Field>
            <Field label="Confirm new password" name="confirm">
              <Input name="confirm" type="password" autoComplete="new-password" required />
            </Field>
            <SubmitButton variant="secondary">Update password</SubmitButton>
          </ActionForm>
        </Card>
        <Card title="Change email">
          <ActionForm action={changeEmailAction} resetOnSuccess>
            <Field label="New university email" name="email" hint="You must confirm the change from both inboxes.">
              <Input name="email" type="email" autoComplete="email" required />
            </Field>
            <SubmitButton variant="secondary">Change email</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
