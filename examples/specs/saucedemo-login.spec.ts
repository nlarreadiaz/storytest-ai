import { test, expect } from "@playwright/test";

// Test escrito a mano para probar el runner sin gastar API:
//   npm run dev -- exec -f examples/specs/saucedemo-login.spec.ts -u https://www.saucedemo.com
// El último test falla A PROPÓSITO para ver capturas y errores en el informe.

test.beforeEach(async ({ page }) => {
  await page.goto("https://www.saucedemo.com/");
});

test("login correcto muestra el catálogo", async ({ page }) => {
  await page.locator('[data-test="username"]').fill("standard_user");
  await page.locator('[data-test="password"]').fill("secret_sauce");
  await page.locator('[data-test="login-button"]').click();
  await expect(page.locator('[data-test="title"]')).toHaveText("Products");
});

test("contraseña incorrecta muestra error", async ({ page }) => {
  await page.locator('[data-test="username"]').fill("standard_user");
  await page.locator('[data-test="password"]').fill("mal");
  await page.locator('[data-test="login-button"]').click();
  await expect(page.locator('[data-test="error"]')).toBeVisible();
});

test("fallo intencionado: espera un título que no existe", async ({ page }) => {
  await page.locator('[data-test="username"]').fill("standard_user");
  await page.locator('[data-test="password"]').fill("secret_sauce");
  await page.locator('[data-test="login-button"]').click();
  await expect(page.locator('[data-test="title"]')).toHaveText("Productos", { timeout: 3000 });
});
