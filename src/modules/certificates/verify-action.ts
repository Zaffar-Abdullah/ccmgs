"use server";

import { redirect } from "next/navigation";

// Shared by the landing page and /verify: opens the result page for a well-formed code.
export async function goToCertificateAction(formData: FormData) {
  const code = String(formData.get("code") ?? "").trim().toLowerCase();
  redirect(/^[0-9a-f]{32}$/.test(code) ? `/verify/${code}` : "/verify?invalid=1");
}
