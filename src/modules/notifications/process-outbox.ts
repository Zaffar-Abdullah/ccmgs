import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/server-env";
import { sendWithResend, type OutboxEmail } from "@/modules/notifications/email";

// Claims due emails, sends them, and records each result. Safe to run often:
// rows are claimed with FOR UPDATE SKIP LOCKED, so two runs never send the same email.
export async function processOutbox(limit = 20): Promise<{ sent: number; failed: number }> {
  const env = getServerEnv();
  const admin = createAdminClient();
  let sent = 0;
  let failed = 0;
  try {
    if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
    const { data, error } = await admin.rpc("claim_email_batch", { p_limit: limit });
    if (error) throw new Error(`claim failed: ${error.message}`);
    for (const email of (data ?? []) as OutboxEmail[]) {
      const result = await sendWithResend(email, env.RESEND_API_KEY, env.EMAIL_FROM);
      await admin.rpc("complete_email", {
        p_id: email.id,
        p_ok: result.ok,
        p_provider_id: result.ok ? result.providerId : null,
        p_error: result.ok ? null : result.error,
      });
      if (result.ok) sent++;
      else failed++;
    }
    await admin.rpc("record_job_run", { p_job: "email-outbox", p_ok: true, p_processed: sent + failed });
  } catch (error) {
    await admin.rpc("record_job_run", { p_job: "email-outbox", p_ok: false, p_processed: sent + failed, p_error: error instanceof Error ? error.message : "unknown" });
    throw error;
  }
  return { sent, failed };
}
