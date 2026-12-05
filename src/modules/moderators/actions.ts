"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DELEGABLE_PERMISSIONS } from "@/lib/auth/permissions";
import { fail, formString, fromDbError, ok, type ActionState } from "@/lib/result";

function selectedCodes(formData: FormData): string[] {
  return formData.getAll("codes").filter((c): c is string => typeof c === "string" && (DELEGABLE_PERMISSIONS as string[]).includes(c));
}

export async function appointModeratorAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ids = z.object({ club_id: z.uuid(), user_id: z.uuid("Choose a member") }).safeParse({
    club_id: formString(formData, "club_id"),
    user_id: formString(formData, "user_id"),
  });
  if (!ids.success) return fail("Choose a member.");
  const codes = selectedCodes(formData);
  if (codes.length === 0) return fail("Choose at least one permission.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("appoint_moderator", { p_club_id: ids.data.club_id, p_user_id: ids.data.user_id, p_codes: codes });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${ids.data.club_id}/moderators`);
  return ok("Moderator appointed.");
}

export async function setModeratorPermissionsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ids = z.object({ club_id: z.uuid(), assignment_id: z.uuid() }).safeParse({
    club_id: formString(formData, "club_id"),
    assignment_id: formString(formData, "assignment_id"),
  });
  if (!ids.success) return fail("Invalid assignment.");
  const codes = selectedCodes(formData);
  if (codes.length === 0) return fail("Choose at least one permission, or end the role instead.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_moderator_permissions", { p_assignment_id: ids.data.assignment_id, p_codes: codes });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${ids.data.club_id}/moderators`);
  return ok("Permissions updated.");
}

export async function endModeratorAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ids = z.object({ club_id: z.uuid(), assignment_id: z.uuid() }).safeParse({
    club_id: formString(formData, "club_id"),
    assignment_id: formString(formData, "assignment_id"),
  });
  const reason = formString(formData, "reason").trim();
  if (!ids.success) return fail("Invalid assignment.");
  if (reason.length < 3) return fail("Give a reason.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_moderator", { p_assignment_id: ids.data.assignment_id, p_reason: reason });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${ids.data.club_id}/moderators`);
  return ok("Moderator role ended.");
}
