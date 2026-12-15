---
title: Detect Memory Leaks in Your SPA With the Tests You Already Have
description: >-
  Your integration tests can double as a memory leak check. I planted two leaks in a React back office with 209 tests, kept every test green, and let twd-cli run --memory find them.
date: '2026-12-14'
tags:
  - testing
  - twd
  - javascript
  - react
  - performance
cover_image: /posts/memory-leaks/memory-leaks-cover.png
---

I planted a memory leak in a React back office: a listener that is never removed, in the hook every page uses to load data. All 209 integration tests stayed green. The app kept 36 MB more after a run than before it, and nothing in the test output said so.

That is the normal state of things. Tests check what the user sees, and a leak changes nothing the user sees until the tab has been open for hours. Dashboards and back offices are exactly the apps that stay open that long.

## Why your test runner never sees it

The usual tools for finding leaks, [MemLab](https://facebook.github.io/memlab/docs/intro) and [fuite](https://github.com/nolanlawson/fuite), ask you to write scenarios for them: go to a page, come back, compare heap snapshots. Soak testing with [Playwright](https://dev.to/asmyshlyaev177/your-spa-probably-leaks-memory-your-playwright-suite-can-catch-it-93l) is the same idea: write a flow and repeat it a few hundred times. They work, but they are a second suite you have to write and keep up to date.

Your existing suite does not help here, by design. Playwright opens a fresh page for every test and Cypress clears the page between tests, so whatever a test leaks is thrown away before it can add up. Vitest unmounts the component after each test. Test isolation is the right default for correctness, and it is also why the leak never shows.

## Your tests already are the memory test

[TWD](https://twd.dev) runs every test in the same tab, one after another, the way a user who never closes the back office would use it. Isolation comes from each test cleaning up its own mocks and state, not from reloading the page. A leak in that tab is not thrown away: it piles up test after test.

So the only missing piece was to measure it. [twd-cli](https://www.npmjs.com/package/twd-cli), the headless runner, has a `--memory` flag since version 1.15.0:

```bash
npx twd-cli run --memory
```

It forces a garbage collection before the first test, after every 10 tests and after the last one, and reads the JS heap each time. Memory that is still there after a forced GC is memory the app holds on to. It also samples the heap during each test to report the highest point. On this app the run took 52 s with and without the flag.

## Three runs on a 209-test back office

The app is [twd-backoffice-example](https://github.com/BRIKEV/twd-backoffice-example): orders, invoices, tickets, warehouses, 28 test files.

**The app as it is.**

```
Memory: ✓ stable
  At start              40.1 MB
  Highest sampled       71.9 MB  (during "Warehouses > List > should open a warehouse from its name")
  At end (after GC)     51.3 MB  +11.2 MB
```

The retained memory rises over the first half of the run and then flattens, so it is reported as stable.

**A leak in the shared request hook.** A "refetch on focus" listener that is never removed, holding a snapshot alive for every request the app makes:

```ts
const snapshot = new Array(10_000).fill(key)
window.addEventListener('focus', () => snapshot.length)
```

```
Memory: ⚠ retained memory growing
  At start              40.1 MB
  Highest sampled       93.1 MB
  At end (after GC)     75.9 MB  +35.8 MB

  Retained after each chunk of tests (after GC), rising steadily from the start:
    tests 1-10     44.9 MB  <- starts rising here
    ...
    tests 201-209  75.9 MB
```

Every page uses the hook, so the leak starts with the first test and grows about 1.5 MB every 10 tests. All 209 tests passed.

**A leak in one page.** The same mistake, only in the order detail page:

```tsx
useEffect(() => {
  const snapshot = new Array(130_000).fill(Math.random())
  window.addEventListener('resize', () => snapshot.length)
}, [])
```

```
Memory: ⚠ retained memory growing
  At start              40.1 MB
  Highest sampled       98.6 MB
  At end (after GC)     82.9 MB  +42.7 MB

  Retained after each chunk of tests (after GC), the largest rise is marked:
    tests 1-10     46.3 MB
    ...
    tests 61-70    53.9 MB
    tests 71-80    68.1 MB  <- largest rise
    ...
    tests 201-209  82.9 MB
```

Tests 71 to 80 are where the "Order detail" tests start. The report does not name the component, but it tells you which tests to look at, and from there the page is one step away.

## Built to be read by an agent too

Next to the CLI output, the run writes `memory.json` to the report folder: the baseline, the final value, every chunk with the names of its tests, and whether the growth is `steady` or a `jump`. An agent can read it, find the tests behind the largest rise, look for the listener or timer without a cleanup, fix it and run `--memory` again to check that the retained memory went down. I have not run that experiment yet, so take it as the use it was designed for, not a result.

## What it does not do

- **Chromium only.** It reads `performance.memory`, which only Chromium exposes.
- **Some memory grows on a clean run.** The +11 MB above is not contract testing (a run without it gave the same number). My guess is the browser compiling each screen's code the first time a test opens it, but I have not checked.
- **It tells you where, not who.** There is no heap snapshot, so it cannot say which object holds the memory. Small leaks can also hide below the clean run's background growth.
- **It does not fail CI.** It reports. There is no threshold option yet.

If you already have TWD tests, the memory check costs you one flag. If you don't, this is one more thing your test runner could be doing while it runs the tests you have to write anyway.
