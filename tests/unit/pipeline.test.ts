import { describe, expect, it } from "vitest";
import { FakeLlm, parseJsonText, parseStructured, toApiSchema } from "../../src/agent/llm.js";
import { runPipeline } from "../../src/agent/pipeline.js";
import { WriteTestSchema } from "../../src/agent/generator.js";
import { BugReportSchema } from "../../src/agent/bug-report.js";
import type { TestRunner } from "../../src/runner/runner.js";
import type { BugReport, PageSnapshot, TestResult } from "../../src/types.js";

const snapshot: PageSnapshot = {
  url: "https://www.saucedemo.com/",
  title: "Swag Labs",
  elements: [{ role: "button", name: "Login", locator: '[data-test="login-button"]' }],
};
const explore = async () => snapshot;
const config = { runsDir: "runs", timeoutMs: 1000, maxFixes: 2 };
const input = { url: "https://www.saucedemo.com", story: "As a user I want to log in..." };

const writeTest = (code: string) => ({
  coverage: [{ criterion: "Successful login", testTitle: "login ok" }],
  code,
});
const bugReport = {
  title: "Catalog title is not translated",
  severity: "low",
  stepsToReproduce: ["Log in as standard_user"],
  expected: "Productos",
  actual: "Products",
};

/** Fake runner: returns prepared results per attempt and records the code it got. */
function fakeRunner(perAttempt: TestResult[][]) {
  const codes: string[] = [];
  const run: TestRunner = async (_c, _id, test, attempt = 1) => {
    codes.push(test.code);
    return perAttempt[attempt - 1];
  };
  return { run, codes };
}

const actionTimeout: TestResult = {
  title: "login ok",
  status: "failed",
  durationMs: 30000,
  error: "locator.click: Timeout 30000ms exceeded.",
};
const assertionFail: TestResult = {
  title: "login ok",
  status: "failed",
  durationMs: 800,
  error: 'expect(locator).toHaveText(expected) failed\nExpected: "Productos"\nReceived: "Products"',
  screenshotPath: "/does/not/exist.png",
};

describe("runPipeline", () => {
  it("everything passes first time: one attempt, no fixes, no bug reports", async () => {
    const llm = new FakeLlm([writeTest("// v1")]);
    const runner = fakeRunner([[{ title: "login ok", status: "passed", durationMs: 100 }]]);

    const report = await runPipeline(input, config, "r1", { llm, explore, runTests: runner.run });

    expect(report.attempts).toHaveLength(1);
    expect(report.bugs).toEqual([]);
    expect(llm.requests).toHaveLength(1);
    expect(report.coverage?.[0].testTitle).toBe("login ok");
    expect(report.lang).toBe("en");
  });

  it("fixes a test error and then reports the app bug", async () => {
    const llm = new FakeLlm([writeTest("// v1"), writeTest("// v2 fixed"), bugReport]);
    const runner = fakeRunner([[actionTimeout], [assertionFail]]);
    const issues: BugReport[] = [];

    const report = await runPipeline(input, config, "r2", {
      llm,
      explore,
      runTests: runner.run,
      createIssue: async (bug) => {
        issues.push(bug);
        return "https://github.com/x/y/issues/1";
      },
    });

    // Attempt 1 with v1, attempt 2 with the fixed code
    expect(runner.codes).toEqual(["// v1", "// v2 fixed"]);
    expect(report.attempts?.map((a) => a.kind)).toEqual(["generate", "fix"]);

    // When fixing, Claude receives the test error
    const fixPrompt = llm.requests[1].content[0];
    expect(fixPrompt.type === "text" && fixPrompt.text).toContain("locator.click: Timeout");

    // The final failure is an app bug -> bug report + issue
    expect(report.results[0].failureKind).toBe("app-bug");
    expect(report.bugs).toHaveLength(1);
    expect(report.bugs?.[0].title).toBe(bugReport.title);
    expect(report.bugs?.[0].issueUrl).toBe("https://github.com/x/y/issues/1");
    expect(issues).toHaveLength(1);

    // 3 AI calls, tokens added up
    expect(llm.requests.map((r) => r.toolName)).toEqual(["write_test", "write_test", "write_bug_report"]);
    expect(report.usage).toEqual({ inputTokens: 3000, outputTokens: 1500 });
  });

  it("never retries more than maxFixes times", async () => {
    const llm = new FakeLlm([writeTest("v1"), writeTest("v2"), writeTest("v3")]);
    const runner = fakeRunner([[actionTimeout], [actionTimeout], [actionTimeout]]);

    const report = await runPipeline(input, config, "r3", { llm, explore, runTests: runner.run });

    expect(report.attempts).toHaveLength(3); // 1 + 2 fixes
    expect(report.results[0].failureKind).toBe("test-error");
    expect(report.bugs).toEqual([]); // test errors do not produce bug reports
  });

  it("with maxFixes = 0 nothing is fixed", async () => {
    const llm = new FakeLlm([writeTest("v1")]);
    const runner = fakeRunner([[actionTimeout]]);

    const report = await runPipeline(input, { ...config, maxFixes: 0 }, "r4", {
      llm,
      explore,
      runTests: runner.run,
    });

    expect(report.attempts).toHaveLength(1);
    expect(llm.requests).toHaveLength(1);
  });

  it("asks Claude to write in Spanish when lang = es", async () => {
    const llm = new FakeLlm([writeTest("v1")]);
    const runner = fakeRunner([[{ title: "ok", status: "passed", durationMs: 1 }]]);

    const report = await runPipeline(input, { ...config, lang: "es" }, "r5", {
      llm,
      explore,
      runTests: runner.run,
    });

    expect(llm.requests[0].system).toContain("in Spanish");
    expect(report.lang).toBe("es");
  });
});

describe("structured output", () => {
  it("rejects responses that do not match the schema", () => {
    expect(() => parseStructured(WriteTestSchema, { code: "" }, "write_test")).toThrow(
      /Invalid write_test response/,
    );
  });

  it("accepts valid responses", () => {
    expect(parseStructured(WriteTestSchema, writeTest("test()"), "write_test").code).toBe("test()");
  });
});

describe("toApiSchema", () => {
  it("removes constraints structured outputs does not support", () => {
    const schema = JSON.stringify(toApiSchema(WriteTestSchema));
    expect(schema).not.toContain("minLength");
    expect(schema).not.toContain("$schema");
    expect(schema).toContain('"additionalProperties":false');
  });

  it("keeps enums (bug report severity)", () => {
    expect(JSON.stringify(toApiSchema(BugReportSchema))).toContain(
      '"enum":["critical","high","medium","low"]',
    );
  });
});

describe("parseJsonText", () => {
  it("parses plain JSON", () => {
    expect(parseJsonText('{"a":1}', "t")).toEqual({ a: 1 });
  });
  it("tolerates a ```json block", () => {
    expect(parseJsonText('```json\n{"a":1}\n```', "t")).toEqual({ a: 1 });
  });
  it("gives a clear error when it is not JSON", () => {
    expect(() => parseJsonText("hello", "write_test")).toThrow(/write_test response is not valid JSON/);
  });
});
