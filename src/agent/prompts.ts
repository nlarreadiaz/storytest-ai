/**
 * All the agent's prompts. Keeping them together and versioned in git makes it
 * easy to compare results when you change them.
 *
 * The instructions are in English; `lang` only sets the language of what
 * Claude writes for the user (test titles, coverage, bug reports).
 */
import { type Lang, LANGUAGE_NAME } from "../i18n.js";

const PLAYWRIGHT_RULES = `Code rules:
- Start with \`import { test, expect } from "@playwright/test";\`
- One \`test()\` per acceptance criterion, with descriptive, unique titles.
- Each test navigates to the URL with \`page.goto(...)\` (you may use \`test.beforeEach\`).
- Use ONLY the locators from the page summary. If an element appears after navigating
  (another screen), use getByRole/getByText with the text given in the story.
- Valid forms of the summary locators:
  [data-test="x"] -> page.locator('[data-test="x"]')
  #id             -> page.locator('#id')
  getByRole(...)  -> page.getByRole(...)
  getByPlaceholder(...) -> page.getByPlaceholder(...)
- No \`waitForTimeout\`; rely on expect()'s auto-waiting.
- Include at least one negative case if the story allows it.
- Do not invent data: use the values given in the story.`;

const languageRule = (lang: Lang) =>
  `Write test titles and coverage criteria in ${LANGUAGE_NAME[lang]}.`;

export function generatorSystemPrompt(lang: Lang = "en"): string {
  return `You are a senior QA engineer, expert in Playwright and TypeScript.
You will receive a user story and a summary of the interactive elements of a page.
Write ONE Playwright test file that verifies the acceptance criteria.
Reply only with the requested JSON ("coverage" and "code" fields).

${PLAYWRIGHT_RULES}
- ${languageRule(lang)}

In "coverage", give for each acceptance criterion the exact title of the test that covers it.`;
}

export function buildGeneratorUserPrompt(story: string, pageContext: string): string {
  return `## User story\n${story.trim()}\n\n## Page\n${pageContext}`;
}

export function fixerSystemPrompt(lang: Lang = "en"): string {
  return `You are a senior QA engineer, expert in Playwright and TypeScript.
An automatically generated test failed because of a problem IN THE TEST (it does not
compile, a locator does not exist, an ambiguous selector...), not because of an
application bug. Fix the code and reply only with the requested JSON ("coverage" and "code" fields).

${PLAYWRIGHT_RULES}
- ${languageRule(lang)}

Important:
- Keep the same test titles if they are still valid.
- Do not change what is being checked just to make it "pass": if a criterion does not
  hold in the app, that is a bug and the test must keep failing.`;
}

export function buildFixerUserPrompt(args: {
  story: string;
  pageContext: string;
  code: string;
  failures: { title: string; error: string }[];
}): string {
  const failures = args.failures
    .map((f) => `### ${f.title}\n\`\`\`\n${truncate(f.error, 2000)}\n\`\`\``)
    .join("\n\n");
  return [
    `## User story\n${args.story.trim()}`,
    `## Page\n${args.pageContext}`,
    `## Current code\n\`\`\`ts\n${args.code}\n\`\`\``,
    `## Test errors\n${failures}`,
  ].join("\n\n");
}

export function bugReportSystemPrompt(lang: Lang = "en"): string {
  return `You are a senior QA engineer who writes clear, actionable bug reports.
A valid automated test failed: the application does not do what is expected.
Using the user story, the test code, the error and the screenshot taken at the
moment of the failure, write a bug report in ${LANGUAGE_NAME[lang]} and reply only
with the requested JSON.

- Title: short and specific (what fails and where), no "Bug:" prefix.
- Steps: user actions, not code. Include the data used.
- Expected vs. actual: describe what can be seen in the screenshot.
- Severity: critical (blocks a main flow), high, medium or low.
- Do not invent anything that is not visible in the screenshot, the error or the story.`;
}

export function buildBugReportUserPrompt(args: {
  story: string;
  url: string;
  testTitle: string;
  code: string;
  error: string;
}): string {
  return [
    `## URL\n${args.url}`,
    `## User story\n${args.story.trim()}`,
    `## Failing test\n${args.testTitle}`,
    `## Test code\n\`\`\`ts\n${args.code}\n\`\`\``,
    `## Error\n\`\`\`\n${truncate(args.error, 2000)}\n\`\`\``,
    "The attached screenshot shows the screen at the moment of the failure.",
  ].join("\n\n");
}

/** Shortens long texts to avoid spending tokens. */
export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n… (truncated)`;
}
