"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

const ERRORS = {
  WINDOW_CLOSED: "This club is not accepting applications right now.",
};

export async function applyToClubAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formString(formData, "club_id"));
  if (!id.success) return fail("Invalid club.");
  const answers: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (/^q\d{1,2}$/.test(key) && typeof value === "string") answers[key] = value.slice(0, 2000);
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_to_club", { p_club_id: id.data, p_answers: answers });
  if (error) return fromDbError(error, ERRORS);
  revalidatePath("/my/applications");
  revalidatePath("/directory", "layout");
  return ok("Application sent. You will be notified when it is reviewed.");
}

export async function withdrawApplicationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formString(formData, "application_id"));
  if (!id.success) return fail("Invalid application.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_application", { p_application_id: id.data });
  if (error) return fromDbError(error);
  revalidatePath("/my/applications");
  return ok("Application withdrawn.");
}

export async function decideApplicationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ application_id: z.uuid(), club_id: z.uuid(), decision: z.enum(["approve", "reject"]), remarks: z.string().trim().max(1000) })
    .safeParse({
      application_id: formString(formData, "application_id"),
      club_id: formString(formData, "club_id"),
      decision: formString(formData, "decision"),
      remarks: formString(formData, "remarks"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  if (parsed.data.decision === "reject" && parsed.data.remarks.length < 3) return fail("Add remarks when rejecting.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_application", {
    p_application_id: parsed.data.application_id,
    p_decision: parsed.data.decision,
    p_remarks: parsed.data.remarks || null,
  });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${parsed.data.club_id}/applications`);
  revalidatePath(`/clubs/${parsed.data.club_id}/members`);
  return ok(parsed.data.decision === "approve" ? "Approved. The student is now a member." : "Application rejected.");
}

export async function setMembershipStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ membership_id: z.uuid(), club_id: z.uuid(), action: z.enum(["suspend", "restore", "remove", "renew"]), reason: z.string().trim().max(500) })
    .safeParse({
      membership_id: formString(formData, "membership_id"),
      club_id: formString(formData, "club_id"),
      action: formString(formData, "action"),
      reason: formString(formData, "reason"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_membership_status", {
    p_membership_id: parsed.data.membership_id,
    p_action: parsed.data.action,
    p_reason: parsed.data.reason || null,
  });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${parsed.data.club_id}/members`);
  return ok("Membership updated.");
}

export async function leaveClubAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formString(formData, "club_id"));
  if (!id.success) return fail("Invalid club.");
  if (formString(formData, "confirm") !== "LEAVE") return fail('Type LEAVE to confirm.');
  const supabase = await createClient();
  const { error } = await supabase.rpc("leave_club", { p_club_id: id.data });
  if (error) return fromDbError(error);
  revalidatePath("/my/clubs");
  return ok("You left the club.");
}
