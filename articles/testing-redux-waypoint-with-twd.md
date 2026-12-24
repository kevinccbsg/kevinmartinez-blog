---
title: Testing Redux Waypoint with every scenario one click away
description: >-
  Redux Waypoint keeps loaders and actions explicit, and that makes it easy to test. 19 browser tests against the real server, with no request mocks, video in the PR, and the same tests on a real database.
date: '2026-12-24'
tags:
  - redux
  - react
  - testing
  - twd
  - ssr
cover_image: /posts/redux-waypoint/redux-waypoint-cover.png
---

On December 21 the Redux team [announced Redux Waypoint](https://waypoint.reduxjs.org/blog/introducing-redux-waypoint), a full-stack React framework built on Redux. What I liked first was not the Redux part. It was the loaders and actions.

If you have used React Router, it will feel familiar. A route exports a `loader` that reads data on the server, `actions` that change it, and a component that receives the result. You open one file and you know what the page does.

With other SSR setups I often lose track of what runs where, and I end up testing everything from the outside with Playwright. Here the pieces were so clear that I asked myself: why not try [TWD](https://twd.dev), the testing tool I build?

When a tool is well designed, adding tests is easy. This was one of those cases.

## Your app, with every scenario one click away

What I want from TWD is a development experience: your app running, with all its scenarios next to it as deterministic tests that you can replay.

<video src="/posts/redux-waypoint/scenarios.mp4" poster="/posts/redux-waypoint/scenarios-poster.jpg" controls muted loop playsinline preload="none" aria-label="Three tests played from the TWD sidebar in a Redux Waypoint store: an order that does not exist, a cart that reaches the available stock, and a shipping form with errors"></video>

This is the store from the official Waypoint tutorial. Click a test and the app goes to that state and stays there: an order that does not exist, a cart with no more stock, a shipping form with errors. You can open DevTools and keep working from that point.

It is a bit like a Storybook for your whole app, except that every story is a test, on the real page, with the real server behind it.

Here is the cart one:

```ts
it('stops at the available stock', async () => {
  await addToCart('eddy-flask')
  await visit('/cart')

  await click('button', 'Increase Eddy Trail Flask')
  twd.should(await screenDom.findByText(/Use a whole number within available stock/), 'be.visible')
  twd.should(await screenDom.findByRole('link', { name: 'Cart (1)' }), 'be.visible')
})
```

That click runs a real action. The server checks the stock, rejects the change, and the page shows why.

## The same tests in CI, and on video in the PR

[twd-cli](https://www.npmjs.com/package/twd-cli) runs the same tests headlessly. In [this GitHub Actions run](https://github.com/BRIKEV/twd-redux-waypoint/actions/runs/51380755992), the 19 tests took 14.5 seconds, and the whole job, with install, type check and build, took under a minute.

Add the `record` label to a pull request and CI also records one video for each test the branch added, then comments the link. [This PR](https://github.com/BRIKEV/twd-redux-waypoint/pull/1) added 13 tests and got 13 clips. This is one of them:

<video src="/posts/redux-waypoint/pr-recording.mp4" poster="/posts/redux-waypoint/pr-recording-poster.jpg" controls muted loop playsinline preload="none" aria-label="CI recording of the checkout test: the form shows its errors and keeps what the customer typed"></video>

With the number of PRs we generate today, this has become essential for me. I can see what a change does before I read the diff.

## What it needed

Very little, and the credit goes to how well Redux Waypoint is designed. Navigation goes through one router, a middleware can answer a request before any page does, and the Redux store has one clear place to live. Each thing a test needs already had an obvious place to connect.

So the setup is short: the [twd-js](https://www.npmjs.com/package/twd-js) Vite plugin, a small component in the root layout that loads the sidebar in development, and two helpers.

**`visit()`** navigates with Waypoint's own router, through its `useNavigate` hook. The default `twd.visit()` makes Waypoint reload the document, and a reload stops the test run.

**`reset()`** makes the tests independent. It calls a development-only endpoint, which is just a Waypoint middleware, to clear the server state. Then it dispatches an action to empty the Redux store:

```ts
export async function reset() {
  const response = await fetch('/__test/reset', { method: 'POST' })
  if (response.status !== 204) throw new Error(`Reset failed with status ${response.status}.`)
  app().clearStore()
}
```

With `beforeEach(reset)`, the order of the tests doesn't matter, and you can run any of them as many times as you want.

There are no request mocks. The whole app runs: middleware, loaders, actions, sessions and the store.

## Coverage for the browser and the server

In development, Vite runs the loaders and actions in its own process, so we can count that code too. A small plugin in the repo does it, and one report adds up both sides:

| Counted code | Lines covered |
| --- | --- |
| Browser only | 42.16% |
| Browser and server | 95.77% |

These are the same 19 tests. More than half of the code they run was invisible when we only counted the browser. The full table is in the summary of [the same run](https://github.com/BRIKEV/twd-redux-waypoint/actions/runs/51380755992).

## Memory, from the same tests

TWD runs every test in the same tab, so a memory leak piles up instead of disappearing with each page load. `twd-cli run --memory` (in beta) measures what the browser still holds after a forced garbage collection.

19 tests are few to see a trend, so I ran the suite six times in a row in one tab:

```
Passed: 114 | Failed: 0 | Skipped: 0

Memory: ✓ stable
  At start              20.3 MB
  Highest sampled       38.5 MB
  At end (after GC)     26.0 MB  +5.7 MB
```

Most of that increase comes from loading the app's screens in the first round. The next 95 tests, with their navigations, actions and full checkouts, added less than 2 MB.

To check that the measurement works, I planted a leak in the product page: a `resize` listener that is never removed. All 114 tests still passed, but the report changed to `retained memory growing`, with 77.2 MB more at the end.

So I found no sign of a leak in these flows, in the app or in Waypoint's router. This covers the browser only, not the server's memory.

## And with a real database?

The tutorial keeps its data in memory, so this was the obvious question. I moved the catalog, the sessions and the orders to SQLite in [a separate branch](https://github.com/BRIKEV/twd-redux-waypoint/pull/2). There, placing an order takes the items out of stock, so the tests change shared data.

**No test changed. No route or component changed either.** Only the server files that store data did, and `reset()` now restores the seed data before each test.

| 19 tests in CI | In memory | SQLite |
| --- | --- | --- |
| Test time | 14.5 s | 14.2 s |

SQLite runs inside the server process, so a database across the network will add some time.

## Before you copy this

- **Waypoint is at 0.9.** `visit()` depends on how its router works today, so a new version may need a change there.
- **The coverage plugin is the most delicate part.** I have only tried it with this app.
- **External services still need a plan.** TWD mocks requests that leave the browser. If a loader calls a payment API, you have to fake it on the server.
- **This is not a promise for every server-first framework.** TWD doesn't target React Server Components in the Next.js App Router. It works here because Waypoint gives you a clear way to navigate and to reset the app from a test.

## Try it

```sh
git clone -b cover-remaining-scenarios https://github.com/BRIKEV/twd-redux-waypoint
cd twd-redux-waypoint
pnpm install
pnpm dev
```

Open http://localhost:5190 and click any test in the sidebar. That branch has the 19 tests, and `sqlite-database` has the version with a database. The [README](https://github.com/BRIKEV/twd-redux-waypoint#readme) explains how to add it to your own Waypoint app.

Congratulations to Tim Dorr and everyone behind Waypoint. Explicit loaders and actions are good for the people who write the app, and it turns out they are just as good for its tests.
