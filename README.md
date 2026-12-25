<img style="border-radius:20px;margin-bottom:20px" src="./.github/assets/hero.png" alt="AI Arena banner: which AI is winning, and at what?" />

<h1 align="center">AI Arena</h1>

<div align="center">

[Live site](https://ai-leaderboard-tracker.vercel.app) • [How scoring works](https://ai-leaderboard-tracker.vercel.app/how) • [LiveBench](https://livebench.ai)

</div>

AI Arena is a gamified, pixel-art leaderboard that shows which AI models are winning, and at what. It takes the
results of [LiveBench](https://livebench.ai), a benchmark that tests every model on the same set of tasks, and
turns them into plain-English rankings you can read in a minute, with every real score still on the page. It
checks LiveBench every hour and updates itself soon after a new release comes out.

## Licence

The code is under the [MIT licence](LICENSE). That doesn't cover the benchmark results in `data/` and `tests/fixtures/`, which come from [LiveBench](https://livebench.ai). The pixel effects in `site/src/vendor/pixelfx` keep their own [licence](site/src/vendor/pixelfx/LICENSE) and [notices](site/src/vendor/pixelfx/NOTICE.md).
