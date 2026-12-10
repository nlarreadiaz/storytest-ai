# Roadmap — StoryTest AI

Ritmo: ~3 h/día, lunes a viernes. Cada día termina con un commit (y, si puedes, un PR a `main` para que la CI corra).

## Semana 1 — MVP que funciona de punta a punta (días 1–4) + pulido (día 5)

| Día | Tarea | Hecho cuando... |
|---|---|---|
| 0 (hoy) | Repo, estructura, CI, tests unitarios base | `npm test` pasa y la CI está en verde en GitHub |
| 1 | `explorePage()`: Playwright abre la URL y extrae elementos interactivos | `npm run dev -- explore -u https://www.saucedemo.com` imprime la lista de elementos |
| 2 | `generateTest()`: llamada a Claude + `extractCodeBlock` | Se genera `runs/<id>/tests/story.spec.ts` legible para la historia de ejemplo |
| 3 | `runGeneratedTest()`: ejecutar con reporter JSON y parsear resultados | El CLI imprime qué tests pasaron y cuáles fallaron |
| 4 | Informe Markdown guardado en `runs/<id>/report.md` + README con GIF | **MVP v0.1**: `storytest run -u ... -s ...` funciona de principio a fin |
| 5 | Margen + tag `v0.1.0` + post corto en LinkedIn con el GIF | Release publicada en GitHub |

## Semana 2 — Que sea fiable (lo que diferencia un juguete de una herramienta)

- **Bucle de autocorrección:** si el test generado no compila o falla por un locator inexistente, se reenvía el error a Claude (máx. 2 reintentos). Distinguir *fallo del test* vs *bug de la app*.
- **Salida estructurada:** pedir al modelo JSON validado con zod (tests + justificación de cada criterio cubierto) en vez de texto libre.
- **Validación previa:** compilar el código generado con `tsc --noEmit` antes de ejecutarlo.
- **Tests de integración** del pipeline con la API de Claude mockeada (fixtures de respuestas).
- **Métricas en el informe:** criterios cubiertos, reintentos, tokens y coste por ejecución.

## Semana 3 — Bug reports con IA (la idea 3, integrada) + Docker

- Cuando un test falla: captura + traza + error → Claude con visión → **bug report** (título, pasos para reproducir, resultado esperado/obtenido, severidad).
- Exportar el bug report como Markdown y, opcional, crear un issue de GitHub automáticamente (`--create-issue`).
- **Dockerfile:** ejecutar los tests generados dentro de un contenedor (aislamiento del código generado por IA).
- Informe HTML sencillo con las capturas.

## Semana 4 (opcional) — Presentable para entrevistas

- GitHub Action reutilizable: ejecutar StoryTest en un PR contra una URL de preview.
- Benchmark: 5 historias sobre 2–3 webs de prueba (saucedemo, the-internet.herokuapp.com, demoqa), tabla de % de tests válidos a la primera vs. con autocorrección.
- `docs/ARCHITECTURE.md` con diagrama y decisiones (por qué Playwright, por qué snapshot de accesibilidad y no HTML completo, límites conocidos).
- Vídeo/GIF de 60 s y sección "Qué aprendí" en el README.

## Preguntas de entrevista que este proyecto te prepara para responder

- ¿Cómo evitas que la IA invente selectores? (snapshot de la página + prioridad de locators)
- ¿Cómo sabes si un fallo es del test o de la app? (bucle de autocorrección + clasificación)
- ¿Es seguro ejecutar código generado por IA? (Docker, webs de prueba)
- ¿Cuánto cuesta cada ejecución y cómo lo reducirías? (métricas de tokens, recorte del snapshot)
