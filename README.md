# StoryTest AI 🧪🤖

> Agente de QA con IA: le das una **URL** y una **historia de usuario**, y genera tests de **Playwright** con **Claude**, los ejecuta y te entrega un informe.

![CI](https://github.com/nlarreadiaz/storytest-ai/actions/workflows/ci.yml/badge.svg)

**Estado:** 🚧 en desarrollo. Ver [ROADMAP.md](ROADMAP.md).

## Cómo funciona

```
URL + historia ──▶ 1. Explorar página ──▶ 2. Generar test ──▶ 3. Ejecutar ──▶ 4. Informe
                    (Playwright:           (Claude API)        (Playwright      (Markdown;
                     elementos                                  reporter JSON)   bug report si falla)
                     interactivos)
```

| Módulo | Archivo | Estado |
|---|---|---|
| Explorador de página | `src/agent/explorer.ts` | ⏳ |
| Generador de tests | `src/agent/generator.ts` | ⏳ |
| Ejecutor | `src/runner/runner.ts` | ⏳ |
| Informe | `src/report/report.ts` | ✅ básico |

## Uso

```bash
npm install
npm run browsers              # instala Chromium para Playwright
cp .env.example .env          # y pon tu ANTHROPIC_API_KEY

npm run dev -- run \
  --url https://www.saucedemo.com \
  --story examples/stories/saucedemo-login.md
```

## Desarrollo

```bash
npm test          # tests unitarios (Vitest)
npm run typecheck # comprobación de tipos
npm run build     # compila a dist/
```

## Stack

TypeScript · Node 22 · Playwright · API de Claude (`@anthropic-ai/sdk`) · Zod · Commander · Vitest · GitHub Actions

## Autor

Néstor Larrea Díaz — [github.com/nlarreadiaz](https://github.com/nlarreadiaz)
