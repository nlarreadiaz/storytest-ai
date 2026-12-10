import type { PageSnapshot } from "../types.js";
import { chromium } from "@playwright/test";
/**
 * Paso 1 del pipeline: abrir la URL con Playwright y resumir la página.
 *
 * Objetivo (Día 1-2 del ROADMAP):
 *  - Lanzar Chromium en headless con `chromium.launch()` de @playwright/test.
 *  - Navegar a la URL y esperar a `networkidle`.
 *  - Recoger los elementos interactivos (botones, inputs, enlaces, selects)
 *    con su rol y nombre accesible. Pista: `page.locator('button, a, input, select, textarea, [role]')`
 *    y para cada uno `getAttribute('aria-label')`, `innerText`, `placeholder`, `data-test`...
 *  - Construir un `locator` recomendado priorizando: data-test(id) > rol+nombre > label > texto.
 *  - Limitar a ~80 elementos para no gastar tokens de más.
 */
export async function explorePage(url: string): Promise<PageSnapshot> {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "load" });

    const title = await page.title();

    const elements: PageSnapshot["elements"] = [];

    // Todos los elementos con los que un usuario puede interactuar
    const found = await page
      .locator(
        "button, a, input, select, textarea, [role=button], [role=link], [role=checkbox], [role=tab], [role=menuitem]",)      
      .all();

    for (const el of found.slice(0, 80)) {
      if (!(await el.isVisible())) continue; // ignorar los ocultos

      const tag = await el.evaluate((node) => node.tagName.toLowerCase());
      const dataTest = await el.getAttribute("data-test");
      const placeholder = await el.getAttribute("placeholder");
      const ariaLabel = await el.getAttribute("aria-label");
      const text = (await el.innerText()).trim();

      const type = await el.getAttribute("type");
      const value = await el.getAttribute("value");
      const isButton = tag === "button" || type === "submit" || type === "button";

      const name =
        ariaLabel || placeholder || text || (isButton ? value : null) || dataTest || "";

      elements.push({
        role: isButton ? "button" : tag === "input" ? `input:${type ?? "text"}` : tag,
        name,
        locator: dataTest ? `[data-test="${dataTest}"]` : tag,
      });
    }
    return { url: page.url(), title, elements };
  } finally {
    await browser.close();
  }
}

/** Convierte el snapshot en texto compacto para el prompt. Ya funciona y tiene tests. */
export function snapshotToPrompt(snapshot: PageSnapshot): string {
  const lines = snapshot.elements.map(
    (e, i) => `${i + 1}. [${e.role}] "${e.name}" -> ${e.locator}`,
  );
  return [
    `URL: ${snapshot.url}`,
    `Título: ${snapshot.title}`,
    `Elementos interactivos (${snapshot.elements.length}):`,
    ...lines,
  ].join("\n");
}
