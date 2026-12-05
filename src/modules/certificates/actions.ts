"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, formString, fromDbError, fromZodError, ok, type ActionState } from "@/lib/result";

export async function issueCertificatesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ event_id: z.uuid(), path: z.string().startsWith("/") })
    .safeParse({ event_id: formString(formData, "event_id"), path: formString(formData, "path") });
  if (!parsed.success) return fail("Invalid request.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("issue_certificates", { p_event_id: parsed.data.event_id });
  if (error) return fromDbError(error);
  revalidatePath(parsed.data.path);
  const count = Number(data);
  return ok(count > 0 ? `Issued ${count} certificate${count === 1 ? "" : "s"}.` : "Everyone eligible already has a certificate.");
}

export async function changeCertificateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ certificate_id: z.uuid(), action: z.enum(["revoke", "reissue"]), path: z.string().startsWith("/"), reason: z.string().trim().min(3, "Give a reason").max(500) })
    .safeParse({
      certificate_id: formString(formData, "certificate_id"),
      action: formString(formData, "action"),
      path: formString(formData, "path"),
      reason: formString(formData, "reason"),
    });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc(parsed.data.action === "revoke" ? "revoke_certificate" : "reissue_certificate", {
    p_certificate_id: parsed.data.certificate_id,
    p_reason: parsed.data.reason,
  });
  if (error) return fromDbError(error);
  revalidatePath(parsed.data.path);
  return ok(parsed.data.action === "revoke" ? "Certificate revoked." : "Certificate reissued with a new number.");
}
