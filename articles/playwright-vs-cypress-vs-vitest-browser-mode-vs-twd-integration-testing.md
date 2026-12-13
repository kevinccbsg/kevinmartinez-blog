---
title: 'Playwright vs Cypress vs Vitest Browser Mode vs TWD: 209 Integration Tests, One App'
description: >-
  The same 209 integration tests in Playwright, Cypress, Vitest (jsdom and Browser Mode) and TWD: CI times, CPU, coverage, contract testing, where each fits.
date: '2026-12-13'
tags:
  - testing
  - twd
  - playwright
  - cypress
  - vitest
cover_image: /posts/integration-comparison/five-suites-cover.png
---

Cypress is the tool that made me enjoy frontend testing, and it is the reason TWD exists. Playwright is what most teams I work with reach for today. Vitest with Testing Library is how most of them write integration tests, and Vitest Browser Mode is how a growing number move those tests into a real browser. So when I wanted numbers on TWD, I wanted the same tests, written the way each tool asks, on an app that looks like the ones we actually build.

This is the result: one back office, 209 integration tests, five suites, and every line of it [on GitHub](https://github.com/BRIKEV/twd-backoffice-example). I co-maintain TWD. The numbers are what the runs gave, and every port is there to check.

## What is being compared, and what is not

This is a comparison of **integration tests**: every screen and every case of the app, one test per case, with the API mocked inside the test. It is not an end-to-end comparison. End-to-end tests of a few critical flows against a real backend, in several browsers, are where Playwright and Cypress shine, and nothing here argues otherwise.

The app is a back office for a small commerce business: orders, customers, invoices, shipments, a ticket board with drag and drop, PDF and Excel previews, roles. React 19, React Router, axios and shadcn, built on Vite+. Nothing clever, on purpose.

The rules were the same for every suite:

- **The same 209 cases in 28 files**, ported one to one, with the same fixture data.
- **The API is mocked with each tool's own mocking**: `page.route` in Playwright, `cy.intercept` in Cypress, [MSW](https://mswjs.io) in both Vitest suites, `twd.mockRequest` in TWD. No json-server, no backend.
- **No retries.** A test passes on its first attempt or it fails.
- **Each tool with its defaults.** Playwright keeps the official template: parallel workers locally, one worker in CI, a fresh browser context per test. Cypress keeps one browser with test isolation on. Vitest runs test files in parallel across the cores and renders the app afresh per test, in jsdom or, in Browser Mode, in Chromium. TWD runs every test in one tab, one after another.

## One test, five suites

This one searches orders and checks the URL keeps the term.

Playwright:

```ts
test('should search on the server and keep the term in the URL', async ({ page }) => {
  await mockOrders(page, [draftOrder, shippedOrder])
  await page.goto('/orders')
  await expect(page.getByRole('row', { name: /ORD-1002/ })).toBeVisible()

  await mockOrders(page, [draftOrder], { url: `${LIST_URL}&q=ada` })
  await page.getByLabel('Search orders').fill('ada')
  await page.getByRole('button', { name: 'Search' }).click()

  await expect(page.getByRole('row', { name: /ORD-1002/ })).toHaveCount(0)
  await expect(page.getByRole('row', { name: /ORD-1001/ })).toBeVisible()
  await expect(page).toHaveURL(/\/orders\?search=ada/)
})
```

Cypress:

```ts
it('should search on the server and keep the term in the URL', () => {
  mockOrders([draftOrder, shippedOrder])
  cy.visit('/orders')
  cy.wait('@getOrders')

  mockOrders([draftOrder], { url: `${LIST_URL}&q=ada` })
  cy.findByLabelText('Search orders').type('ada')
  cy.findByRole('button', { name: 'Search' }).click()
  cy.wait('@getOrders')

  cy.findByRole('row', { name: /ORD-1002/ }).should('not.exist')
  cy.findByRole('row', { name: /ORD-1001/ }).should('be.visible')
  cy.location('search').should('eq', '?search=ada')
})
```

Vitest (the same file runs in jsdom and in Browser Mode):

```ts
it('should search on the server and keep the term in the URL', async () => {
  mockOrders([draftOrder, shippedOrder])
  const { router, user } = renderApp('/orders')
  expect(await screen.findByRole('row', { name: /ORD-1002/ })).toBeVisible()

  mockOrders([draftOrder], { url: `${LIST_URL}&q=ada` })
  await user.type(screen.getByLabelText('Search orders'), 'ada')
  await user.click(screen.getByRole('button', { name: 'Search' }))

  await waitFor(() => expect(screen.queryByRole('row', { name: /ORD-1002/ })).toBeNull())
  expect(screen.getByRole('row', { name: /ORD-1001/ })).toBeVisible()
  expect(currentUrl(router)).toBe('/orders?search=ada')
})
```

TWD:

```ts
it('should search on the server and keep the term in the URL', async () => {
  await mockOrders([draftOrder, shippedOrder])
  await twd.visit('/orders')
  await twd.waitForRequest('getOrders')

  await mockOrders([draftOrder], { url: `${LIST_URL}&q=ada` })
  await userEvent.type(await screenDom.findByLabelText('Search orders'), 'ada')
  await userEvent.click(await screenDom.findByRole('button', { name: 'Search' }))
  await twd.waitForRequest('getOrders')

  await twd.waitFor(() => {
    expect(screenDom.queryByRole('row', { name: /ORD-1002/ })).to.equal(null)
  })
  twd.should(await screenDom.findByRole('row', { name: /ORD-1001/ }), 'be.visible')
  await twd.url().should('contain.url', '/orders?search=ada')
})
```

Few projects keep one test file for both modes, but here it shows how close they are: the Browser Mode version differs from the jsdom one in a single line: the first check waits for the row to be visible, not only to exist, because a real browser animates. The difference between the suites is not in how a test reads. It is in what each one runs it on, and what it takes to run 209 of them.

## The results

| Suite | Runs in | Tests | Laptop | CI: test step | CI: whole job | Coverage |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Vitest | jsdom, no browser | 204 of 209 | 8 s | 36 s | 58 s | 94.5 % |
| Vitest Browser Mode | Chromium | 209 | 10 s | 50 s | 1 min 33 s | 97.5 % |
| TWD | Chrome | 209 | 51 s | 57 s | 1 min 24 s | 97.9 % |
| Cypress | Chrome | 209 | 1 min 45 s | 4 min 47 s | 5 min 12 s | 97.7 % |
| Playwright | Chrome | 209 | 1.9 min | 6 min 48 s | 7 min 38 s | 97.7 % |

![CI test step for the 209 tests, median of every run: Vitest 36 s, Vitest Browser Mode 50 s, TWD 57 s, Cypress 4 min 47 s, Playwright 6 min 48 s](/posts/integration-comparison/ci-times.png)

Every CI run was green, without a single flaky test: 13 runs of each of TWD, Cypress and Playwright, 9 of Vitest with jsdom, and 3 so far of Browser Mode, which joined last.

- **Laptop**: an Apple M4 with 10 cores, no coverage, the time each tool reports.
- **CI**: GitHub Actions `ubuntu-latest` (4 cores), coverage on, the median of every green run. The whole job includes install, browser download, lint and the coverage report.
- **Coverage**: Vitest counts 1,408 lines against 1,343 for the other tools, so read it as close, not exact.

## Two groups, and what sets them apart

![What each tool runs the tests on, and how long it takes: TWD and Vitest Browser Mode run in a real browser in about a minute; Vitest runs in jsdom in about the same time; Cypress and Playwright run in a real browser in five to seven minutes](/posts/integration-comparison/where-each-tool-sits.png)

Three suites run in about a minute in CI. Playwright and Cypress take five to seven times longer. What sets the groups apart is mostly one design decision.

Playwright and Cypress start every test from a clean page. Each of the 209 tests loads the app again, boots React again and signs in again. That is exactly what you want for end-to-end tests: no test can leak state into the next one. Across 209 integration tests, it also means 209 app loads.

The other three never reload the page. Both Vitest suites render the app afresh for each test inside one page per file, and spread the files over the cores. TWD runs inside the app that is already loaded: the app boots once and each test renders only what it needs.

The cores explain the rest. On the laptop's 10 cores, Vitest finishes in 8 s in jsdom and 10 s in Browser Mode, against TWD's 51 s. On CI's 4 cores, the gap closes: 36 s and 50 s against 57 s.

![Laptop vs CI for the same 209 tests: Vitest with jsdom 8 s and 36 s, Vitest Browser Mode 10 s and 50 s, TWD 51 s and 57 s](/posts/integration-comparison/laptop-vs-ci.png)

Two more numbers, both from the same repo. CPU seconds for the test step in CI, median of three batches: TWD 84, Vitest 124, Browser Mode 168, Cypress 552, Playwright 766. And one test from the command line with the dev server running, median of 5: Vitest 1.0 s, TWD 1.1 s, Playwright 1.3 s, Browser Mode 1.8 s, Cypress 3.1 s.

## What jsdom cannot run

Five of the 209 cases could not run in jsdom, and are skipped with the reason written in the test: four drag and drop cases on the ticket board, because jsdom has no layout and every element measures 0 × 0, and a PDF rendered with the real pdf.js, which needs a canvas. Faking the layout was an option, and I ruled it out: a test that passes on made-up geometry does not tell you the board works.

All five pass in the four browser suites, Browser Mode included, with no change to the tests.

## What each suite needed beyond its defaults

All five got there with some extra work. How much varied.

- **Playwright**: istanbul coverage through a fixture, drags with `page.mouse` step by step because `locator.dragTo` did not move a dnd-kit card, and generated PDF and Excel files served through `page.route` instead of component mocks.
- **Cypress**: [`@testing-library/cypress`](https://www.npmjs.com/package/@testing-library/cypress) for role queries, [`@cypress/code-coverage`](https://www.npmjs.com/package/@cypress/code-coverage), and `.click('right')` or the keyboard for a few Radix selects, because Cypress's click does not move the pointer.
- **Vitest (jsdom)**: a helper that renders the app's routes in a memory router, since Vitest renders components and does not open URLs, and polyfills for `matchMedia`, `ResizeObserver` and friends.
- **Vitest Browser Mode**: the same helper, plus the app's CSS (without it the board's columns stacked), a desktop viewport, MSW's browser worker, `waitFor` on about 240 visibility checks because dialogs and toasts animate, and Browser Mode's own `userEvent` for Radix selects.
- **TWD**: nothing beyond its own setup. Coverage, Testing Library queries, waiting for a request by name and component mocking are part of [`twd-js`](https://www.npmjs.com/package/twd-js) and [`twd-cli`](https://www.npmjs.com/package/twd-cli). The suite was also written for TWD first, which is part of why.

## Mocks that lie

Mocked tests share one blind spot: a mock can drift from the real API while every test stays green. All five suites here have it.

TWD can check every mock against your OpenAPI spec as part of the run, with [contract testing](https://twd.dev/contract-testing) built into twd-cli. In this repo it caught three mocks that no longer matched the API, present in every port with every test green. Renaming one field of `Order` in the spec, the way a backend change would, gives this:

```text
MOCK ✗ GET /orders (200) — mock "getOrders"
  → response[0].clientName: missing required property "clientName"
  → response[0].customerName: unexpected property "customerName"

Mocks validated: 669 | Errors: 136
Passed: 209 | Failed: 0
```

209 green tests, 136 mocks describing an API that no longer exists, and the run fails. You can build the same check with the other tools by adding an OpenAPI validator to their mock layer; it just does not come with them.

## Watching what a test does

When an agent writes the tests, a green tick is a claim, not evidence. TWD can turn it into evidence: label a pull request `record`, and CI runs the tests the branch changed with `twd-cli run --record` and comments with one clip per test, at a pace a person can follow ([docs](https://twd.dev/recording)). You review what the test did to the app, not only the code the agent wrote. Playwright and Cypress record video too, with one line of config, aimed at debugging failures; TWD's clips are made for reviewing behaviour.

Locally, the same tests run in the sidebar on top of your app. I recorded all 209 from each tool's own UI, on the same laptop, from the click to the last test. One run each, not a benchmark: TWD's sidebar took 1 min 03 s, `cypress open` 2 min 21 s, and Playwright's UI mode 2 min 57 s.

<video controls muted playsinline preload="metadata" poster="/posts/integration-comparison/ui-mode-comparison-poster.jpg" src="/posts/integration-comparison/ui-mode-comparison.mp4" style="width:100%;border-radius:8px"></video>

Vitest's UI lists results but renders no app in jsdom; in Browser Mode it shows the app inside a frame of its own UI.

## Limits of this study

- **One app.** A different app, with heavier pages or more network, could move the numbers.
- **A handful of runs.** Thirteen CI runs for most suites, three for Browser Mode so far, with medians and ranges in the repo.
- **The suite was written for TWD first** and then ported. The ports follow each tool's documented practices, and a pull request that makes any of them faster or more idiomatic is welcome.

## Where each one fits

Every browser suite covered every case with no flaky test. The differences are in what each one is built for, and they are not small.

Playwright and Cypress are built so that every test starts clean and stands on its own. That makes them the tools for end-to-end testing: a few critical flows against a real backend, across browsers. For 209 integration tests, the same design costs five to seven times the CI time of the other three.

Vitest is fast, and Browser Mode keeps most of that speed in a real browser. If you have a jsdom suite, move it to Browser Mode. Just know the app under test is rebuilt by a helper inside Vitest's own page, not the app your dev server serves.

TWD is what I would use to cover an app case by case. The tests run inside the app your dev server already serves, in the same time range as Vitest in CI; the mocks are checked against the API spec; and every test an agent writes can come with a video in the pull request. As a maintainer, of course I recommend it. That is why this post gives you the numbers first.

The full repo, the five suites, the workflows and the raw numbers: [BRIKEV/twd-backoffice-example](https://github.com/BRIKEV/twd-backoffice-example).
