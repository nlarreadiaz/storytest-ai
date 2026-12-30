# Arquitectura de StoryTest AI

## Flujo

```mermaid
flowchart LR
    A[URL + historia de usuario] --> B[1. Explorar<br/>Playwright]
    B -->|snapshot de elementos| C[2. Generar test<br/>Claude · JSON write_test]
    C --> D[3. Ejecutar<br/>Playwright + reporter JSON]
    D --> E{¿Fallos?}
    E -->|error del test| F[Corregir<br/>Claude · write_test]
    F -->|máx. N rondas| D
    E -->|bug de la app| G[Bug report<br/>Claude + captura]
    G -.->|--create-issue| H[Issue en GitHub]
    E -->|todo pasa| I[Informe]
    G --> I
    I --> J[report.md · report.html · report.json]
```

## Módulos

| Módulo | Archivo | Responsabilidad |
|---|---|---|
| CLI | `src/cli.ts` | Comandos `run`, `explore`, `generate`, `exec` |
| Configuración | `src/config.ts` | Lee `.env` y lo valida con zod |
| Explorador | `src/agent/explorer.ts` | Abre la página y resume sus elementos interactivos con el mejor locator |
| Capa LLM | `src/agent/llm.ts` | Interfaz `LlmClient`: implementación real (Anthropic) y falsa (tests) |
| Prompts | `src/agent/prompts.ts` | Todos los prompts del agente, versionados |
| Generador | `src/agent/generator.ts` | Genera y corrige el test |
| Clasificador | `src/agent/classify.ts` | Decide si un fallo es del test o de la app |
| Bug reports | `src/agent/bug-report.ts` | Redacta el bug report a partir del error y la captura |
| Pipeline | `src/agent/pipeline.ts` | Orquesta todo; recibe sus dependencias inyectadas |
| Ejecutor | `src/runner/runner.ts` | Lanza Playwright y traduce su JSON a `TestResult[]` |
| Informes | `src/report/report.ts` | Markdown, HTML y JSON; coste estimado |
| GitHub | `src/report/github.ts` | Crea issues con `gh` |

## Decisiones

**Snapshot de elementos en vez de HTML completo.** Una página real tiene miles de líneas de HTML. Enviar solo los elementos interactivos (rol, nombre y locator, máximo 80) reduce los tokens mucho y, sobre todo, le da a Claude una lista cerrada de locators válidos, así que se inventa menos selectores.

**Prioridad de locators: `data-test` > `id` > rol + nombre > placeholder.** Es el orden de estabilidad habitual en QA: los atributos de test no cambian con el diseño, los textos sí.

**Salida estructurada (structured outputs) + zod.** En lugar de pedir "devuelve el código en un bloque \`\`\`ts", cada llamada pasa un JSON Schema en `output_config.format` (`write_test`, `write_bug_report`) y la API devuelve JSON con esa forma. El mismo esquema zod genera el JSON Schema (sin las restricciones que la API no admite) y valida la respuesta. Primero se usó tool use con `tool_choice` forzado, pero los modelos actuales no lo admiten; el cambio solo afectó a `src/agent/llm.ts` gracias a la interfaz `LlmClient`.

**Autocorrección solo para errores del test.** Si un test falla porque el locator no existe o el código no compila, se le devuelve el error a Claude (máximo `STORYTEST_MAX_FIXES` rondas). Si falla una comprobación (`expect`), no se "arregla": es un posible bug y se redacta un bug report. El prompt de corrección prohíbe cambiar lo que se comprueba para hacer pasar el test.

**Inyección de dependencias en el pipeline.** `runPipeline` recibe el LLM, el explorador y el ejecutor como parámetros. Los tests unitarios usan un `FakeLlm` y un ejecutor falso, así que el flujo completo (generar → fallar → corregir → bug report) se prueba en milisegundos y sin gastar API.

**Una carpeta por intento.** `runs/<id>/attempt-<n>/` guarda el código, la config de Playwright, el JSON de resultados y las capturas de cada intento, así se puede ver qué cambió entre la versión generada y la corregida.

**El código 1 de Playwright no es un error.** Playwright sale con código 1 cuando hay tests que fallan, que es justo lo que queremos detectar. El ejecutor solo falla si no se genera el JSON de resultados.

**Docker para el código generado.** El test lo escribe una IA; ejecutarlo dentro de la imagen oficial de Playwright lo aísla de la máquina.

## Límites conocidos

- **El explorador solo ve la primera pantalla.** Si la historia continúa en otras páginas (por ejemplo, el carrito tras el login), Claude tiene que deducir los locators de esas pantallas a partir del texto. La autocorrección ayuda, pero no siempre basta.
- **La clasificación es una heurística.** Si la app no tiene un botón que la historia exige, la acción falla por timeout y se clasifica como error del test. Tras agotar los reintentos queda marcado como "error del test sin resolver" para revisarlo a mano.
- **El coste es estimado** con los precios de Sonnet 5.5; si cambias de modelo, actualiza `PRICE_PER_MTOK` en `src/report/report.ts`.
- **Los issues no incluyen la captura,** porque `gh` no sube imágenes; se indica su ruta local.
