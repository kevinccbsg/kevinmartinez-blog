---
title: 'Vitest Browser Mode vs jsdom: 209 Integration Tests in a Real Browser'
description: >-
  209 integration tests in jsdom and Vitest Browser Mode, next to TWD, Playwright and Cypress: local and CI times, CPU, coverage and what the port needed.
date: '2026-12-13'
tags:
  - testing
  - vitest
  - twd
  - react
cover_image: /posts/integration-comparison/vitest-browser-mode-cover.png
---

Moving 209 integration tests from jsdom to Vitest Browser Mode cost 2 seconds on my laptop and 14 in CI. In exchange, every test ran in a real Chromium, and 5 tests jsdom could not run passed.

Most comparisons of the two stop at the trade-off: a real browser is more faithful, jsdom is faster. I could not find one with numbers on a real app. I had the app: a React back office with 209 integration tests, already ported one to one to [Playwright, Cypress, Vitest with jsdom and TWD](/posts/playwright-vs-cypress-vs-vitest-vs-twd-integration-testing/). So I added a fifth port, Vitest Browser Mode, and ran all five again.

I co-maintain [TWD](https://twd.dev), an in-browser test runner. It is in the tables because it is the other tool here that runs every test in a real browser close to Vitest's time in CI. The numbers are what the runs gave, and every port is [on GitHub](https://github.com/BRIKEV/twd-backoffice-example) to check.

## The setup

The Browser Mode port started as a copy of the jsdom one: the same Testing Library queries, `user-event` and MSW handlers. Both run from one `vite.config.ts` as two Vitest projects:

```ts
{
  extends: true,
  plugins: [msw({ mode: 'worker-only' })],
  test: {
    name: 'browser',
    include: ['vitest-browser/**/*.test.{ts,tsx}'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      viewport: { width: 1280, height: 720 },
      instances: [{ browser: 'chromium' }],
    },
  },
}
```

The rules are the same for every tool: the API mocked inside the test, no retries, defaults kept. Vitest keeps its defaults in both modes: test files in parallel across the cores, the app rendered afresh for each test.

## The results

| Suite | Tests | Laptop | CI test step | CI job | Coverage |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vitest, jsdom | 204 / 209 | 8 s | 36 s | 58 s | 94.5 % |
| **Vitest Browser Mode** | **209** | **10 s** | **50 s** | **1 min 33 s** | **97.5 %** |
| TWD | 209 | 51 s | 57 s | 1 min 24 s | 97.9 % |
| Cypress | 209 | 1 min 45 s | 4 min 47 s | 5 min 12 s | 97.7 % |
| Playwright | 209 | 1.9 min | 6 min 48 s | 7 min 38 s | 97.7 % |

CI numbers are the median of every green run on GitHub's 4-core runners, with coverage: 3 so far for Browser Mode, 9 for Vitest with jsdom, 13 for the others. The laptop has 10 cores and runs without coverage. Vitest counts 1,408 lines against 1,343 for the other tools, so read coverage as close, not exact.

![CI test step for the 209 tests, median of every run: Vitest 36 s, Vitest Browser Mode 50 s, TWD 57 s, Cypress 4 min 47 s, Playwright 6 min 48 s](/posts/integration-comparison/ci-times.png)

Three things stand out.

**A real browser costs Vitest very little.** 10 s against 8 s on the laptop, for every test in Chromium with layout and paint. Browser Mode is by far the fastest browser suite there.

**On 4 cores, the lead shrinks.** In CI Browser Mode took 50 s and TWD 57 s. Vitest's speed comes from spreading test files over the cores, while TWD runs every test one after another in one tab; with 4 cores instead of 10, Vitest has less to spread over. The whole job takes a bit longer than TWD's because it installs Chromium and its system packages on every run.

![Laptop vs CI for the same 209 tests: Vitest with jsdom 8 s and 36 s, Vitest Browser Mode 10 s and 50 s, TWD 51 s and 57 s](/posts/integration-comparison/laptop-vs-ci.png)

**It runs what jsdom cannot.** The 5 cases jsdom had to skip (drag and drop on a dnd-kit board, a PDF rendered by pdf.js) pass in Browser Mode with no change to the tests.

## CPU and the one-test loop

I measured CPU seconds for each test step in CI from `/proc/stat`. Median of the three batches where all five ran side by side:

| Suite | CPU seconds | CPU per test |
| --- | ---: | ---: |
| TWD | 84 | 0.40 s |
| Vitest, jsdom | 124 | 0.61 s |
| Vitest Browser Mode | 168 | 0.80 s |
| Cypress | 552 | 2.6 s |
| Playwright | 766 | 3.7 s |

Browser Mode keeps every core busy, so it finishes sooner than TWD while using about twice the CPU.

And the loop a developer repeats all day: one test from the command line, dev server already running, median of 5 runs on the laptop. Vitest jsdom 1.0 s, TWD 1.1 s, Playwright 1.3 s, **Vitest Browser Mode 1.8 s**, Cypress 3.1 s. Browser Mode starts a browser and its own Vite server for each run. Watch mode was not timed.

## What moving to a real browser needed

The port was not a config switch. Each change below came from a failing test. Most of them are about the app's real layout and timing, which jsdom never had and which TWD runs against from the start, because it runs inside the app itself.

**MSW as a service worker.** `msw/node` becomes `msw/browser`. MSW's Vite plugin serves the worker script in `worker-only` mode, so nothing is committed to `public/`.

**The app's CSS.** jsdom never needed it. In a browser, without it the board's columns stacked and the keyboard moves went nowhere. The render helper now imports `src/index.css`, as `main.tsx` does.

**A desktop viewport.** Browser Mode's default is a 414 x 896 phone, which hid the app's sidebar.

**Waiting for visibility, not existence.** Testing Library's `findBy` resolves when an element exists. Dialogs and toasts animate in a real browser, so about 240 checks became:

```ts
await waitFor(() => expect(screen.getByText('ORD-1001 is now pending')).toBeVisible())
```

Browser Mode's own `expect.element` does this in one call; I kept Testing Library to stay close to the jsdom port.

**One real bug.** The first CI run passed all 209 tests and still failed: the PDF viewer left an unhandled rejection from pdf.js when it unmounted. Vitest fails a run on unhandled errors, while TWD, Playwright and Cypress did not report it. The fix went into the app.

## Where Browser Mode fits

If your integration tests already run in Vitest with jsdom, Browser Mode is the cheapest way I have seen to put them in a real browser: same tests, same runner, a few extra seconds, and the cases jsdom cannot run. I would make that move on any project with a jsdom suite.

What it does not change is where the test lives. Browser Mode renders your app inside its own page, rebuilt by a helper: routes in a memory router, providers, the CSS. Its UI mode is a full application of its own, with your app in a frame.

If you want the tests to run inside your app instead, give [TWD](https://twd.dev) a try. It is the same idea, tests in a real browser, closer to development:

- They run in the app your dev server already serves, with a sidebar in your tab. You watch every test build the screen, and re-run it whenever you want.
- In CI, [twd-cli](https://www.npmjs.com/package/twd-cli) runs the same tests headless and can [record a video](https://twd.dev/recording) of each one.
- Every mock can be checked against your OpenAPI spec with [contract testing](https://twd.dev/contract-testing), so a green test also means its mocks still match the API spec.

As a maintainer, of course I recommend it. That is why this post and [the previous one](/posts/playwright-vs-cypress-vs-vitest-vs-twd-integration-testing/) give you the real numbers instead: so the choice rests on metrics, not on my word. The full tables, every port and the CI runs are in the [repo](https://github.com/BRIKEV/twd-backoffice-example).
