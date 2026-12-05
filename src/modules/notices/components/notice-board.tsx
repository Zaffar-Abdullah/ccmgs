import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { Badge, Card, EmptyState, StatusBadge } from "@/components/ui/display";
import { formatDateTime, isoToDhakaLocal } from "@/lib/format";
import { markNoticeReadAction, saveNoticeAction, setNoticeStateAction } from "@/modules/notices/actions";

export type NoticeRow = {
  id: string;
  title: string;
  body: string;
  status: string;
  audience: string;
  is_pinned: boolean;
  published_at: string | null;
  expires_at: string | null;
};

// Shared notice board for club notices and platform notices.
export function NoticeBoard({
  scope,
  clubId,
  notices,
  canManage,
  readIds,
  readCounts,
  path,
}: {
  scope: "platform" | "club";
  clubId: string;
  notices: NoticeRow[];
  canManage: boolean;
  readIds: Set<string>;
  readCounts: Map<string, number>;
  path: string;
}) {
  return (
    <div className="space-y-6">
      {canManage ? (
        <Card title="New notice">
          <ActionForm action={saveNoticeAction} resetOnSuccess>
            <input type="hidden" name="scope" value={scope} />
            <input type="hidden" name="club_id" value={clubId} />
            <input type="hidden" name="id" value="" />
            <Field label="Title" name="title"><Input name="title" required maxLength={150} /></Field>
            <Field label="Message" name="body"><Textarea name="body" required maxLength={10000} rows={5} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {scope === "club" ? (
                <Field label="Audience" name="audience">
                  <Select name="audience" defaultValue="members">
                    <option value="members">All members</option>
                    <option value="leadership">Leadership only</option>
                  </Select>
                </Field>
              ) : <input type="hidden" name="audience" value="all_users" />}
              <Field label="Expires (optional)" name="expires_at"><Input name="expires_at" type="datetime-local" /></Field>
            </div>
            <SubmitButton>Save as draft</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}
      {notices.length === 0 ? (
        <EmptyState title="No notices" />
      ) : (
        notices.map((n) => {
          return (
            <Card
              key={n.id}
              title={n.title}
              actions={
                <div className="flex gap-2">
                  {n.is_pinned ? <Badge tone="info">Pinned</Badge> : null}
                  {canManage ? <StatusBadge status={n.status} /> : null}
                  {n.audience === "leadership" ? <Badge>Leadership</Badge> : null}
                </div>
              }
            >
              <p className="whitespace-pre-line text-sm">{n.body}</p>
              <p className="mt-3 text-xs text-muted-foreground">
                {n.published_at ? `Published ${formatDateTime(n.published_at)}` : "Draft"}
                {n.expires_at ? ` · expires ${formatDateTime(n.expires_at)}` : ""}
                {canManage && n.status !== "draft" ? ` · read by ${readCounts.get(n.id) ?? 0}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {n.status === "published" && !readIds.has(n.id) ? (
                  <ActionForm action={markNoticeReadAction} inline>
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="path" value={path} />
                    <SubmitButton size="sm" variant="ghost">Mark as read</SubmitButton>
                  </ActionForm>
                ) : null}
                {canManage
                  ? (n.status === "draft" ? ["publish", "archive"] : n.status === "published" ? [n.is_pinned ? "unpin" : "pin", "archive"] : []).map((action) => (
                      <ActionForm key={action} action={setNoticeStateAction} inline>
                        <input type="hidden" name="id" value={n.id} />
                        <input type="hidden" name="action" value={action} />
                        <input type="hidden" name="scope" value={scope} />
                        <input type="hidden" name="club_id" value={clubId} />
                        <SubmitButton size="sm" variant={action === "publish" ? "primary" : "secondary"}>{action}</SubmitButton>
                      </ActionForm>
                    ))
                  : null}
              </div>
              {canManage && n.status !== "archived" ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-primary">Edit</summary>
                  <div className="mt-3">
                    <ActionForm action={saveNoticeAction}>
                      <input type="hidden" name="scope" value={scope} />
                      <input type="hidden" name="club_id" value={clubId} />
                      <input type="hidden" name="id" value={n.id} />
                      {scope === "club" ? (
                        <Field label="Audience" name="audience">
                          <Select name="audience" defaultValue={n.audience}>
                            <option value="members">All members</option>
                            <option value="leadership">Leadership only</option>
                          </Select>
                        </Field>
                      ) : <input type="hidden" name="audience" value="all_users" />}
                      <Field label="Title" name="title"><Input name="title" defaultValue={n.title} required /></Field>
                      <Field label="Message" name="body"><Textarea name="body" defaultValue={n.body} required rows={5} /></Field>
                      <Field label="Expires (optional)" name="expires_at"><Input name="expires_at" type="datetime-local" defaultValue={isoToDhakaLocal(n.expires_at)} /></Field>
                      <SubmitButton size="sm" variant="secondary">Save changes</SubmitButton>
                    </ActionForm>
                  </div>
                </details>
              ) : null}
            </Card>
          );
        })
      )}
    </div>
  );
}
