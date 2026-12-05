"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dhakaLocalToIso } from "@/lib/format";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

const EVENT_ERRORS = {
  EVENT_FULL: "The event is full and has no waitlist.",
  WINDOW_CLOSED: "Registration or check-in is closed right now.",
  VENUE_CONFLICT: "That venue is already booked for an overlapping time.",
  INVALID_TOKEN: "This QR code is not valid for this event.",
};

const eventSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  club_id: z.uuid(),
  title: z.string().trim().min(3, "At least 3 characters").max(150),
  description: z.string().trim().max(5000),
  venue_id: z.union([z.literal(""), z.uuid()]),
  location_text: z.string().trim().max(200),
  starts_at: z.string().min(1, "Choose a start time"),
  ends_at: z.string().min(1, "Choose an end time"),
  registration_opens_at: z.string(),
  registration_closes_at: z.string(),
  capacity: z.string().regex(/^\d*$/, "Whole number or empty"),
  visibility: z.enum(["members", "campus"]),
});

export async function saveEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = eventSchema.safeParse(Object.fromEntries(
    ["id", "club_id", "title", "description", "venue_id", "location_text", "starts_at", "ends_at", "registration_opens_at", "registration_closes_at", "capacity", "visibility"]
      .map((k) => [k, formString(formData, k)]),
  ));
  if (!parsed.success) return fromZodError(parsed.error);
  const d = parsed.data;
  const toIso = (v: string) => (v ? dhakaLocalToIso(v) : null);
  const starts = toIso(d.starts_at);
  const ends = toIso(d.ends_at);
  if (!starts || !ends) return fail("Invalid date.");
  const capacity = d.capacity === "" ? null : Number(d.capacity);
  if (capacity !== null && capacity < 1) return { status: "error", message: "Check capacity.", fieldErrors: { capacity: ["At least 1, or empty for unlimited"] } };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_event", {
    p_id: d.id || null,
    p_club_id: d.club_id,
    p_title: d.title,
    p_description: d.description,
    p_venue_id: d.venue_id || null,
    p_location_text: d.location_text,
    p_starts_at: starts,
    p_ends_at: ends,
    p_registration_opens_at: toIso(d.registration_opens_at),
    p_registration_closes_at: toIso(d.registration_closes_at),
    p_capacity: capacity,
    p_waitlist_enabled: formData.get("waitlist_enabled") === "on",
    p_visibility: d.visibility,
    p_certificates_enabled: formData.get("certificates_enabled") === "on",
  });
  if (error) return fromDbError(error, EVENT_ERRORS);
  revalidatePath(`/clubs/${d.club_id}/events`, "layout");
  if (!d.id) redirect(`/clubs/${d.club_id}/events/${data as string}`);
  return ok("Event saved.");
}

export async function setEventStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ id: z.uuid(), club_id: z.uuid(), action: z.enum(["publish", "cancel", "complete"]), reason: z.string().trim().max(500) })
    .safeParse({ id: formString(formData, "id"), club_id: formString(formData, "club_id"), action: formString(formData, "action"), reason: formString(formData, "reason") });
  if (!parsed.success) return fail("Invalid request.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_event_status", { p_id: parsed.data.id, p_action: parsed.data.action, p_reason: parsed.data.reason || null });
  if (error) return fromDbError(error, EVENT_ERRORS);
  revalidatePath(`/clubs/${parsed.data.club_id}/events`, "layout");
  revalidatePath(`/events/${parsed.data.id}`);
  return ok(`Event ${parsed.data.action === "publish" ? "published" : parsed.data.action === "cancel" ? "cancelled" : "completed"}.`);
}

export async function registerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formString(formData, "event_id"));
  if (!id.success) return fail("Invalid event.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_for_event", { p_event_id: id.data });
  if (error) return fromDbError(error, EVENT_ERRORS);
  revalidatePath(`/events/${id.data}`);
  revalidatePath("/my/events");
  return ok((data as { status: string }).status === "confirmed" ? "You are registered. Your seat is confirmed." : "The event is full, so you joined the waitlist.");
}

export async function cancelRegistrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formString(formData, "event_id"));
  if (!id.success) return fail("Invalid event.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_registration", { p_event_id: id.data });
  if (error) return fromDbError(error, EVENT_ERRORS);
  revalidatePath(`/events/${id.data}`);
  revalidatePath("/my/events");
  return ok("Registration cancelled.");
}

export async function organizerCancelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ registration_id: z.uuid(), path: z.string().startsWith("/"), reason: z.string().trim().min(3, "Give a reason").max(500) })
    .safeParse({ registration_id: formString(formData, "registration_id"), path: formString(formData, "path"), reason: formString(formData, "reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("organizer_cancel_registration", { p_registration_id: parsed.data.registration_id, p_reason: parsed.data.reason });
  if (error) return fromDbError(error);
  revalidatePath(parsed.data.path);
  return ok("Registration cancelled; the waitlist was updated.");
}

export async function manualCheckInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ registration_id: z.uuid(), path: z.string().startsWith("/"), reason: z.string().trim().min(3, "Give a reason").max(300) })
    .safeParse({ registration_id: formString(formData, "registration_id"), path: formString(formData, "path"), reason: formString(formData, "reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("manual_check_in", { p_registration_id: parsed.data.registration_id, p_reason: parsed.data.reason });
  if (error) return fromDbError(error);
  revalidatePath(parsed.data.path);
  return ok("Checked in manually (audited).");
}

export type ScanResult = { ok: boolean; message: string };

// Called by the scanner page with the text read from a student's QR code.
export async function checkInAction(eventId: string, token: string): Promise<ScanResult> {
  if (!z.uuid().safeParse(eventId).success) return { ok: false, message: "Invalid event." };
  const clean = token.trim().replace(/^ccmgs:/, "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_in", { p_event_id: eventId, p_token: clean });
  if (error) return { ok: false, message: fromDbError(error, EVENT_ERRORS).message ?? "Check-in failed." };
  const result = data as { result: string; full_name: string | null };
  return result.result === "checked_in"
    ? { ok: true, message: `Checked in: ${result.full_name ?? "student"}` }
    : { ok: false, message: `${result.full_name ?? "This student"} was already checked in.` };
}

// Issues a fresh single-use token and returns it as a QR image.
export async function issueTicketAction(eventId: string): Promise<{ ok: boolean; message?: string; qr?: string; checkedIn?: boolean }> {
  if (!z.uuid().safeParse(eventId).success) return { ok: false, message: "Invalid event." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("issue_checkin_token", { p_event_id: eventId });
  if (error) return { ok: false, message: fromDbError(error).message };
  if (!data) return { ok: true, checkedIn: true };
  const qr = await QRCode.toDataURL(`ccmgs:${data as string}`, { errorCorrectionLevel: "M", margin: 2, width: 280 });
  return { ok: true, qr };
}

export async function submitFeedbackAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ event_id: z.uuid(), rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(1000) })
    .safeParse({ event_id: formString(formData, "event_id"), rating: formString(formData, "rating"), comment: formString(formData, "comment") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_feedback", { p_event_id: parsed.data.event_id, p_rating: parsed.data.rating, p_comment: parsed.data.comment || null });
  if (error) return fromDbError(error);
  return ok("Thank you for your feedback.");
}

export async function saveVenueAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ id: z.union([z.literal(""), z.uuid()]), name: z.string().trim().min(2).max(120), location_note: z.string().trim().max(200), capacity: z.string().regex(/^\d*$/) })
    .safeParse({ id: formString(formData, "id"), name: formString(formData, "name"), location_note: formString(formData, "location_note"), capacity: formString(formData, "capacity") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_venue", {
    p_id: parsed.data.id || null,
    p_name: parsed.data.name,
    p_location_note: parsed.data.location_note,
    p_capacity: parsed.data.capacity ? Number(parsed.data.capacity) : null,
    p_is_active: formString(formData, "is_active") !== "false",
  });
  if (error) return fromDbError(error);
  revalidatePath("/admin/venues");
  return ok("Venue saved.");
}
