import { expect, test } from "@playwright/test";

// These checks do not need any data, only the running app.
test.describe("security guards", () => {
  test("the email job route refuses calls without the job secret", async ({ request }) => {
    const response = await request.post("/api/jobs/email-outbox");
    // 401 when JOB_SECRET is configured, 503 when the deployment has no server secrets.
    expect([401, 503]).toContain(response.status());
  });

  test("CSV export redirects visitors to sign in", async ({ page }) => {
    await page.goto("/api/reports/export?kind=club_members&id=00000000-0000-0000-0000-000000000000");
    await expect(page).toHaveURL(/\/login/);
  });

  test("admin pages redirect visitors to sign in", async ({ page }) => {
    await page.goto("/admin/accounts");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Faccounts/);
  });

  test("pages send basic security headers", async ({ request }) => {
    const response = await request.get("/login");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  });
});
