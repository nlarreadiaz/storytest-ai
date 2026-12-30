# Roadmap — StoryTest AI

## ✅ Semana 1 — MVP de punta a punta (v0.1)

- ✅ Repo, estructura, CI y tests unitarios
- ✅ `explorePage()`: elementos interactivos con el mejor locator (`data-test` > `id` > rol > placeholder, `<label>` asociado)
- ✅ `generateTest()`: llamada a Claude
- ✅ `runGeneratedTest()`: Playwright con reporter JSON, capturas y trazas de los fallos
- ✅ Informe Markdown en `runs/<id>/report.md` y comando `exec` para probar gratis

## ✅ Semana 2 — Fiabilidad (v0.2)

- ✅ **Salida estructurada:** structured outputs + esquemas zod (`write_test`, `write_bug_report`)
- ✅ **Bucle de autocorrección:** reenvía a Claude los errores del propio test (máx. `STORYTEST_MAX_FIXES`)
- ✅ **Clasificación de fallos:** error del test vs bug de la app (`src/agent/classify.ts`)
- ✅ **Tests del pipeline completo** con `FakeLlm` y ejecutor falso, sin API
- ✅ **Métricas:** intentos, cobertura por criterio, tokens y coste en el informe

## ✅ Semana 3 — Bug reports con IA + Docker (v0.2)

- ✅ Bug report con visión a partir de la captura del fallo
- ✅ `--create-issue owner/repo`: un issue de GitHub por bug (con `gh`)
- ✅ Informe HTML con capturas + `report.json`
- ✅ Dockerfile sobre la imagen oficial de Playwright

## Semana 4 — Presentable para entrevistas

- ✅ Workflow de GitHub Actions `StoryTest` (manual, con URL e historia)
- ✅ `docs/ARCHITECTURE.md` con diagrama, decisiones y límites
- ✅ **Probado con la API real:** 4 historias, incluida una con bugs reales (`problem_user`)
- ✅ **Benchmark** en `docs/BENCHMARK.md`
- ⏳ **GIF** de 30–60 s en el README
- ✅ Release `v0.2.0` en GitHub (la `v1.0.0` cuando estén el README en inglés y el GIF)
- ✅ Sección "Qué aprendí" en el README
- ⏳ README en inglés con ejemplo real y limitaciones

## Preguntas de entrevista que este proyecto te prepara para responder

- ¿Cómo evitas que la IA invente selectores? → snapshot de la página + prioridad de locators + lista cerrada en el prompt
- ¿Cómo sabes si un fallo es del test o de la app? → `classify.ts` y sus límites
- ¿Por qué structured outputs y no pedir el código en texto? → validación con zod, sin parsear markdown; y qué pasó cuando tool_choice no funcionó con la API real
- ¿Cómo testeas algo que llama a una IA? → inyección de dependencias + `FakeLlm`
- ¿Es seguro ejecutar código generado por IA? → Docker, webs de prueba
- ¿Cuánto cuesta cada ejecución y cómo lo reducirías? → tokens por llamada, recortar snapshot y errores, modelo más barato para la corrección
