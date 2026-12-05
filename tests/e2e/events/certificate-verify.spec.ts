import { expect, test } from "@playwright/test";

// Requires: npx supabase start. Public verification works without signing in.
test.describe("certificate verification", () => {
  test("the verify form opens the result page for the typed code", async ({ page }) => {
    await page.goto("/verify");
    await expect(page.getByRole("heading", { name: "Verify a certificate" })).toBeVisible();
    await page.getByLabel("Verification code").fill("0000000000000000deadbeef00000000");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/verify\/0000000000000000deadbeef00000000/);
    await expect(page.getByText("No certificate matches this code")).toBeVisible();
  });

  test("events pages require sign-in", async ({ page }) => {
    await page.goto("/events");
    await expect(page).toHaveURL(/\/login\?next=%2Fevents/);
  });
});
