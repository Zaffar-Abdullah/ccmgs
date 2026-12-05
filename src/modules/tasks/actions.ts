"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dhakaLocalToIso } from "@/lib/format";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

export async function createTaskAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      club_id: z.uuid(),
      title: z.string().trim().min(3, "At least 3 characters").max(150),
      description: z.string().trim().max(5000),
      priority: z.enum(["low", "medium", "high", "urgent"]),
      due_at: z.string(),
    })
    .safeParse({
      club_id: formString(formData, "club_id"),
      title: formString(formData, "title"),
      description: formString(formData, "description"),
      priority: formString(formData, "priority"),
      due_at: formString(formData, "due_at"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  const assignees = formData.getAll("assignees").filter((v): v is string => typeof v === "string" && z.uuid().safeParse(v).success);
  const supabase = await createClient();
  const { data: taskId, error } = await supabase.rpc("save_task", {
    p_id: null,
    p_club_id: parsed.data.club_id,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_priority: parsed.data.priority,
    p_due_at: parsed.data.due_at ? dhakaLocalToIso(parsed.data.due_at) : null,
  });
  if (error) return fromDbError(error);
  if (assignees.length > 0) {
    const { error: assignError } = await supabase.rpc("assign_task", { p_task_id: taskId as string, p_user_ids: assignees });
    if (assignError) return fromDbError(assignError);
  }
  revalidatePath(`/clubs/${parsed.data.club_id}/tasks`);
  return ok("Task created.");
}

export async function setTaskStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ task_id: z.uuid(), club_id: z.uuid(), status: z.enum(["todo", "in_progress", "blocked", "done", "cancelled"]) })
    .safeParse({ task_id: formString(formData, "task_id"), club_id: formString(formData, "club_id"), status: formString(formData, "status") });
  if (!parsed.success) return fail("Invalid request.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_task_status", { p_task_id: parsed.data.task_id, p_status: parsed.data.status });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${parsed.data.club_id}/tasks`);
  return ok("Status updated.");
}
