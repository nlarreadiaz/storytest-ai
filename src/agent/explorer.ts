import { chromium } from "@playwright/test";
import type { PageSnapshot } from "../types.js";

/**
 * Pipeline step 1: open the URL with Playwright and summarize the page
 * as a compact list of interactive elements for the prompt.
 */

/** Maps our internal roles to Playwright ARIA roles. */
const ARIA_ROLES: Record<string, string> = {
  button: "button",
  a: "link",
  "input:text": "textbox",
  "input:email": "textbox",
  "input:search": "textbox",
  textarea: "textbox",
  "input:checkbox": "checkbox",
  "input:radio": "radio",
  select: "combobox",
};

const INTERACTIVE_SELECTOR =
  "button, a, input, select, textarea, [role=button], [role=link], [role=checkbox], [role=tab], [role=menuitem]";

const MAX_ELEMENTS = 80;

const escape = (s: string) => s.replace(/'/g, "\\'");

export async function explorePage(url: string): Promise<PageSnapshot> {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "load" });

    const title = await page.title();
    const elements: PageSnapshot["elements"] = [];

    const found = await page.locator(INTERACTIVE_SELECTOR).all();

    for (const el of found.slice(0, MAX_ELEMENTS)) {
      if (!(await el.isVisible())) continue; // skip hidden elements

      const tag = await el.evaluate((node) => node.tagName.toLowerCase());
      const dataTest = await el.getAttribute("data-test");
      const id = await el.getAttribute("id");
      const placeholder = await el.getAttribute("placeholder");
      const ariaLabel = await el.getAttribute("aria-label");
      const type = await el.getAttribute("type");
      const value = await el.getAttribute("value");
      const text = (await el.innerText()).trim();
      const label = await el.evaluate(
        (n) => (n as HTMLInputElement).labels?.[0]?.innerText.trim() ?? "",
      );

      const isButton = tag === "button" || type === "submit" || type === "button";
      const role = isButton ? "button" : tag === "input" ? `input:${type ?? "text"}` : tag;
      const name =
        ariaLabel || label || placeholder || text || (isButton ? value : null) || dataTest || "";

      elements.push({
        role,
        name,
        locator: chooseLocator({ dataTest, id, role, name }),
      });
    }

    return { url: page.url(), title, elements };
  } finally {
    await browser.close();
  }
}

/**
 * Picks the most robust locator for an element. Priority:
 *  1. data-test    -> [data-test="..."]
 *  2. id           -> #id
 *  3. role + name  -> getByRole('button', { name: 'Login' })
 *  4. name only    -> getByPlaceholder('...')  (e.g. password fields have no ARIA role)
 *  5. nothing      -> the tag
 */
export function chooseLocator(info: {
  dataTest: string | null;
  id: string | null;
  role: string;
  name: string;
}): string {
  if (info.dataTest) return `[data-test="${info.dataTest}"]`;
  if (info.id) return `#${info.id}`;

  const ariaRole = ARIA_ROLES[info.role];
  if (ariaRole && info.name) {
    return `getByRole('${ariaRole}', { name: '${escape(info.name)}' })`;
  }
  if (info.name) return `getByPlaceholder('${escape(info.name)}')`;
  return info.role;
}

/** Turns the snapshot into compact text for the prompt. */
export function snapshotToPrompt(snapshot: PageSnapshot): string {
  const lines = snapshot.elements.map(
    (e, i) => `${i + 1}. [${e.role}] "${e.name}" -> ${e.locator}`,
  );
  return [
    `URL: ${snapshot.url}`,
    `Title: ${snapshot.title}`,
    `Interactive elements (${snapshot.elements.length}):`,
    ...lines,
  ].join("\n");
}

