# Benchmark — StoryTest AI with the real API

Real runs on 2026-12-30 with `claude-sonnet-5-5` and `STORYTEST_MAX_FIXES=2`.
One run per story (n = 1): indicative results, not statistics.
The first four runs used the Spanish version of the stories (`examples/stories/es/`);
the last one is the English run recorded in the README GIF.

| Story | Tests | Result | Attempts | Self-corrections | Bug reports | Tokens (input / output) | Cost |
|---|---|---|---|---|---|---|---|
| `saucedemo-login.md` | 3 | ✅ 3/3 | 1 | 0 | 0 | 1,262 / 1,049 | $0.0130 |
| `the-internet-login.md` | 3 | ✅ 3/3 | 1 | 0 | 0 | 1,440 / 1,031 | $0.0132 |
| `saucedemo-cart.md` | 4 | ✅ 4/4 | 1 | 0 | 0 | 1,305 / 1,489 | $0.0175 |
| `saucedemo-problem-user.md` | 3 | 🐞 0/3 (3 app bugs) | 2 | 1 | 3 | 15,409 / 5,344 | $0.0843 |
| `saucedemo-problem-user.md` (English) | 3 | 🐞 0/3 (3 app bugs) | 1 | 0 | 3 | 10,619 / 3,123 | $0.0525 |
| **Total** | **16** | | | | | | **$0.181** |

## Reading

- **Valid tests on the first attempt:** 10 of 10 on the stories against an app without bugs. That includes the cart story, which continues on screens the explorer does not see (inventory and cart).
- **Self-correction:** in the first `problem-user` run the first attempt failed because of the test itself: `getByText("Sauce Labs Bolt T-Shirt")` in the `beforeEach` matched 2 elements (*strict mode violation*). The classifier marked it as a test error and one fix round solved it with `locator('[data-test="inventory-item"]').filter({ hasText })`.
- **Bug detection:** `problem_user` has intentional bugs. In both runs the 3 covered by the story were detected (the button does not add the T-shirt, sorting does not sort, every image is `sl-404`), with no false positives and one bug report each. The English run needed no self-correction.
- **Cost:** ~1.5 ¢ per run when everything passes; ~5 ¢ with 3 bug reports, ~8 ¢ if a self-correction is also needed (each screenshot adds ~4,000 input tokens).

## How to repeat it

```bash
for s in examples/stories/*.md; do
  url=https://www.saucedemo.com
  grep -q "The Internet" "$s" && url=https://the-internet.herokuapp.com/login
  npm run storytest -- run -u "$url" -s "$s"
done
```
