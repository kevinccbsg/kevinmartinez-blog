---
title: 'Playwright vs Cypress vs Vitest vs TWD: 209 Integration Tests, One App'
description: >-
  The same 209 integration tests ported to Playwright, Cypress, Vitest and TWD on one React app: CI times, coverage, setup cost, and where each tool fits.
date: '2026-12-09'
tags:
  - testing
  - twd
  - playwright
  - cypress
  - vitest
cover_image: /posts/integration-comparison/cover.png
---

> **Update (December 2026):** the CI numbers and charts now use every run since this post went out: 13 per browser tool and 9 for Vitest. The order and the conclusions held. A fifth suite has joined the repo since, Vitest Browser Mode, which runs all 209 tests in a real browser and lands next to TWD in CI. It has its own post: [Vitest Browser Mode vs jsdom: 209 Integration Tests in a Real Browser](/posts/vitest-browser-mode-vs-jsdom-integration-tests/).

Cypress is the tool that made me enjoy frontend testing, and it is the reason TWD exists. Playwright is what most teams I work with reach for today. Vitest with Testing Library is how most of them write integration tests. So when I wanted numbers on TWD, I did not want a benchmark built to make it look good. I wanted the same tests, written the way each tool asks, on an app that looks like the ones we actually build.

This is the result: one back office, 209 integration tests, four tools, and every line of it [on GitHub](https://github.com/BRIKEV/twd-backoffice-example).

## What is being compared, and what is not

This is a comparison of **integration tests**: every screen and every case of the app, one test per case, with the API mocked inside the test. It is not an end-to-end comparison.

That distinction matters. End-to-end tests of a few critical flows against a real backend, in several browsers, are where Playwright and Cypress shine, and nothing here argues otherwise. The question here is narrower: when you want every case of a large app covered, how do the four tools behave?

The app is a back office for a small commerce business: orders, customers, invoices, shipments, a ticket board with drag and drop, PDF and Excel previews, roles. React 19, React Router, axios and shadcn, built on Vite+. Nothing clever, on purpose.

The rules were the same for every tool:

- **The same 209 cases in 28 files**, ported one to one, with the same fixture data.
- **The API is mocked with each tool's own mocking**: `page.route` in Playwright, `cy.intercept` in Cypress, [MSW](https://mswjs.io) in Vitest (what Vitest's docs recommend), `twd.mockRequest` in TWD. No json-server, no backend.
- **No retries.** A test passes on its first attempt or it fails.
- **Each tool with its defaults.** Playwright keeps the official template from `npm init playwright`: parallel workers locally, one worker in CI, every test in a fresh browser context, as its [best practices](https://playwright.dev/docs/best-practices#make-tests-as-isolated-as-possible) recommend. Cypress keeps its defaults: one browser, test isolation on. Vitest keeps its defaults: jsdom, test files in parallel across the CPU cores, a fresh render per test. TWD runs every test in one tab, one after another.
- **Headless Chrome for the three browser tools.** Vitest runs in jsdom, with no browser at all.

## One test, four tools

Before the numbers, here is what a test looks like. This one searches orders and checks the URL keeps the term.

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

Vitest:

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

Same case, same shape. Playwright's auto-waiting assertions and Cypress's chained commands read a little shorter than TWD here, and Vitest and TWD share Testing Library's queries, so they look alike. The difference between the tools is not in how a test reads. It is in what each one runs it on, and what it takes to run 209 of them.

## The results

![CI test step for the 209 tests, median of every run: Vitest 36 s, Vitest Browser Mode 50 s, TWD 57 s, Cypress 4 min 47 s, Playwright 6 min 48 s](/posts/integration-comparison/ci-times.png)

| Tool | Runs in | Tests | Local run | CI: test step | CI: whole job | Coverage (lines) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Vitest (defaults) | jsdom, no browser | 204 of 209 | 8 s | 36 s | 58 s | 94.5 % |
| TWD | Chrome | 209 | 51 s | 57 s | 1 min 24 s | 97.9 % |
| Cypress (defaults) | Chrome | 209 | 1 min 45 s | 4 min 47 s | 5 min 12 s | 97.7 % |
| Playwright (template: 5 workers local, 1 in CI) | Chrome | 209 | 1.9 min | 6 min 48 s | 7 min 38 s | 97.7 % |

The three browser suites pass 209 of 209, and Vitest 204, with no retries. Every CI run was green: 13 runs of each browser tool and 9 of Vitest, without a single flaky test.

How the numbers were taken:

- **Local**: an Apple M4 with 10 cores, without coverage, the time each tool reports, median of three runs. Playwright reports minutes with one decimal, so its local time stays as 1.9 min.
- **CI**: GitHub Actions `ubuntu-latest` (4 cores) with coverage on, the median of every run since the suites were complete. The whole job includes install, browser download, lint and the coverage report.
- **Variation**: shared runners move a lot. The test step ranged from 28 to 44 s for Vitest, 51 to 68 s for TWD, 3 min 41 s to 5 min 29 s for Cypress and 4 min 43 s to 7 min 28 s for Playwright. The order held in every run.

## Two groups, and one tool in the middle

![What each tool runs the tests on, and how long it takes: TWD and Vitest Browser Mode run in a real browser in about a minute; Vitest runs in jsdom in about the same time; Cypress and Playwright run in a real browser in five to seven minutes](/posts/integration-comparison/where-each-tool-sits.png)

The numbers split into two groups. Vitest and TWD run the suite in about a minute in CI (so does Vitest Browser Mode, added later). Playwright and Cypress take five to seven times longer. What sets the groups apart is mostly one design decision on each side.

Playwright and Cypress start every test from a clean page. Each of the 209 tests loads the app again, boots React again and signs in again. That is exactly what you want for end-to-end tests: no test can leak state into the next one, and a failure is always about that test. Across 209 integration tests, it also means 209 app loads.

Vitest is the fastest because jsdom paints nothing. There is no layout, no canvas and nothing to load, and the test files run in parallel on every core. Locally, on 10 cores, that is 8 s against TWD's 51 s; on CI's 4 cores the gap shrinks to 36 s against 57 s. The more cores, the more Vitest gains.

TWD sits in the middle. Like Playwright and Cypress, every case runs in a real browser, and you can watch it and replay it from the sidebar on top of your app. Like Vitest, it runs in the one-minute group, because it runs inside the app that is already loaded: tests run one after another in the same tab, so the app boots once and each test only renders what it needs.

![TWD running the suite: the sidebar on the right counts the passed tests while the tests drive the real app on the left](/posts/integration-comparison/twd-sidebar-running.png)

Playwright can also shard the suite across several CI machines to cut the wall time. That works well. It also multiplies the runner minutes you pay for, while TWD runs in under a minute on one machine.

## What jsdom cannot run

Five of the 209 cases could not be ported to Vitest, and are skipped with the reason written in the test:

- **Four drag and drop cases on the ticket board.** jsdom has no layout, so every `getBoundingClientRect` returns 0 × 0. [dnd-kit](https://dndkit.com) never finds a column under the dragged card and drops it outside the board. With the keyboard, every column sits at `left: 0`, so the arrow keys do not move the card either.
- **The PDF rendered with the real pdf.js.** It needs a canvas and a worker, and jsdom has neither. The other PDF cases mock the viewer, as the TWD tests do, and pass.

Faking the layout to get the drags through was an option, and I ruled it out: a test that passes on made-up geometry does not tell you the board works. The coverage reflects it: 94.5 % of lines for Vitest, and the lines it misses are the PDF viewer and the board's drag and drop.

## What each tool needed beyond its defaults

All four got there with some extra work. How much varied.

**Playwright** needed:

- **Coverage**: Playwright has no istanbul coverage built in. The app is served instrumented, and an automatic fixture saves `window.__coverage__` after each test.
- **Network mocks instead of component and module mocks**: the document tests swap the PDF viewer and stub the spreadsheet reader in TWD. In Playwright they serve generated PDF and Excel files through `page.route` instead and run the real libraries. Fine, just more setup.
- **Drag and drop**: `locator.dragTo` did not move a dnd-kit card, so the drags use `page.mouse` step by step.
- **Waiting for a request by name**: the mock helper records the requests it answered and tests poll them with `expect.poll`.

**Cypress** needed:

- **Role and label queries**: [`@testing-library/cypress`](https://www.npmjs.com/package/@testing-library/cypress), instead of adding `data-cy` attributes to the app.
- **Starting the app**: [`start-server-and-test`](https://www.npmjs.com/package/start-server-and-test), as the Cypress docs suggest.
- **Coverage**: the official [`@cypress/code-coverage`](https://www.npmjs.com/package/@cypress/code-coverage) plugin.
- **Radix selects**: a few options are picked with `.click('right')` or the keyboard, because Cypress's click does not move the pointer and Radix ignores a click that ends where the list opened.
- **Drag and drop**: `.trigger()` with pointer events at real coordinates.

**Vitest** needed:

- **A way to render the whole app**: Vitest renders components, it does not open URLs. The router now exports its routes, and a small helper renders them in a memory router with the app's providers. Each test renders once, so a test that needs a second page gets there by clicking.
- **jsdom polyfills**: `matchMedia` for the toasts, and `hasPointerCapture`, `scrollIntoView` and `ResizeObserver` for Radix. With them, Radix selects work with a plain click, with no trick at all.
- **Waiting for toasts**: jsdom applies Sonner's CSS, and a toast starts at opacity 0, so toast checks wait until it is visible.

Vitest also did something the browser tools could not: `vi.mock` and `vi.spyOn` replace the PDF viewer and the spreadsheet reader natively, as TWD does. And with Vite+, Vitest is already in the toolchain, so there was no runner to install and no browser to download.

**TWD** needed nothing beyond its own setup: coverage, Testing Library queries, waiting for a request by name, component and module mocking are part of [`twd-js`](https://www.npmjs.com/package/twd-js) and [`twd-cli`](https://www.npmjs.com/package/twd-cli).

None of that extra work is exotic. It is each tool's own way of doing things. It does add up, and it is worth knowing about before you pick a tool to cover a whole app.

## Limits of this study

- **One app.** A different app, with heavier pages or more network, could move the numbers.
- **A handful of runs.** Thirteen CI runs per browser tool and nine of Vitest, with medians and ranges published.
- **The suite was written for TWD first** and then ported. The ports follow each tool's documented practices, and they are in the repo for anyone to review or improve. A pull request that makes any of the other suites faster or more idiomatic is welcome.

## Where each one fits

None of the four tools lost here. The three browser tools covered every case of the app, with the same coverage and no flaky test, and Vitest covered every case that does not need a real browser, faster than any of them. What changes is what each one is built for.

Playwright and Cypress are built so that every test starts clean and stands on its own. That is what makes them so good at end-to-end testing: a few critical flows against a real backend, across browsers, with debugging tools that are hard to beat. Cypress showed a lot of us that frontend testing could be enjoyable, and Playwright made cross-browser testing something any team can run in CI.

Vitest is built for speed on logic and components, and it is excellent at it. When the browser itself does not matter, nothing here runs faster.

TWD is built for one job: covering an app case by case, with its API mocked, while you develop, in a real browser you can watch. And this is the part of the results I keep coming back to. The 209 tests that run in under a minute in CI are the same tests you open in the sidebar, on top of your app, and watch run in Chrome: the form fills in, the dialog opens, the toast shows up, the board moves the card. Any one of them, any time, on the real app. You get the time of the one-minute group and the real browser of the five-minute group, in the same suite.

Running inside the app that is already loaded is what makes that possible, and it is also why its tests have to take care of their own state.

They do not compete for the same spot. Vitest for the logic, a large TWD suite for every case of the app, and a small Playwright or Cypress suite for the flows that must work end to end plays to the strengths of each.

The full repo, the four test suites, the workflows and the raw numbers: [BRIKEV/twd-backoffice-example](https://github.com/BRIKEV/twd-backoffice-example).

If you want the hands-on side of two of these pairings, I also wrote [Playwright vs TWD: a frontend developer's honest comparison](/posts/playwright-vs-twd-a-frontend-developers-honest-comparison) and [Vitest Browser Mode and TWD, side by side](/posts/in-browser-testing-vitest-browser-mode-and-twd-side-by-side).
