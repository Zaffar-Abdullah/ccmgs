"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dhakaLocalToIso } from "@/lib/format";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

export async function saveMeetingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      club_id: z.uuid(),
      title: z.string().trim().min(3, "At least 3 characters").max(150),
      agenda: z.string().trim().max(5000),
      location: z.string().trim().max(200),
      starts_at: z.string().min(1, "Choose a start time"),
      ends_at: z.string().min(1, "Choose an end time"),
    })
    .safeParse({
      club_id: formString(formData, "club_id"),
      title: formString(formData, "title"),
      agenda: formString(formData, "agenda"),
      location: formString(formData, "location"),
      starts_at: formString(formData, "starts_at"),
      ends_at: formString(formData, "ends_at"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  const starts = dhakaLocalToIso(parsed.data.starts_at);
  const ends = dhakaLocalToIso(parsed.data.ends_at);
  if (!starts || !ends) return fail("Invalid date.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_meeting", {
    p_id: null,
    p_club_id: parsed.data.club_id,
    p_title: parsed.data.title,
    p_agenda: parsed.data.agenda,
    p_location: parsed.data.location,
    p_starts_at: starts,
    p_ends_at: ends,
  });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${parsed.data.club_id}/meetings`);
  return ok("Meeting scheduled. Members were notified.");
}

export async function setMeetingStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ id: z.uuid(), club_id: z.uuid(), status: z.enum(["completed", "cancelled"]), minutes: z.string().trim().max(10000) })
    .safeParse({
      id: formString(formData, "id"),
      club_id: formString(formData, "club_id"),
      status: formString(formData, "status"),
      minutes: formString(formData, "minutes"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_meeting_status", { p_id: parsed.data.id, p_status: parsed.data.status, p_minutes: parsed.data.minutes || null });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${parsed.data.club_id}/meetings`);
  return ok(`Meeting ${parsed.data.status}.`);
}

export async function recordAttendanceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const meetingId = z.uuid().safeParse(formString(formData, "meeting_id"));
  const clubId = formString(formData, "club_id");
  if (!meetingId.success) return fail("Invalid meeting.");
  const supabase = await createClient();
  let saved = 0;
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("att_") || typeof value !== "string" || !value) continue;
    const userId = key.slice(4);
    if (!z.uuid().safeParse(userId).success || !["present", "absent", "excused"].includes(value)) continue;
    const { error } = await supabase.rpc("record_meeting_attendance", { p_meeting_id: meetingId.data, p_user_id: userId, p_status: value });
    if (error) return fromDbError(error);
    saved++;
  }
  revalidatePath(`/clubs/${clubId}/meetings`);
  return ok(`Attendance saved for ${saved} people.`);
}
