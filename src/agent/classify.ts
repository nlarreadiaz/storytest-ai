import type { FailureKind, TestResult } from "../types.js";

/**
 * Is the failure caused by the test or by the application?
 *
 * A heuristic on Playwright's error message:
 *  - test-error: the code cannot be loaded, a selector is invalid or ambiguous,
 *    or an ACTION (click, fill...) cannot find its element. That usually means
 *    Claude picked a wrong locator, so it is worth asking it to fix the test.
 *  - app-bug: the test ran and an ASSERTION (expect) did not hold.
 *    The test is valid and the app does not do what the story says.
 *
 * Known limitation: if a button required by the story does not exist in the app,
 * the action fails and is classified as test-error. After the retries run out it
 * stays marked as "unresolved test error" in the report, to be reviewed by hand.
 */
const TEST_ERROR_PATTERNS: RegExp[] = [
  /could not be loaded/i,
  /SyntaxError|TransformError|Unexpected token/i,
  /ReferenceError|is not defined/i,
  /TypeError|is not a function/i,
  /Cannot find module/i,
  /strict mode violation/i,
  /Unknown engine|Unexpected token .* while parsing selector|is not a valid selector/i,
  // Actions that cannot find their element: locator.click: Timeout 30000ms exceeded
  /locator\.(click|fill|check|uncheck|selectOption|press|type|hover|dblclick|setInputFiles)\b[^\n]*Timeout/i,
  /page\.(click|fill|check|selectOption|press|type|hover)\b[^\n]*Timeout/i,
];

export function classifyFailure(error: string | undefined): FailureKind {
  if (!error) return "test-error";
  return TEST_ERROR_PATTERNS.some((re) => re.test(error)) ? "test-error" : "app-bug";
}

/** Returns the results with `failureKind` set on those that did not pass. */
export function classifyResults(results: TestResult[]): TestResult[] {
  return results.map((r) =>
    r.status === "passed" || r.status === "skipped"
      ? r
      : { ...r, failureKind: classifyFailure(r.error) },
  );
}
