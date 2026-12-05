import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { Badge, Card, EmptyState, StatusBadge, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { createTaskAction, setTaskStatusAction } from "@/modules/tasks/actions";

export const metadata = { title: "Tasks" };

type Task = {
  id: string; title: string; description: string | null; priority: string; status: string; due_at: string | null;
  assignees: { user_id: string; full_name: string | null }[]; mine: boolean;
};
type Person = { user_id: string; full_name: string | null };

const PRIORITY_TONE = { low: "neutral", medium: "info", high: "warning", urgent: "danger" } as const;

export default async function TasksPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const manage = can(club, "tasks.manage");
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_club_tasks", { p_club_id: clubId });
  const tasks = (data ?? []) as Task[];
  const people = manage ? (((await supabase.rpc("list_club_people", { p_club_id: clubId })).data ?? []) as Person[]) : [];

  return (
    <div className="space-y-6">
      {manage ? (
        <Card title="New task">
          <ActionForm action={createTaskAction} resetOnSuccess>
            <input type="hidden" name="club_id" value={clubId} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Title" name="title"><Input name="title" required maxLength={150} /></Field>
              <Field label="Priority" name="priority">
                <Select name="priority" defaultValue="medium">
                  {["low", "medium", "high", "urgent"].map((p) => <option key={p} value={p}>{p}</option>)}
                </Select>
              </Field>
              <Field label="Deadline" name="due_at"><Input name="due_at" type="datetime-local" /></Field>
            </div>
            <Field label="Description" name="description"><Textarea name="description" rows={2} maxLength={5000} /></Field>
            {people.length > 0 ? (
              <fieldset>
                <legend className="mb-1 text-sm font-medium">Assign to</legend>
                <div className="grid gap-1 sm:grid-cols-3">
                  {people.map((p) => (
                    <label key={p.user_id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="assignees" value={p.user_id} /> {p.full_name}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <SubmitButton>Create task</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}
      {tasks.length === 0 ? <EmptyState title="No tasks yet" /> : (
        <Table head={["Task", "Priority", "Assignees", "Deadline", "Status", ""]}>
          {tasks.map((t) => (
            <tr key={t.id}>
              <Td>
                <p className="font-medium">{t.title}</p>
                {t.description ? <p className="text-xs text-muted-foreground">{t.description}</p> : null}
              </Td>
              <Td><Badge tone={PRIORITY_TONE[t.priority as keyof typeof PRIORITY_TONE]}>{t.priority}</Badge></Td>
              <Td>{t.assignees.map((a) => a.full_name).join(", ") || "—"}</Td>
              <Td>{formatDateTime(t.due_at)}</Td>
              <Td><StatusBadge status={t.status} /></Td>
              <Td>
                {(manage || t.mine) && !["done", "cancelled"].includes(t.status) ? (
                  <ActionForm action={setTaskStatusAction} inline>
                    <input type="hidden" name="task_id" value={t.id} />
                    <input type="hidden" name="club_id" value={clubId} />
                    <Select name="status" defaultValue={t.status} className="h-8 w-32 py-0" aria-label="Task status">
                      <option value="todo">to do</option>
                      <option value="in_progress">in progress</option>
                      <option value="blocked">blocked</option>
                      <option value="done">done</option>
                      {manage ? <option value="cancelled">cancelled</option> : null}
                    </Select>
                    <SubmitButton size="sm" variant="secondary">Update</SubmitButton>
                  </ActionForm>
                ) : null}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
