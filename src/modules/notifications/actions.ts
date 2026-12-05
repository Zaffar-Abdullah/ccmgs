"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/context";
import { fail, formString, fromDbError, ok, type ActionState } from "@/lib/result";
import { processOutbox } from "@/modules/notifications/process-outbox";

export async function markNotificationsReadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = formString(formData, "id");
  const ids = id ? [id] : null;
  if (id && !z.uuid().safeParse(id).success) return fail("Invalid notification.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: ids });
  if (error) return fromDbError(error);
  revalidatePath("/notifications");
  return ok(ids ? "Marked as read." : "All notifications marked as read.");
}

export async function setEmailPreferenceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const type = formString(formData, "type");
  if (!/^[a-z_]+\.[a-z_]+$/.test(type)) return fail("Invalid type.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_notification_preference", { p_type: type, p_email_enabled: formString(formData, "enabled") === "true" });
  if (error) return fromDbError(error);
  revalidatePath("/notifications");
  return ok("Preference saved.");
}

// Master Admin "process queue now" button, for when the scheduler is not set up yet.
// The ActionForm signature passes (previous state, form data); neither is needed here.
export async function processOutboxNowAction(...args: [ActionState, FormData]): Promise<ActionState> {
  void args;
  await requireAdmin();
  try {
    const { sent, failed } = await processOutbox(20);
    revalidatePath("/admin/health");
    return ok(`Processed the queue: ${sent} sent, ${failed} failed.`);
  } catch (error) {
    revalidatePath("/admin/health");
    return fail(error instanceof Error ? `Queue processing failed: ${error.message}` : "Queue processing failed.");
  }
}
