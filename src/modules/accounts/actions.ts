"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

const profileSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(100),
  student_id: z.string().trim().regex(/^[A-Za-z0-9-]{3,30}$/, "3-30 letters, digits or dashes"),
  department: z.string().trim().min(2, "Enter your department").max(100),
  batch: z.string().trim().min(1, "Enter your batch").max(30),
  accept: z.literal("on", { error: "You must accept the privacy notice" }),
});

export async function completeProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = profileSchema.safeParse({
    full_name: formString(formData, "full_name"),
    student_id: formString(formData, "student_id"),
    department: formString(formData, "department"),
    batch: formString(formData, "batch"),
    accept: formData.get("accept") ?? undefined,
  });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_profile", {
    p_full_name: parsed.data.full_name,
    p_student_id: parsed.data.student_id,
    p_department: parsed.data.department,
    p_batch: parsed.data.batch,
    p_accept_privacy: true,
  });
  if (error) return fromDbError(error);
  revalidatePath("/account");
  return ok("Profile submitted. A Master Admin will review your account.");
}
