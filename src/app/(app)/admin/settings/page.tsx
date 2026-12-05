import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input } from "@/components/ui/fields";
import { Alert, Card, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { grantAdminAction, revokeAdminAction, updateSettingsAction, upsertDomainAction } from "@/modules/governance/actions";

export const metadata = { title: "Settings" };

type Settings = { app_email_enabled: boolean; email_daily_cap: number; privacy_notice_version: string };
type Domain = { id: string; domain: string; is_active: boolean; created_at: string };
type Admin = { id: string; user_id: string; granted_at: string; profiles: { full_name: string | null; email: string } | null };

export default async function SettingsPage() {
  const supabase = await createClient();
  const [{ data: settings }, { data: domains }, { data: admins }] = await Promise.all([
    supabase.from("platform_settings").select("app_email_enabled, email_daily_cap, privacy_notice_version").eq("id", 1).single<Settings>(),
    supabase.from("allowed_email_domains").select("id, domain, is_active, created_at").order("domain"),
    supabase
      .from("platform_admins")
      .select("id, user_id, granted_at, profiles!platform_admins_user_id_fkey(full_name, email)")
      .is("revoked_at", null)
      .order("granted_at"),
  ]);
  const domainRows = (domains ?? []) as Domain[];
  const adminRows = (admins ?? []) as unknown as Admin[];

  return (
    <div className="space-y-6">
      <PageHeader title="Platform settings" description="Every change here is written to the audit log." />

      <Card title="Allowed email domains">
        {domainRows.length === 0 ? (
          <div className="mb-4">
            <Alert tone="warning">No domain is allowed yet, so nobody can sign up. Add the university domain.</Alert>
          </div>
        ) : null}
        <Table head={["Domain", "Status", "Added", ""]}>
          {domainRows.map((d) => (
            <tr key={d.id}>
              <Td>{d.domain}</Td>
              <Td><StatusBadge status={d.is_active ? "active" : "suspended"} /></Td>
              <Td>{formatDateTime(d.created_at)}</Td>
              <Td>
                <ActionForm action={upsertDomainAction} inline>
                  <input type="hidden" name="domain" value={d.domain} />
                  <input type="hidden" name="is_active" value={d.is_active ? "false" : "true"} />
                  <SubmitButton size="sm" variant="secondary">{d.is_active ? "Disable" : "Enable"}</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </Table>
        <div className="mt-4">
          <ActionForm action={upsertDomainAction} inline resetOnSuccess>
            <Input name="domain" placeholder="university.edu" className="w-64" required />
            <SubmitButton size="sm">Add domain</SubmitButton>
          </ActionForm>
        </div>
      </Card>

      <Card title="Email and privacy">
        <ActionForm action={updateSettingsAction}>
          <Checkbox name="app_email_enabled" defaultChecked={settings?.app_email_enabled ?? true} label="Send app notification emails (account and sign-in emails are always sent by Supabase Auth)" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Daily cap for app emails" name="email_daily_cap" hint="Resend Free allows 100 emails per day in total, including sign-up emails.">
              <Input name="email_daily_cap" type="number" min={0} max={100} defaultValue={settings?.email_daily_cap ?? 60} required />
            </Field>
            <Field label="Privacy notice version" name="privacy_notice_version" hint="Change it when the notice text changes.">
              <Input name="privacy_notice_version" defaultValue={settings?.privacy_notice_version ?? ""} required />
            </Field>
          </div>
          <SubmitButton>Save settings</SubmitButton>
        </ActionForm>
      </Card>

      <Card title="Master Admins">
        <Table head={["Name", "Email", "Since", ""]}>
          {adminRows.map((a) => (
            <tr key={a.id}>
              <Td>{a.profiles?.full_name ?? "—"}</Td>
              <Td>{a.profiles?.email ?? "—"}</Td>
              <Td>{formatDateTime(a.granted_at)}</Td>
              <Td>
                <ActionForm action={revokeAdminAction} inline>
                  <input type="hidden" name="user_id" value={a.user_id} />
                  <SubmitButton size="sm" variant="secondary">Remove</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </Table>
        <div className="mt-4">
          <ActionForm action={grantAdminAction} inline resetOnSuccess>
            <Input name="email" type="email" placeholder="email of an active account" className="w-72" required />
            <SubmitButton size="sm">Add Master Admin</SubmitButton>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
