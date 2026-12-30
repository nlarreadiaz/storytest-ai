# StoryTest AI 🧪🤖

🇬🇧 English · 🇪🇸 [Español](README.es.md)

> An AI QA agent: give it a **URL** and a **user story**, and it writes **Playwright** tests with **Claude**, runs them, **fixes its own mistakes** and, when it finds a bug in the app, **writes the bug report from the screenshot**.

![CI](https://github.com/nlarreadiaz/storytest-ai/actions/workflows/ci.yml/badge.svg)

![StoryTest AI demo](docs/demo.gif)

## What it does

```
URL + story ─▶ Explore ─▶ Generate test ─▶ Run ─┬─▶ test error? ─▶ Fix ─┐
             (Playwright)   (Claude)   (Playwright)│                      │
                                                   │◀────── max N ────────┘
                                                   ├─▶ app bug? ─▶ Bug report from the screenshot (Claude)
                                                   └─▶ Report .md / .html / .json
```

- **Reliable locators:** the explorer finds the interactive elements and picks the most stable locator (`data-test` > `id` > role + name > placeholder). Claude may only use those.
- **Structured output:** Claude answers with JSON that follows a schema (structured outputs), validated with zod. No hunting for code in free text.
- **Self-correction:** if a test fails because of the test itself (missing locator, ambiguous selector, does not compile), the error goes back to Claude, up to 2 times.
- **Bug reports with vision:** if the test is valid and the app does not do what the story says, Claude writes a bug report (steps, expected vs. actual, severity) by looking at the screenshot. Optionally it opens it as a GitHub issue.
- **Measured cost:** every report shows the tokens used and the estimated cost: ~1.5 ¢ when everything passes, ~8 ¢ with self-correction and bug reports.
- **English or Spanish:** the CLI, the reports and what Claude writes follow `STORYTEST_LANG` (`en` by default).

More detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and real results in [docs/BENCHMARK.md](docs/BENCHMARK.md).

## Installation

Requires Node 20+.

```bash
git clone https://github.com/nlarreadiaz/storytest-ai
cd storytest-ai
npm install
npm run browsers              # installs Chromium for Playwright
cp .env.example .env          # then add your ANTHROPIC_API_KEY
```

Get an API key in the [Claude Console](https://platform.claude.com/settings/keys). The key only lives in `.env`, which is git-ignored.

## Usage

```bash
npm run storytest -- run \
  --url https://www.saucedemo.com \
  --story examples/stories/saucedemo-login.md
```

A user story is a plain Markdown file with acceptance criteria. See [`examples/stories/`](examples/stories/).

Each run is saved in `runs/<date>/`:

```
runs/2026-12-30T12-00-00-000Z/
  attempt-1/          generated test, results and screenshots of the first attempt
  attempt-2/          ...if there was a self-correction
  report.md           readable report
  report.html         the same report with screenshots, to open in a browser
  report.json         raw data
```

## Example: finding real bugs

Swag Labs has a test user, `problem_user`, with intentional bugs. Running
[`saucedemo-problem-user.md`](examples/stories/saucedemo-problem-user.md) against it:

```bash
npm run storytest -- run -u https://www.saucedemo.com -s examples/stories/saucedemo-problem-user.md
```

Real output (run of 2026-12-30):

```
▶ Exploring https://www.saucedemo.com...
  3 elements found
▶ Generating test with claude-sonnet-5-5...
▶ Running tests (attempt 1/3)...
▶ Writing 3 bug report(s) from the screenshot...

  ✖ adding Sauce Labs Bolt T-Shirt to the cart shows 1 on the cart icon [app bug] (5822 ms)
  ✖ sorting by Price (low to high) shows Sauce Labs Onesie at $7.99 first [app bug] (5547 ms)
  ✖ Sauce Labs Backpack and Sauce Labs Bike Light display different images [app bug] (610 ms)

0/3 tests passed
3 bug report(s) generated
Tokens: 10619 input / 3123 output (~$0.0525)
Report: runs/2026-12-30T14-16-25-784Z/report.md
        runs/2026-12-30T14-16-25-784Z/report.html
```

It found the **3 real bugs**, with one bug report each and no false positives:

1. "Add to cart" on the Bolt T-Shirt does not add it (the cart badge never appears).
2. Sorting by "Price (low to high)" does not reorder the catalog.
3. Every product shows the same placeholder image (`sl-404`).

Self-correction in action: in an earlier run ([benchmark](docs/BENCHMARK.md)) the first attempt failed because of the test itself: `getByText("Sauce Labs Bolt T-Shirt")` matched two elements (*strict mode violation*). StoryTest classified it as a test error, Claude fixed it with `locator('[data-test="inventory-item"]').filter({ hasText })`, and the second attempt found the same 3 bugs.

### Commands

| Command | What it does | Uses the API? |
|---|---|---|
| `run -u <url> -s <story.md>` | Full pipeline | Yes |
| `run ... --create-issue owner/repo` | Also opens a GitHub issue per bug (requires `gh auth login`) | Yes |
| `run ... --max-fixes 0` | No self-correction | Yes |
| `run ... --lang es` | Output in Spanish | Yes |
| `generate -u <url> -s <story.md>` | Explores and generates the test without running it | Yes |
| `explore -u <url>` | Lists the interactive elements and their locators | No |
| `exec -f <file.spec.ts>` | Runs an existing test and creates the report | No |

The command exits with code 1 if any test fails, so it can be used in CI.

```bash
# Try the runner for free (the third test fails on purpose)
npm run storytest -- exec -f examples/specs/saucedemo-login.spec.ts -u https://www.saucedemo.com
```

### With Docker

The AI-generated code runs isolated inside the official Playwright image:

```bash
npm run docker:build
docker run --rm --env-file .env -v "$(pwd)/runs:/app/runs" storytest-ai \
  run -u https://www.saucedemo.com -s examples/stories/saucedemo-login.md
```

### From GitHub Actions

The **StoryTest** workflow (`.github/workflows/storytest.yml`) is started by hand from the *Actions* tab with a URL and a story. It uploads the report as an artifact and shows it in the run summary. It needs the `ANTHROPIC_API_KEY` repository secret.

## Configuration (`.env`)

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Claude API key |
| `STORYTEST_MODEL` | `claude-sonnet-5-5` | Model |
| `STORYTEST_LANG` | `en` | Language of the CLI, reports and generated content: `en` or `es` |
| `STORYTEST_RUNS_DIR` | `runs` | Where runs are saved |
| `STORYTEST_TIMEOUT_MS` | `30000` | Timeout per test |
| `STORYTEST_MAX_FIXES` | `2` | Maximum self-correction rounds |
| `STORYTEST_VERBOSE` | `0` | `1` to see Playwright's full output |

## Limitations

- **The explorer only sees the first screen.** If the story continues on other pages (e.g. the cart after logging in), Claude has to infer those locators from the story text. Self-correction helps, but not always.
- **Claude can use what it already knows about well-known demo sites.** On `saucedemo.com` it may assert an exact error message that is not in the story. On an unknown app, put the exact texts you expect in the acceptance criteria.
- **Failure classification is a heuristic.** If the app is missing a button the story requires, the click times out and it is classified as a test error. After the retries it stays marked as "unresolved test error" for manual review.
- **AI-generated code is executed.** Run it only against test environments, or inside Docker.
- **The cost is an estimate** based on Sonnet 5.5 prices; if you change the model, update `PRICE_PER_MTOK` in `src/report/report.ts`.
- **Issues do not include the screenshot,** because `gh` cannot upload images; the local path is mentioned instead.

## Development

```bash
npm test          # unit tests (Vitest), no browser or API needed
npm run typecheck # type checking
npm run build     # compiles to dist/
```

The whole pipeline is tested with a fake LLM (`FakeLlm`) and a fake runner: see `tests/unit/pipeline.test.ts`. CI runs typecheck, tests and build on every push and pull request.

## What I learned

- **From Selenium to Playwright.** I came from Selenium and Cypress. The concepts are the same (`findElements` → `locator().all()`, `isDisplayed` → `isVisible`), but Playwright's auto-waiting removes almost every `sleep`. I also learned why Playwright discourages `networkidle`.

- **Accessibility matters for testing.** Password fields have no ARIA role, so `getByRole` never finds them. An `<input type="submit">` keeps its text in `value`, not `innerText`, and many inputs have their name in a separate `<label>`. I found out because the explorer returned empty names.

- **Give the AI a closed context.** Passing Claude only a list of valid locators instead of the whole HTML makes it invent far fewer selectors and spend fewer tokens.

- **Structured responses instead of free text.** I went from searching for code in a markdown block to asking for JSON with a zod schema (structured outputs), so the response is validated like any other input. Testing with the real API I found out the model does not allow forcing a tool with `tool_choice`, and I had to change approach: the tests with a fake LLM could not catch that.

- **How to test code that calls an AI.** With dependency injection and a fake LLM I test the whole flow (generate → fail → fix → bug report) in milliseconds, without spending API credits.

- **Not every failure is a bug.** The hardest part was telling whether a test fails because it is badly written or because the app does not meet the story. My solution is a heuristic with known limits, documented in `docs/ARCHITECTURE.md`.

- **Measure the cost.** Every run records tokens and cost: ~1.5 ¢ when everything passes, ~8 ¢ with bug reports, because each screenshot adds about 4,000 tokens. Knowing what something costs changes how you design it.

> Built using Claude as a pair programmer: I defined the project, implemented the page explorer, and reviewed, tested and debugged the rest.

## Stack

TypeScript · Node 22 · Playwright · Claude API (structured outputs + vision) · Zod · Commander · Vitest · Docker · GitHub Actions

## Author

Néstor Larrea Díaz · [github.com/nlarreadiaz](https://github.com/nlarreadiaz)

## License

[MIT](LICENSE)
