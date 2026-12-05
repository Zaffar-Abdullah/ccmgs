import "server-only";
import { siteUrl } from "@/lib/env";

export type OutboxEmail = {
  id: string;
  to_email: string;
  subject: string;
  template: string;
  payload: { title?: string; link?: string | null };
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

// Emails say only what changed and link back to the app. No sensitive details.
export function renderEmail(email: OutboxEmail): { html: string; text: string } {
  const title = escapeHtml(email.payload.title ?? email.subject);
  const link = siteUrl(email.payload.link && email.payload.link.startsWith("/") ? email.payload.link : "/notifications");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px">
<h2 style="color:#24467f">${title}</h2>
<p>There is an update for you in CCMGS. Sign in to see the details.</p>
<p><a href="${link}" style="display:inline-block;padding:10px 16px;background:#24467f;color:#fff;text-decoration:none;border-radius:6px">Open CCMGS</a></p>
<p style="color:#666;font-size:12px">You can turn off non-essential emails in Notifications &gt; Email preferences.</p>
</div>`;
  const text = `${email.payload.title ?? email.subject}\n\nThere is an update for you in CCMGS. Open: ${link}\n`;
  return { html, text };
}

// Sends one email through the Resend REST API. The idempotency key stops
// duplicate sends when a retry happens after a timeout.
export async function sendWithResend(
  email: OutboxEmail,
  apiKey: string,
  from: string,
): Promise<{ ok: true; providerId: string } | { ok: false; error: string }> {
  const { html, text } = renderEmail(email);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `ccmgs-${email.id}`,
      },
      body: JSON.stringify({ from, to: [email.to_email], subject: email.subject, html, text }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!response.ok) return { ok: false, error: `${response.status}: ${body.message ?? "send failed"}`.slice(0, 300) };
    return { ok: true, providerId: body.id ?? "unknown" };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 300) : "network error" };
  }
}
