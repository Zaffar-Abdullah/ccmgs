import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, EmptyState, PageHeader } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { markNotificationsReadAction, setEmailPreferenceAction } from "@/modules/notifications/actions";

export const metadata = { title: "Notifications" };

type Note = { id: string; title: string; body: string | null; link_path: string | null; created_at: string; read_at: string | null };
type NType = { code: string; description: string; is_critical: boolean; email_default: boolean };

export default async function NotificationsPage() {
  const viewer = await requireActiveViewer();
  const supabase = await createClient();
  const [{ data: notes }, { data: types }, { data: prefs }] = await Promise.all([
    supabase.from("notifications").select("id, title, body, link_path, created_at, read_at").eq("user_id", viewer.user_id).order("created_at", { ascending: false }).limit(50),
    supabase.from("notification_types").select("code, description, is_critical, email_default").eq("email_default", true).order("code"),
    supabase.from("notification_preferences").select("notification_type, email_enabled").eq("user_id", viewer.user_id),
  ]);
  const list = (notes ?? []) as Note[];
  const prefMap = new Map(((prefs ?? []) as { notification_type: string; email_enabled: boolean }[]).map((p) => [p.notification_type, p.email_enabled]));
  const unread = list.filter((n) => !n.read_at).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description={`${unread} unread`}
        actions={unread > 0 ? (
          <ActionForm action={markNotificationsReadAction} inline>
            <SubmitButton size="sm" variant="secondary">Mark all as read</SubmitButton>
          </ActionForm>
        ) : null}
      />
      {list.length === 0 ? <EmptyState title="No notifications yet" /> : (
        <ul className="divide-y divide-border rounded-[var(--radius-lg)] border border-border bg-surface">
          {list.map((n) => (
            <li key={n.id} className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${n.read_at ? "" : "bg-accent/40"}`}>
              <div>
                <p className={n.read_at ? "text-sm" : "text-sm font-semibold"}>{n.title}</p>
                {n.body ? <p className="text-sm text-muted-foreground">{n.body}</p> : null}
                <p className="text-xs text-muted-foreground">{formatDateTime(n.created_at)}</p>
              </div>
              <div className="flex gap-3 text-sm">
                {n.link_path ? <Link className="text-primary hover:underline" href={n.link_path}>Open</Link> : null}
                {!n.read_at ? (
                  <ActionForm action={markNotificationsReadAction} inline>
                    <input type="hidden" name="id" value={n.id} />
                    <SubmitButton size="sm" variant="ghost">Mark read</SubmitButton>
                  </ActionForm>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Card title="Email preferences">
        <p className="mb-3 text-sm text-muted-foreground">In-app notifications are always on. Account emails cannot be turned off.</p>
        <ul className="divide-y divide-border">
          {((types ?? []) as NType[]).map((t) => {
            const enabled = prefMap.get(t.code) ?? true;
            return (
              <li key={t.code} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{t.description}</span>
                {t.is_critical ? <span className="text-xs text-muted-foreground">Always sent</span> : (
                  <ActionForm action={setEmailPreferenceAction} inline>
                    <input type="hidden" name="type" value={t.code} />
                    <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
                    <SubmitButton size="sm" variant="secondary">{enabled ? "Email on — turn off" : "Email off — turn on"}</SubmitButton>
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
