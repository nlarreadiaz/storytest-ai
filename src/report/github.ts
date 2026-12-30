import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { renderBugMarkdown } from "../agent/bug-report.js";
import type { BugReport } from "../types.js";

/**
 * Crea un issue en GitHub con el bug report usando GitHub CLI (`gh`).
 * Requiere haber hecho `gh auth login`. La captura no se sube (gh no adjunta
 * imágenes); se indica su ruta local en el issue.
 */
export async function createGithubIssue(
  repo: string,
  bug: BugReport,
  workDir: string,
  index: number,
): Promise<string> {
  const bodyPath = path.join(workDir, `issue-${index}.md`);
  const body = [
    renderBugMarkdown(bug),
    "",
    bug.screenshotPath ? `_Captura local: \`${bug.screenshotPath}\`_` : "",
    "",
    "---",
    "_Generado automáticamente por [StoryTest AI](https://github.com/nlarreadiaz/storytest-ai)._",
  ].join("\n");
  await writeFile(bodyPath, body, "utf8");

  const out = await run("gh", [
    "issue",
    "create",
    "--repo",
    repo,
    "--title",
    `[StoryTest] ${bug.title}`,
    "--body-file",
    bodyPath,
  ]);
  // gh imprime la URL del issue creado en la última línea
  return out.trim().split("\n").at(-1) ?? "";
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) =>
      reject(new Error(`No se pudo ejecutar ${cmd}: ${e.message}. ¿Está instalado GitHub CLI?`)),
    );
    child.on("close", (code) =>
      code === 0 ? resolve(stdout) : reject(new Error(`${cmd} falló: ${stderr.trim()}`)),
    );
  });
}
