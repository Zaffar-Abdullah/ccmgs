import { expect, test } from "@playwright/test";

// Requires: npx supabase start. Uses only public pages, so no login is needed.
test.describe("public club directory", () => {
  test("directory loads for a visitor who is not signed in", async ({ page }) => {
    await page.goto("/directory");
    await expect(page.getByRole("heading", { name: "Club directory" })).toBeVisible();
  });

  test("an unknown club slug shows the not-found page", async ({ page }) => {
    const response = await page.goto("/directory/this-club-does-not-exist");
    expect(response?.status()).toBe(404);
  });

  test("club workspace pages require sign-in", async ({ page }) => {
    await page.goto("/clubs/00000000-0000-0000-0000-000000000000/members");
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});
