"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, formString, fromDbError, ok, type ActionState } from "@/lib/result";

export async function resolveReportAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ report_id: z.uuid(), action: z.enum(["delete", "dismiss"]) })
    .safeParse({ report_id: formString(formData, "report_id"), action: formString(formData, "action") });
  if (!parsed.success) return fail("Invalid request.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_report", { p_report_id: parsed.data.report_id, p_action: parsed.data.action });
  if (error) return fromDbError(error);
  revalidatePath("/moderation");
  return ok(parsed.data.action === "delete" ? "Message deleted." : "Report dismissed.");
}
