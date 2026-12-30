import { describe, expect, it } from "vitest";
import { renderHtmlReport, renderMarkdownReport } from "../../src/report/report.js";
import { renderBugMarkdown } from "../../src/agent/bug-report.js";
import { cleanCode } from "../../src/agent/generator.js";
import type { BugReport, RunReport } from "../../src/types.js";

const bug: BugReport = {
  testTitle: "title in Spanish",
  title: "Catalog title is shown in English",
  severity: "low",
  stepsToReproduce: ["Log in as standard_user"],
  expected: "Productos",
  actual: "Products",
  screenshotPath: "/runs/r1/attempt-2/artifacts/shot.png",
};

const report: RunReport = {
  runId: "r1",
  startedAt: "2026-12-30T10:00:00Z",
  input: { url: "https://www.saucedemo.com", story: "As a user <script>alert(1)</script>" },
  results: [
    { title: "login ok", status: "passed", durationMs: 100 },
    {
      title: "title in Spanish",
      status: "failed",
      durationMs: 900,
      error: "Expected: Productos",
      failureKind: "app-bug",
      screenshotPath: "/runs/r1/attempt-2/artifacts/shot.png",
    },
  ],
  attempts: [
    { number: 1, kind: "generate", results: [] },
    { number: 2, kind: "fix", results: [] },
  ],
  coverage: [{ criterion: "Successful login", testTitle: "login ok" }],
  bugs: [bug],
  model: "claude-sonnet-5-5",
  usage: { inputTokens: 3000, outputTokens: 1500 },
};

describe("renderMarkdownReport (full)", () => {
  const md = renderMarkdownReport(report, "/runs/r1");

  it("includes attempts, coverage, cost and bugs", () => {
    expect(md).toContain("2 (1 self-correction)");
    expect(md).toContain("| Successful login | login ok |");
    expect(md).toContain("~$0.0210");
    expect(md).toContain("## Bugs found");
    expect(md).toContain("Catalog title is shown in English");
  });

  it("uses relative paths for screenshots", () => {
    expect(md).toContain("](attempt-2/artifacts/shot.png)");
  });

  it("does not repeat as a 'Failure' what already has a bug report", () => {
    expect(md).not.toContain("## Failures");
  });
});

describe("renderHtmlReport", () => {
  const html = renderHtmlReport(report, "/runs/r1");

  it("escapes HTML in the story", () => {
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("shows the summary and the bug screenshot", () => {
    expect(html).toContain("1/2 passed");
    expect(html).toContain('src="attempt-2/artifacts/shot.png"');
    expect(html).toContain('lang="en"');
  });
});

describe("renderBugMarkdown", () => {
  it("translates labels and severity", () => {
    expect(renderBugMarkdown(bug, "en")).toContain("**Severity:** low");
    const es = renderBugMarkdown(bug, "es");
    expect(es).toContain("**Severidad:** baja");
    expect(es).toContain("**Pasos para reproducir**");
  });
});

describe("cleanCode", () => {
  it("removes the markdown fence if the model adds one", () => {
    expect(cleanCode("```ts\ntest();\n```")).toBe("test();");
  });
  it("keeps the code as is when there is no fence", () => {
    expect(cleanCode("  test();  ")).toBe("test();");
  });
});
