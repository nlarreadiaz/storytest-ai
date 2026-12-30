import { test, expect } from "@playwright/test";

// Hand-written test to try the runner without spending API credits:
//   npm run storytest -- exec -f examples/specs/saucedemo-login.spec.ts -u https://www.saucedemo.com
// The last test fails ON PURPOSE to show screenshots and errors in the report.

test.beforeEach(async ({ page }) => {
  await page.goto("https://www.saucedemo.com/");
});

test("valid login shows the catalog", async ({ page }) => {
  await page.locator('[data-test="username"]').fill("standard_user");
  await page.locator('[data-test="password"]').fill("secret_sauce");
  await page.locator('[data-test="login-button"]').click();
  await expect(page.locator('[data-test="title"]')).toHaveText("Products");
});

test("wrong password shows an error", async ({ page }) => {
  await page.locator('[data-test="username"]').fill("standard_user");
  await page.locator('[data-test="password"]').fill("wrong");
  await page.locator('[data-test="login-button"]').click();
  await expect(page.locator('[data-test="error"]')).toBeVisible();
});

test("intentional failure: expects a title that does not exist", async ({ page }) => {
  await page.locator('[data-test="username"]').fill("standard_user");
  await page.locator('[data-test="password"]').fill("secret_sauce");
  await page.locator('[data-test="login-button"]').click();
  await expect(page.locator('[data-test="title"]')).toHaveText("Productos", { timeout: 3000 });
});
