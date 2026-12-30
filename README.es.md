# StoryTest AI 🧪🤖

🇬🇧 [English](README.md) · 🇪🇸 Español

> Agente de QA con IA: le das una **URL** y una **historia de usuario**, y genera tests de **Playwright** con **Claude**, los ejecuta, **corrige sus propios errores** y, si encuentra un bug en la app, **redacta el bug report a partir de la captura**.

![CI](https://github.com/nlarreadiaz/storytest-ai/actions/workflows/ci.yml/badge.svg)

![Demo de StoryTest AI](docs/demo.gif)

## Qué hace

```
URL + historia ─▶ Explorar ─▶ Generar test ─▶ Ejecutar ─┬─▶ ¿error del test? ─▶ Corregir ─┐
                 (Playwright)   (Claude)     (Playwright) │                                 │
                                                         │◀────────────── máx. N ──────────┘
                                                         ├─▶ ¿bug de la app? ─▶ Bug report con la captura (Claude)
                                                         └─▶ Informe .md / .html / .json
```

- **Locators fiables:** el explorador detecta los elementos interactivos y elige el locator más estable (`data-test` > `id` > rol + nombre > placeholder). Claude solo puede usar esos.
- **Salida estructurada:** Claude responde con JSON que sigue un esquema (structured outputs) y se valida con zod; nada de buscar código en texto libre.
- **Autocorrección:** si el test falla por culpa del propio test (locator inexistente, no compila...), se le devuelve el error a Claude, hasta 2 veces.
- **Bug reports con visión:** si el test es válido y la app no cumple la historia, Claude redacta un bug report (pasos, esperado/obtenido, severidad) mirando la captura. Opcionalmente lo publica como issue de GitHub.
- **Coste medido:** cada informe indica los tokens usados y el coste estimado: ~1,5 céntimos si todo pasa y ~8 con autocorrección y bug reports. Ver [docs/BENCHMARK.md](docs/BENCHMARK.md).

Más detalle en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) y resultados reales en [docs/BENCHMARK.md](docs/BENCHMARK.md) (en inglés).

> Por defecto la herramienta habla en inglés. Para usarla en español: `STORYTEST_LANG=es` en el `.env` o `--lang es`. Las historias de ejemplo en español están en `examples/stories/es/`.

## Instalación

```bash
npm install
npm run browsers              # instala Chromium para Playwright
cp .env.example .env          # y pon tu ANTHROPIC_API_KEY
```

## Uso

```bash
STORYTEST_LANG=es npm run storytest -- run \
  --url https://www.saucedemo.com \
  --story examples/stories/es/saucedemo-login.md
```

Cada ejecución se guarda en `runs/<fecha>/`:

```
runs/2026-12-30T12-00-00-000Z/
  attempt-1/          test generado, resultados y capturas del primer intento
  attempt-2/          ...si hubo autocorrección
  report.md           informe legible
  report.html         el mismo informe con las capturas, para abrir en el navegador
  report.json         datos crudos
```

### Comandos

| Comando | Qué hace | ¿Usa la API? |
|---|---|---|
| `run -u <url> -s <historia.md>` | Pipeline completo | Sí |
| `run ... --create-issue owner/repo` | Además crea un issue por cada bug (requiere `gh auth login`) | Sí |
| `run ... --max-fixes 0` | Sin autocorrección | Sí |
| `generate -u <url> -s <historia.md>` | Explora y genera el test, sin ejecutarlo | Sí |
| `explore -u <url>` | Lista los elementos interactivos y su locator | No |
| `exec -f <archivo.spec.ts>` | Ejecuta un test existente y crea el informe | No |

El comando termina con código 1 si algún test falla, así se puede usar en CI.

```bash
# Probar el ejecutor gratis (el tercer test falla a propósito)
npm run storytest -- exec -f examples/specs/saucedemo-login.spec.ts -u https://www.saucedemo.com
```

### Con Docker

El código que genera la IA se ejecuta aislado dentro de la imagen oficial de Playwright:

```bash
npm run docker:build
docker run --rm --env-file .env -v "$(pwd)/runs:/app/runs" storytest-ai \
  run -u https://www.saucedemo.com -s examples/stories/es/saucedemo-login.md
```

### Desde GitHub Actions

El workflow **StoryTest** (`.github/workflows/storytest.yml`) se lanza a mano desde la pestaña *Actions* con una URL y una historia. Sube el informe como artefacto y lo muestra en el resumen. Necesita el secreto `ANTHROPIC_API_KEY`.

## Desarrollo

```bash
npm test          # tests unitarios (Vitest), sin navegador ni API
npm run typecheck # comprobación de tipos
npm run build     # compila a dist/
```

El pipeline completo se prueba con un LLM falso (`FakeLlm`) y un ejecutor falso: ver `tests/unit/pipeline.test.ts`.

## Configuración (`.env`)

| Variable | Por defecto | Para qué |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Clave de la API de Claude |
| `STORYTEST_MODEL` | `claude-sonnet-5-5` | Modelo |
| `STORYTEST_RUNS_DIR` | `runs` | Dónde guardar las ejecuciones |
| `STORYTEST_TIMEOUT_MS` | `30000` | Timeout por test |
| `STORYTEST_MAX_FIXES` | `2` | Rondas máximas de autocorrección |
| `STORYTEST_VERBOSE` | `0` | `1` para ver la salida completa de Playwright |
| `STORYTEST_LANG` | `en` | Idioma de la terminal, los informes y lo que escribe Claude: `en` o `es`. También `--lang es` |

## Stack

TypeScript · Node 22 · Playwright · API de Claude (structured outputs + visión) · Zod · Commander · Vitest · Docker · GitHub Actions

## Qué aprendí

- **De Selenium a Playwright.** Venía de Selenium y Cypress. Los conceptos son los mismos
  (`findElements` → `locator().all()`, `isDisplayed` → `isVisible`), pero las esperas
  automáticas de Playwright eliminan casi todos los `sleep`. También aprendí por qué
  Playwright desaconseja `networkidle`.

- **La accesibilidad importa para testear.** Los campos de contraseña no tienen rol ARIA,
  así que `getByRole` nunca los encuentra. Un `<input type="submit">` guarda su texto en
  `value` y no en `innerText`, y muchos inputs tienen el nombre en un `<label>` aparte.
  Lo descubrí porque el explorador devolvía nombres vacíos.

- **A la IA hay que darle contexto cerrado.** Si le pasas a Claude solo una lista de
  locators válidos en vez del HTML entero, se inventa muchos menos selectores y gasta
  menos tokens.

- **Respuestas estructuradas en vez de texto libre.** Pasé de buscar el código en un
  bloque de markdown a pedir JSON con un esquema de zod (structured outputs). Así la
  respuesta se valida igual que cualquier otra entrada. Al probar con la API real
  descubrí que el modelo no permite forzar una herramienta con `tool_choice`, y tuve
  que cambiar de enfoque: los tests con un LLM falso no podían detectar eso.

- **Cómo testear código que llama a una IA.** Con inyección de dependencias y un LLM
  falso pruebo el flujo completo (generar → fallar → corregir → bug report) sin gastar
  API y en milisegundos.

- **No todo fallo es un bug.** La parte más difícil fue distinguir si un test falla porque
  está mal escrito o porque la app no cumple la historia. Mi solución es una heurística
  y tiene límites, que están documentados en `docs/ARCHITECTURE.md`.

- **Medir el coste.** Cada ejecución registra tokens y coste: ~1,5 céntimos si todo pasa,
  ~8 si hay bug reports, porque cada captura añade unos 4.000 tokens. Saber cuánto
  cuesta algo cambia cómo lo diseñas.

> Desarrollado usando Claude como pair programmer: yo definí el proyecto, implementé
> la exploración de la página y revisé, probé y depuré el resto.

## Autor

Néstor Larrea Díaz · [github.com/nlarreadiaz](https://github.com/nlarreadiaz)
