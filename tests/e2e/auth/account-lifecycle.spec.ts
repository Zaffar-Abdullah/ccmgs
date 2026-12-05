import { expect, test } from "@playwright/test";
import { signIn, signUpAndConfirm, uniqueEmail } from "../fixtures/auth";

// Requires: npx supabase start (local inbox + example.edu allowed by the seed).
test.describe("account lifecycle", () => {
  test("a disallowed email domain cannot sign up", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("University email").fill(`someone.${Date.now()}@gmail.com`);
    await page.getByLabel("Password", { exact: true }).fill("e2eTestPassword2026");
    await page.getByLabel("Confirm password").fill("e2eTestPassword2026");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("alert")).toContainText("university email");
  });

  test("sign up, confirm by email, complete profile, then wait for approval", async ({ page }) => {
    const email = uniqueEmail("student");
    await signUpAndConfirm(page, email);
    await expect(page.getByText("Complete your profile")).toBeVisible();

    await page.getByLabel("Full name").fill("Test Student");
    await page.getByLabel("Student ID").fill(`E2E-${Date.now() % 100000}`);
    await page.getByLabel("Department").fill("ICE");
    await page.getByLabel("Batch").fill("242");
    await page.getByLabel(/privacy notice/).check();
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Profile submitted" })).toBeVisible();

    // An unapproved account is sent back to /account from protected pages.
    await page.goto("/home");
    await expect(page).toHaveURL(/\/account/);
  });

  test("an unconfirmed user cannot sign in", async ({ page }) => {
    const email = uniqueEmail("unconfirmed");
    await page.goto("/signup");
    await page.getByLabel("University email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("e2eTestPassword2026");
    await page.getByLabel("Confirm password").fill("e2eTestPassword2026");
    await page.getByRole("button", { name: "Create account" }).click();
    await signIn(page, email);
    await expect(page.getByRole("alert")).toContainText("confirm your email");
  });

  test("signed-out visitors are redirected from private pages", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  });
});
