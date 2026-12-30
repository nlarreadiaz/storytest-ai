# Roadmap — StoryTest AI

## ✅ v0.1 — End-to-end MVP

- ✅ Repo, structure, CI and unit tests
- ✅ `explorePage()`: interactive elements with the best locator (`data-test` > `id` > role > placeholder, associated `<label>`)
- ✅ `generateTest()`: Claude call
- ✅ `runGeneratedTest()`: Playwright with JSON reporter, screenshots and traces of failures
- ✅ Markdown report and `exec` command to try it for free

## ✅ v0.2 — Reliability, bug reports and Docker

- ✅ **Structured output:** structured outputs + zod schemas (`write_test`, `write_bug_report`)
- ✅ **Self-correction loop:** sends the test's own errors back to Claude (max `STORYTEST_MAX_FIXES`)
- ✅ **Failure classification:** test error vs. app bug (`src/agent/classify.ts`)
- ✅ **Full pipeline tests** with `FakeLlm` and a fake runner, no API needed
- ✅ **Metrics:** attempts, coverage per criterion, tokens and cost in the report
- ✅ Bug reports with vision from the failure screenshot
- ✅ `--create-issue owner/repo`: one GitHub issue per bug (with `gh`)
- ✅ HTML report with screenshots + `report.json`
- ✅ Dockerfile on the official Playwright image

## ✅ v1.0 — Ready to show

- ✅ Tested with the real API: 4 stories, including one with real bugs (`problem_user`)
- ✅ Benchmark in `docs/BENCHMARK.md`
- ✅ `StoryTest` GitHub Actions workflow (manual, with URL and story)
- ✅ `docs/ARCHITECTURE.md` with diagram, decisions and limitations
- ✅ English by default, Spanish optional (`STORYTEST_LANG`), English README + `README.es.md`
- ✅ Quiet Playwright output by default (`STORYTEST_VERBOSE=1` to see it)
- ✅ Final GIF in English
- ✅ `v1.0.0` release

## Ideas for later

- Explore the screens reached after the first actions (multi-page snapshot).
- Cheaper model for the fix rounds; measure the quality difference.
- Run the benchmark several times per story and report averages.

## Interview questions this project prepares you for

- How do you stop the AI from inventing selectors? → page snapshot + locator priority + closed list in the prompt
- How do you know if a failure comes from the test or the app? → `classify.ts` and its limits
- Why structured outputs instead of asking for code as text? → zod validation, no markdown parsing; and what happened when `tool_choice` did not work with the real API
- How do you test code that calls an AI? → dependency injection + `FakeLlm`
- Is it safe to run AI-generated code? → Docker, test sites
- How much does each run cost and how would you reduce it? → tokens per call, trim the snapshot and errors, cheaper model for fixes
