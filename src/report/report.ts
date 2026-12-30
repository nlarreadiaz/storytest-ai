import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { renderBugMarkdown } from "../agent/bug-report.js";
import { t } from "../i18n.js";
import type { RunReport, TestResult, Usage } from "../types.js";

const ICON: Record<string, string> = {
  passed: "✅",
  failed: "❌",
  skipped: "⏭️",
  timedOut: "⏱️",
};

/** Sonnet 5.5 prices in $ per million tokens (input, output). */
const PRICE_PER_MTOK = { input: 2, output: 10 };

/** Approximate cost in dollars of the Claude calls. */
export function estimateCostUsd(usage: Usage): number {
  return (
    (usage.inputTokens / 1_000_000) * PRICE_PER_MTOK.input +
    (usage.outputTokens / 1_000_000) * PRICE_PER_MTOK.output
  );
}

export function summarize(results: TestResult[]) {
  const passed = results.filter((r) => r.status === "passed").length;
  return { passed, total: results.length };
}

function rel(runDir: string | undefined, file: string | undefined): string | undefined {
  if (!file) return undefined;
  return runDir ? path.relative(runDir, file) : file;
}

function kindLabel(report: RunReport, r: TestResult): string | undefined {
  const m = t(report.lang);
  if (r.failureKind === "app-bug") return m.kindAppBug;
  if (r.failureKind === "test-error") return m.kindTestError;
  return undefined;
}

/** Markdown report of a run. */
export function renderMarkdownReport(report: RunReport, runDir?: string): string {
  const m = t(report.lang);
  const { passed, total } = summarize(report.results);

  const rows = report.results.map((r) => {
    const kind = kindLabel(report, r);
    return `| ${ICON[r.status] ?? "?"} | ${r.title}${kind ? ` _(${kind})_` : ""} | ${r.durationMs} ms |`;
  });

  const meta = [
    `- **${m.url}:** ${report.input.url}`,
    `- **${m.date}:** ${report.startedAt}`,
    `- **${m.result}:** ${m.passedSummary(passed, total)}`,
  ];
  if (report.attempts && report.attempts.length > 0) {
    meta.push(`- **${m.attempts}:** ${m.attemptsValue(report.attempts.length, report.attempts.length - 1)}`);
  }
  if (report.usage) {
    meta.push(
      `- **${m.model}:** ${report.model ?? "?"}`,
      `- **${m.tokensLabel}:** ${m.tokensValue(report.usage.inputTokens, report.usage.outputTokens)}` +
        ` (~$${estimateCostUsd(report.usage).toFixed(4)})`,
    );
  }

  const coverage = report.coverage?.length
    ? [
        "",
        `## ${m.coverage}`,
        "",
        `| ${m.criterion} | ${m.test} |`,
        "|---|---|",
        ...report.coverage.map((c) => `| ${c.criterion} | ${c.testTitle} |`),
      ]
    : [];

  const history =
    report.attempts && report.attempts.length > 1
      ? [
          "",
          `## ${m.attemptHistory}`,
          "",
          ...report.attempts.map((a) => {
            const s = summarize(a.results);
            return `- ${m.attemptLine(a.number, a.kind === "generate", s.passed, s.total)}`;
          }),
        ]
      : [];

  const bugs = report.bugs?.length
    ? [
        "",
        `## ${m.bugsFound}`,
        "",
        ...report.bugs.flatMap((b, i) => [
          `### ${i + 1}. ${b.title}${b.issueUrl ? ` ([issue](${b.issueUrl}))` : ""}`,
          "",
          renderBugMarkdown(b, report.lang, rel(runDir, b.screenshotPath)),
          "",
        ]),
      ]
    : [];

  // Failures without a bug report (exec without AI, or unresolved test errors)
  const bugTitles = new Set(report.bugs?.map((b) => b.testTitle));
  const failures = report.results
    .filter((r) => r.status !== "passed" && r.error && !bugTitles.has(r.title))
    .map((r) => {
      const shot = rel(runDir, r.screenshotPath);
      return `### ${r.title}\n\n\`\`\`\n${r.error}\n\`\`\`${shot ? `\n\n![${m.screenshot}](${shot})` : ""}`;
    });

  return [
    `# ${m.reportTitle} — ${report.runId}`,
    "",
    ...meta,
    "",
    `## ${m.userStory}`,
    "",
    report.input.story.trim(),
    "",
    `## ${m.results}`,
    "",
    `| ${m.status} | ${m.test} | ${m.duration} |`,
    "|---|---|---|",
    ...rows,
    ...coverage,
    ...history,
    ...bugs,
    ...(failures.length ? ["", `## ${m.failures}`, "", ...failures] : []),
    "",
  ].join("\n");
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** HTML report, self-contained except for the screenshots (relative paths). */
export function renderHtmlReport(report: RunReport, runDir?: string): string {
  const m = t(report.lang);
  const { passed, total } = summarize(report.results);
  const ok = passed === total;

  const rows = report.results
    .map((r) => {
      const kind = kindLabel(report, r);
      return `<tr class="${r.status}">
  <td>${ICON[r.status] ?? "?"}</td>
  <td>${esc(r.title)}${kind ? ` <span class="tag">${esc(kind)}</span>` : ""}</td>
  <td class="num">${r.durationMs} ms</td>
</tr>`;
    })
    .join("\n");

  const bugs = (report.bugs ?? [])
    .map((b, i) => {
      const shot = rel(runDir, b.screenshotPath);
      return `<article class="bug">
  <h3>${i + 1}. ${esc(b.title)} <span class="sev sev-${esc(b.severity)}">${esc(m.severityName[b.severity])}</span></h3>
  ${b.issueUrl ? `<p><a href="${esc(b.issueUrl)}">${m.viewIssue}</a></p>` : ""}
  <p class="muted">${m.test}: ${esc(b.testTitle)}</p>
  <h4>${m.stepsToReproduce}</h4>
  <ol>${b.stepsToReproduce.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
  <p><strong>${m.expected}:</strong> ${esc(b.expected)}</p>
  <p><strong>${m.actual}:</strong> ${esc(b.actual)}</p>
  ${b.notes ? `<p><strong>${m.notes}:</strong> ${esc(b.notes)}</p>` : ""}
  ${shot ? `<img src="${esc(shot)}" alt="${m.screenshotAlt}">` : ""}
</article>`;
    })
    .join("\n");

  const bugTitles = new Set(report.bugs?.map((b) => b.testTitle));
  const failures = report.results
    .filter((r) => r.status !== "passed" && r.error && !bugTitles.has(r.title))
    .map((r) => {
      const shot = rel(runDir, r.screenshotPath);
      return `<article class="bug"><h3>${esc(r.title)}</h3><pre>${esc(r.error ?? "")}</pre>${
        shot ? `<img src="${esc(shot)}" alt="${m.screenshotAlt}">` : ""
      }</article>`;
    })
    .join("\n");

  const coverage = report.coverage?.length
    ? `<h2>${m.coverage}</h2><table><tr><th>${m.criterion}</th><th>${m.test}</th></tr>${report.coverage
        .map((c) => `<tr><td>${esc(c.criterion)}</td><td>${esc(c.testTitle)}</td></tr>`)
        .join("")}</table>`
    : "";

  const cost = report.usage
    ? `<span>${esc(report.model ?? "")} · ${report.usage.inputTokens + report.usage.outputTokens} tokens · ~$${estimateCostUsd(report.usage).toFixed(4)}</span>`
    : "";

  return `<!DOCTYPE html>
<html lang="${report.lang ?? "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${m.reportTitle} — ${esc(report.runId)}</title>
<style>
  :root { --ok:#1a7f37; --ko:#cf222e; --muted:#6e7781; --line:#d0d7de; }
  body { font: 15px/1.5 system-ui, -apple-system, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; color:#1f2328; }
  h1 { margin-bottom: .25rem; }
  .muted { color: var(--muted); }
  .badge { display:inline-block; padding:.2rem .6rem; border-radius:999px; color:#fff; font-weight:600; background:${ok ? "var(--ok)" : "var(--ko)"}; }
  .meta { display:flex; gap:1rem; flex-wrap:wrap; align-items:center; color:var(--muted); }
  table { border-collapse: collapse; width:100%; margin: 1rem 0; }
  th, td { border-bottom:1px solid var(--line); padding:.5rem; text-align:left; vertical-align:top; }
  .num { text-align:right; white-space:nowrap; }
  .tag { font-size:.8em; color:var(--muted); }
  pre { background:#f6f8fa; padding:1rem; overflow:auto; border-radius:6px; }
  .bug { border:1px solid var(--line); border-radius:8px; padding:1rem; margin:1rem 0; }
  .bug img { max-width:100%; border:1px solid var(--line); border-radius:4px; }
  .sev { font-size:.75em; padding:.1rem .5rem; border-radius:4px; background:#eee; vertical-align:middle; }
  .sev-critical, .sev-high { background:#ffebe9; color:var(--ko); }
  blockquote { white-space: pre-wrap; border-left:3px solid var(--line); margin:0; padding-left:1rem; color:#444; }
</style>
</head>
<body>
<h1>${m.reportTitle}</h1>
<div class="meta">
  <span class="badge">${m.passedBadge(passed, total)}</span>
  <a href="${esc(report.input.url)}">${esc(report.input.url)}</a>
  <span>${esc(report.startedAt)}</span>
  ${report.attempts ? `<span>${m.attemptsBadge(report.attempts.length)}</span>` : ""}
  ${cost}
</div>
<h2>${m.userStory}</h2>
<blockquote>${esc(report.input.story.trim())}</blockquote>
<h2>${m.results}</h2>
<table><tr><th></th><th>${m.test}</th><th class="num">${m.duration}</th></tr>
${rows}
</table>
${coverage}
${bugs ? `<h2>${m.bugsFound}</h2>${bugs}` : ""}
${failures ? `<h2>${m.failures}</h2>${failures}` : ""}
<p class="muted">${m.generatedBy} <a href="https://github.com/nlarreadiaz/storytest-ai">StoryTest AI</a>.</p>
</body>
</html>
`;
}

/** Saves report.md, report.html and report.json to runs/<runId>/. Returns the .md path. */
export async function saveReport(runsDir: string, report: RunReport): Promise<string> {
  const runDir = path.resolve(runsDir, report.runId);
  await mkdir(runDir, { recursive: true });
  const mdPath = path.join(runDir, "report.md");
  await writeFile(mdPath, renderMarkdownReport(report, runDir), "utf8");
  await writeFile(path.join(runDir, "report.html"), renderHtmlReport(report, runDir), "utf8");
  await writeFile(path.join(runDir, "report.json"), JSON.stringify(report, null, 2), "utf8");
  return mdPath;
}
