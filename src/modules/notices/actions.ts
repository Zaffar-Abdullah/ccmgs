"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dhakaLocalToIso } from "@/lib/format";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

const noticeSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  scope: z.enum(["platform", "club"]),
  club_id: z.union([z.literal(""), z.uuid()]),
  audience: z.enum(["all_users", "members", "leadership"]),
  title: z.string().trim().min(3, "At least 3 characters").max(150),
  body: z.string().trim().min(1, "Write the notice").max(10000),
  expires_at: z.string(),
});

function listPath(scope: string, clubId: string) {
  return scope === "platform" ? "/notices" : `/clubs/${clubId}/notices`;
}

export async function saveNoticeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = noticeSchema.safeParse({
    id: formString(formData, "id"),
    scope: formString(formData, "scope"),
    club_id: formString(formData, "club_id"),
    audience: formString(formData, "audience") || "all_users",
    title: formString(formData, "title"),
    body: formString(formData, "body"),
    expires_at: formString(formData, "expires_at"),
  });
  if (!parsed.success) return fromZodError(parsed.error);
  const expires = parsed.data.expires_at ? dhakaLocalToIso(parsed.data.expires_at) : null;
  if (parsed.data.expires_at && !expires) return fail("Invalid expiry date.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_notice", {
    p_id: parsed.data.id || null,
    p_scope: parsed.data.scope,
    p_club_id: parsed.data.club_id || null,
    p_audience: parsed.data.scope === "platform" ? "all_users" : parsed.data.audience,
    p_title: parsed.data.title,
    p_body: parsed.data.body,
    p_expires_at: expires,
  });
  if (error) return fromDbError(error);
  const path = listPath(parsed.data.scope, parsed.data.club_id);
  revalidatePath(path);
  if (!parsed.data.id) redirect(`${path}?saved=${data as string}`);
  return ok("Notice saved.");
}

export async function setNoticeStateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ id: z.uuid(), action: z.enum(["publish", "archive", "pin", "unpin"]), scope: z.enum(["platform", "club"]), club_id: z.string() })
    .safeParse({
      id: formString(formData, "id"),
      action: formString(formData, "action"),
      scope: formString(formData, "scope"),
      club_id: formString(formData, "club_id"),
    });
  if (!parsed.success) return fail("Invalid request.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_notice_state", { p_id: parsed.data.id, p_action: parsed.data.action });
  if (error) return fromDbError(error);
  revalidatePath(listPath(parsed.data.scope, parsed.data.club_id));
  return ok(`Notice ${parsed.data.action === "publish" ? "published" : parsed.data.action === "archive" ? "archived" : "updated"}.`);
}

export async function markNoticeReadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formString(formData, "id"));
  if (!id.success) return fail("Invalid notice.");
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return fail("Please sign in again.");
  // RLS allows this insert only for notices the reader can actually see.
  const { error } = await supabase.from("notice_reads").upsert({ notice_id: id.data, user_id: userId }, { onConflict: "notice_id,user_id", ignoreDuplicates: true });
  if (error) return fromDbError(error);
  revalidatePath(formString(formData, "path") || "/notices");
  return ok("Marked as read.");
}
