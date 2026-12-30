# StoryTest AI architecture

## Flow

```mermaid
flowchart LR
    A[URL + user story] --> B[1. Explore<br/>Playwright]
    B -->|element snapshot| C[2. Generate test<br/>Claude · JSON write_test]
    C --> D[3. Run<br/>Playwright + JSON reporter]
    D --> E{Failures?}
    E -->|test error| F[Fix<br/>Claude · JSON write_test]
    F -->|max N rounds| D
    E -->|app bug| G[Bug report<br/>Claude + screenshot]
    G -.->|--create-issue| H[GitHub issue]
    E -->|all pass| I[Report]
    G --> I
    I --> J[report.md · report.html · report.json]
```

## Modules

| Module | File | Responsibility |
|---|---|---|
| CLI | `src/cli.ts` | `run`, `explore`, `generate`, `exec` commands |
| Configuration | `src/config.ts` | Reads `.env` and validates it with zod |
| i18n | `src/i18n.ts` | English and Spanish texts for the CLI and reports |
| Explorer | `src/agent/explorer.ts` | Opens the page and summarizes its interactive elements with the best locator |
| LLM layer | `src/agent/llm.ts` | `LlmClient` interface: real implementation (Anthropic) and fake one (tests) |
| Prompts | `src/agent/prompts.ts` | All the agent's prompts, versioned |
| Generator | `src/agent/generator.ts` | Generates and fixes the test |
| Classifier | `src/agent/classify.ts` | Decides whether a failure comes from the test or from the app |
| Bug reports | `src/agent/bug-report.ts` | Writes the bug report from the error and the screenshot |
| Pipeline | `src/agent/pipeline.ts` | Orchestrates everything; receives its dependencies injected |
| Runner | `src/runner/runner.ts` | Runs Playwright and turns its JSON into `TestResult[]` |
| Reports | `src/report/report.ts` | Markdown, HTML and JSON; estimated cost |
| GitHub | `src/report/github.ts` | Creates issues with `gh` |

## Decisions

**Element snapshot instead of full HTML.** A real page has thousands of lines of HTML. Sending only the interactive elements (role, name and locator, at most 80) cuts tokens a lot and, above all, gives Claude a closed list of valid locators, so it invents fewer selectors.

**Locator priority: `data-test` > `id` > role + name > placeholder.** The usual stability order in QA: test attributes do not change with the design, texts do.

**Structured outputs + zod.** Instead of asking "return the code in a \`\`\`ts block", each call passes a JSON Schema in `output_config.format` (`write_test`, `write_bug_report`) and the API returns JSON with that shape. The same zod schema generates the JSON Schema (without the constraints the API does not support) and validates the response. The first version used tool use with a forced `tool_choice`, but current models do not support it; thanks to the `LlmClient` interface the change only touched `src/agent/llm.ts`.

**Self-correction only for test errors.** If a test fails because the locator does not exist or the code does not compile, the error goes back to Claude (at most `STORYTEST_MAX_FIXES` rounds). If an assertion (`expect`) fails, it is not "fixed": it is a possible bug and a bug report is written. The fix prompt forbids changing what is checked just to make the test pass.

**Dependency injection in the pipeline.** `runPipeline` receives the LLM, the explorer and the runner as parameters. Unit tests use a `FakeLlm` and a fake runner, so the whole flow (generate → fail → fix → bug report) is tested in milliseconds without spending API credits.

**One folder per attempt.** `runs/<id>/attempt-<n>/` keeps the code, the Playwright config, the JSON results and the screenshots of each attempt, so you can see what changed between the generated and the fixed version.

**Playwright's exit code 1 is not an error.** Playwright exits with 1 when tests fail, which is exactly what we want to detect. The runner only fails if the JSON results are not produced.

**Quiet by default.** Playwright's output is captured and hidden; errors already go to the report. `STORYTEST_VERBOSE=1` shows it.

**Language as configuration.** Prompt instructions are always in English; `STORYTEST_LANG` only sets the language of what Claude writes for the user (test titles, bug reports) and of the CLI and report labels. Bug severity is stored in English (`critical`, `high`...) and translated when rendering.

**Docker for generated code.** The test is written by an AI; running it inside the official Playwright image isolates it from the machine.

## Known limitations

See the [Limitations](../README.md#limitations) section of the README.
