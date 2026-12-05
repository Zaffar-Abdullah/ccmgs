import { expect, type Page } from "@playwright/test";

// Local Supabase sends every email to a local test inbox (Mailpit).
// Nothing here sends real email.
const INBOX_URL = process.env.E2E_INBOX_URL ?? "http://localhost:54324";

export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.edu`;
}

export const TEST_PASSWORD = "e2eTestPassword2026";

// Finds the newest email sent to `to` and returns the first CCMGS link in it.
export async function latestEmailLink(to: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(`${INBOX_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    if (search.ok) {
      const body = (await search.json()) as { messages?: { ID: string }[] };
      const id = body.messages?.[0]?.ID;
      if (id) {
        const message = (await (await fetch(`${INBOX_URL}/api/v1/message/${id}`)).json()) as { HTML?: string; Text?: string };
        const html = (message.HTML ?? message.Text ?? "").replace(/&amp;/g, "&");
        const link = html.match(/https?:\/\/[^"'\s<>]+\/auth\/confirm[^"'\s<>]*/)?.[0];
        if (link) return link;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No confirmation email found for ${to}`);
}

export async function signUpAndConfirm(page: Page, email: string): Promise<void> {
  await page.goto("/signup");
  await page.getByLabel("University email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(TEST_PASSWORD);
  await page.getByLabel("Confirm password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/check-email/);
  await page.goto(await latestEmailLink(email));
  await expect(page).toHaveURL(/\/account/);
}

export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}
