"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

const uuid = z.uuid("Invalid id");

async function rpc(fn: string, args: Record<string, unknown>, success: string, paths: string[]): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) return fromDbError(error);
  for (const p of paths) revalidatePath(p);
  return ok(success);
}

export async function decideAccountAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ user_id: uuid, decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(500) })
    .safeParse({ user_id: formString(formData, "user_id"), decision: formString(formData, "decision"), reason: formString(formData, "reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  if (parsed.data.decision === "reject" && parsed.data.reason.length < 3) return fail("Write a short reason for the student.");
  return rpc(
    "admin_decide_account",
    { p_user_id: parsed.data.user_id, p_decision: parsed.data.decision, p_reason: parsed.data.reason || null },
    parsed.data.decision === "approve" ? "Account approved." : "Account rejected.",
    ["/admin/accounts", "/admin"],
  );
}

export async function setAccountStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ user_id: uuid, status: z.enum(["active", "suspended", "deactivated"]), reason: z.string().trim().min(3, "Give a reason").max(500) })
    .safeParse({ user_id: formString(formData, "user_id"), status: formString(formData, "status"), reason: formString(formData, "reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  return rpc(
    "admin_set_account_status",
    { p_user_id: parsed.data.user_id, p_status: parsed.data.status, p_reason: parsed.data.reason },
    `Account set to ${parsed.data.status}.`,
    ["/admin/accounts"],
  );
}

async function findActiveUserByEmail(email: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("user_id").eq("email", email.trim().toLowerCase()).eq("account_status", "active").maybeSingle();
  return (data as { user_id: string } | null)?.user_id ?? null;
}

export async function grantAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ email: z.email("Enter an email") }).safeParse({ email: formString(formData, "email").trim() });
  if (!parsed.success) return fromZodError(parsed.error);
  const userId = await findActiveUserByEmail(parsed.data.email);
  if (!userId) return fail("No active account uses that email.");
  return rpc("admin_grant_platform_admin", { p_user_id: userId }, "Master Admin added.", ["/admin/settings"]);
}

export async function revokeAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = uuid.safeParse(formString(formData, "user_id"));
  if (!parsed.success) return fail("Invalid account.");
  return rpc("admin_revoke_platform_admin", { p_user_id: parsed.data }, "Master Admin removed.", ["/admin/settings"]);
}

export async function createClubAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      name: z.string().trim().min(3, "At least 3 characters").max(120),
      slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, digits and single dashes").min(3).max(60),
    })
    .safeParse({ name: formString(formData, "name"), slug: formString(formData, "slug") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_create_club", { p_name: parsed.data.name, p_slug: parsed.data.slug });
  if (error) return fromDbError(error);
  revalidatePath("/admin/clubs");
  redirect(`/admin/clubs/${data as string}`);
}

export async function renameClubAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ club_id: uuid, name: z.string().trim().min(3).max(120) })
    .safeParse({ club_id: formString(formData, "club_id"), name: formString(formData, "name") });
  if (!parsed.success) return fromZodError(parsed.error);
  return rpc("admin_rename_club", { p_club_id: parsed.data.club_id, p_name: parsed.data.name }, "Club renamed.", [
    `/admin/clubs/${parsed.data.club_id}`, "/admin/clubs",
  ]);
}

export async function setClubStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ club_id: uuid, status: z.enum(["active", "suspended", "archived"]), reason: z.string().trim().max(500) })
    .safeParse({ club_id: formString(formData, "club_id"), status: formString(formData, "status"), reason: formString(formData, "reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  return rpc(
    "admin_set_club_status",
    { p_club_id: parsed.data.club_id, p_status: parsed.data.status, p_reason: parsed.data.reason || null },
    `Club is now ${parsed.data.status}.`,
    [`/admin/clubs/${parsed.data.club_id}`, "/admin/clubs"],
  );
}

export async function appointHeadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ club_id: uuid, email: z.email("Enter the new Head's email"), reason: z.string().trim().max(500) })
    .safeParse({ club_id: formString(formData, "club_id"), email: formString(formData, "email").trim(), reason: formString(formData, "reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  const userId = await findActiveUserByEmail(parsed.data.email);
  if (!userId) return fail("No active account uses that email.");
  return rpc(
    "admin_appoint_club_head",
    { p_club_id: parsed.data.club_id, p_user_id: userId, p_reason: parsed.data.reason || null },
    "Club Head saved.",
    [`/admin/clubs/${parsed.data.club_id}`, "/admin/clubs"],
  );
}

export async function setHeadStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ assignment_id: uuid, club_id: uuid, status: z.enum(["active", "suspended", "ended"]), reason: z.string().trim().min(3, "Give a reason").max(500) })
    .safeParse({
      assignment_id: formString(formData, "assignment_id"),
      club_id: formString(formData, "club_id"),
      status: formString(formData, "status"),
      reason: formString(formData, "reason"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  return rpc(
    "admin_set_club_head_status",
    { p_assignment_id: parsed.data.assignment_id, p_status: parsed.data.status, p_reason: parsed.data.reason },
    "Club Head updated.",
    [`/admin/clubs/${parsed.data.club_id}`, "/admin/clubs"],
  );
}

export async function updateSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ email_daily_cap: z.coerce.number().int().min(0).max(100), privacy_notice_version: z.string().trim().min(1).max(40) })
    .safeParse({ email_daily_cap: formString(formData, "email_daily_cap"), privacy_notice_version: formString(formData, "privacy_notice_version") });
  if (!parsed.success) return fromZodError(parsed.error);
  return rpc(
    "admin_update_settings",
    {
      p_app_email_enabled: formData.get("app_email_enabled") === "on",
      p_email_daily_cap: parsed.data.email_daily_cap,
      p_privacy_notice_version: parsed.data.privacy_notice_version,
    },
    "Settings saved.",
    ["/admin/settings"],
  );
}

export async function upsertDomainAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const domain = formString(formData, "domain").trim().toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
    return { status: "error", message: "Enter a domain like university.edu", fieldErrors: { domain: ["Invalid domain"] } };
  }
  const active = formString(formData, "is_active") !== "false";
  return rpc("admin_upsert_domain", { p_domain: domain, p_is_active: active }, `Domain ${domain} saved.`, ["/admin/settings"]);
}
