"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dhakaLocalToIso } from "@/lib/format";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

const clubId = z.uuid();

export async function updateClubProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      club_id: clubId,
      tagline: z.string().trim().max(160),
      description: z.string().trim().max(5000),
      mission: z.string().trim().max(2000),
      contact_email: z.union([z.literal(""), z.email("Enter a valid email")]),
      links: z.string().max(2000),
    })
    .safeParse({
      club_id: formString(formData, "club_id"),
      tagline: formString(formData, "tagline"),
      description: formString(formData, "description"),
      mission: formString(formData, "mission"),
      contact_email: formString(formData, "contact_email").trim(),
      links: formString(formData, "links"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  // One link per line: "Label | https://..."
  const links = parsed.data.links
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, url] = line.split("|").map((p) => p.trim());
      return { label: label ?? "", url: url ?? "" };
    });
  if (links.length > 6 || links.some((l) => !l.label || !/^https:\/\/\S{3,300}$/.test(l.url))) {
    return { status: "error", message: "Check the links.", fieldErrors: { links: ["Up to 6 lines like: Facebook | https://..."] } };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_club_profile", {
    p_club_id: parsed.data.club_id,
    p_tagline: parsed.data.tagline,
    p_description: parsed.data.description,
    p_mission: parsed.data.mission,
    p_contact_email: parsed.data.contact_email,
    p_social_links: links,
  });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${parsed.data.club_id}`, "layout");
  return ok("Club profile saved.");
}

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export async function uploadClubLogoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = clubId.safeParse(formString(formData, "club_id"));
  const file = formData.get("logo");
  if (!id.success || !(file instanceof File) || file.size === 0) return fail("Choose an image file.");
  const ext = LOGO_TYPES[file.type];
  if (!ext) return fail("Use a PNG, JPEG or WebP image.");
  if (file.size > 1024 * 1024) return fail("The logo must be 1 MB or smaller.");
  const supabase = await createClient();
  const path = `${id.data}/logo-${Date.now()}.${ext}`;
  // Storage RLS allows the upload only for users with club.profile.edit.
  const { error: uploadError } = await supabase.storage.from("club-logos").upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return fail("Upload failed. Only the Club Head can change the logo.");
  const { error } = await supabase.rpc("set_club_logo", { p_club_id: id.data, p_path: path });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${id.data}`, "layout");
  return ok("Logo updated.");
}

export async function updateClubSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = clubId.safeParse(formString(formData, "club_id"));
  if (!id.success) return fail("Invalid club.");
  const term = formString(formData, "membership_term_months").trim();
  const termValue = term === "" ? null : Number(term);
  if (termValue !== null && (!Number.isInteger(termValue) || termValue < 1 || termValue > 60)) {
    return { status: "error", message: "Check the term.", fieldErrors: { membership_term_months: ["1-60 months, or empty for no expiry"] } };
  }
  const questions = [];
  for (let i = 1; i <= 10; i++) {
    const label = formString(formData, `q${i}_label`).trim();
    if (!label) continue;
    if (label.length < 3 || label.length > 200) return fail(`Question ${i} must be 3-200 characters.`);
    questions.push({
      id: `q${i}`,
      label,
      type: formString(formData, `q${i}_type`) === "long_text" ? "long_text" : "short_text",
      required: formData.get(`q${i}_required`) === "on",
    });
  }
  const opensRaw = formString(formData, "recruitment_opens_at");
  const closesRaw = formString(formData, "recruitment_closes_at");
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_club_settings", {
    p_club_id: id.data,
    p_membership_term_months: termValue,
    p_recruitment_open: formData.get("recruitment_open") === "on",
    p_recruitment_opens_at: opensRaw ? dhakaLocalToIso(opensRaw) : null,
    p_recruitment_closes_at: closesRaw ? dhakaLocalToIso(closesRaw) : null,
    p_application_questions: questions,
    p_directory_visibility: formString(formData, "directory_visibility") === "leadership" ? "leadership" : "members",
  });
  if (error) return fromDbError(error);
  revalidatePath(`/clubs/${id.data}/settings`);
  return ok("Settings saved.");
}
