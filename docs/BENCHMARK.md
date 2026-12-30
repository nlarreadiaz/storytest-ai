# Benchmark — StoryTest AI con la API real

Ejecuciones reales del 30/12/2026 con `claude-sonnet-5-5` y `STORYTEST_MAX_FIXES=2`.
Una ejecución por historia (n = 1): son resultados orientativos, no estadísticos.

| Historia | Tests | Resultado | Intentos | Autocorrecciones | Bug reports | Tokens (entrada / salida) | Coste |
|---|---|---|---|---|---|---|---|
| `saucedemo-login.md` | 3 | ✅ 3/3 | 1 | 0 | 0 | 1.262 / 1.049 | $0.0130 |
| `the-internet-login.md` | 3 | ✅ 3/3 | 1 | 0 | 0 | 1.440 / 1.031 | $0.0132 |
| `saucedemo-carrito.md` | 4 | ✅ 4/4 | 1 | 0 | 0 | 1.305 / 1.489 | $0.0175 |
| `saucedemo-problem-user.md` | 3 | 🐞 0/3 (3 bugs de la app) | 2 | 1 | 3 | 15.409 / 5.344 | $0.0843 |
| **Total** | **13** | | | | | | **$0.128** |

## Lectura

- **Tests válidos a la primera:** 10 de 10 en las historias sobre una app sin bugs. Incluye `saucedemo-carrito.md`, cuya historia continúa en pantallas que el explorador no ve (inventario y carrito).
- **Autocorrección:** en `problem-user` el primer intento falló por un error del propio test: `getByText("Sauce Labs Bolt T-Shirt")` en el `beforeEach` coincidía con 2 elementos (*strict mode violation*). El clasificador lo marcó como error del test y una ronda de corrección lo resolvió con `locator('[data-test="inventory-item"]').filter({ hasText })`.
- **Detección de bugs:** `problem_user` tiene fallos intencionados. Se detectaron los 3 que cubría la historia (el botón no añade la camiseta, la ordenación no ordena, todas las imágenes son `sl-404`), sin falsos positivos y con un bug report por cada uno.
- **Coste:** ~1,5 céntimos por ejecución cuando todo pasa; ~8 céntimos con una autocorrección y 3 bug reports (cada captura añade ~4.000 tokens de entrada).

## Cómo repetirlo

```bash
for s in examples/stories/*.md; do
  npm run storytest -- run -u "$(grep -q the-internet "$s" && echo https://the-internet.herokuapp.com/login || echo https://www.saucedemo.com)" -s "$s"
done
```
