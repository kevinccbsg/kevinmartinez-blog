---
title: Storybook is for components. What do you use for your whole app?
description: >-
  Storybook is great for isolated components, less so for full pages with routing, roles and API failures. Your in-browser tests can be the stories of your whole app.
date: '2026-12-22'
tags:
  - storybook
  - testing
  - twd
  - vite
  - webdev
cover_image: /posts/storybook/storybook-cover.png
---

You have a clean Storybook setup for your design system. Every `Button`, `Badge`, and `Modal` variant is documented and easy to inspect. Then a teammate asks for stories of the order detail page: empty notes, a `404` when the order is missing, a `500` from the server, and the read-only view for a Finance user who cannot edit or delete drafts.

Five decorators, a mocked router, and a fake auth context later, the story still breaks whenever the real app changes a provider.

Storybook is not broken. You just asked a component workbench to simulate a whole application.

## Keep Storybook for components

Storybook earns its keep when a piece of UI is driven by props and local state. Design-system primitives, form controls, cards, and modals belong there. Isolation is the entire point: designers and engineers can review states, focus rings, and long copy without booting a router, a session layer, or an API.

Once you move up to full pages and user flows, isolation stops helping and starts getting in the way.

## Why full pages hurt inside Storybook

A full page is not a big component. It depends on routing, URL parameters, authentication, role guards, shared state, and network requests that trigger other requests.

To preview full-page states in Storybook, you end up rebuilding your app's bootstrap code inside decorators and wrapper providers. An addon like [MSW Storybook Addon](https://github.com/mswjs/msw-storybook-addon) can mock the requests, but the router, the session and the providers around the page are still yours to rebuild. That creates two costs:

- **Maintenance drift:** Change a route guard, session hook, or provider in `src/`, and your parallel stories silently break or stop matching production.
- **Duplicate effort:** Stories can run as tests too, but they test the page inside the wrapper. The real route, guard and providers still need their own integration tests in CI.

## Your tests are the stories of your app

[TWD (Test While Developing)](https://twd.dev) takes the opposite approach. Instead of mounting pages inside a separate catalog server, [twd-js](https://www.npmjs.com/package/twd-js) adds a test sidebar directly inside your running Vite dev server. Your tests drive your real routes, real providers, and real state while a built-in Service Worker mocks only the HTTP boundary.

The rule is simple: **test what you own, mock what you don't.**

Because the tests run inside your actual browser tab, they are not just green/red CI checks. Clicking play on any test in the sidebar puts your real app straight into that exact state (a `404`, a `500`, an empty list, or a restricted role view) so you can inspect it in DevTools and work on it without touching a backend. A story shows a component in a state. A test shows your app in one, and it also checks it. TWD is MIT-licensed and works with React, Vue, Angular, Solid and other frontends that render in the browser.

## Real full-page states without Storybook

<video src="/posts/storybook/order-states.mp4" poster="/posts/storybook/order-states-poster.jpg" controls muted loop playsinline preload="none" aria-label="Three order detail tests played from the TWD sidebar: the order opens with no notes, then as not found, then with a could not load the order error."></video>

In [BRIKEV/twd-backoffice-example](https://github.com/BRIKEV/twd-backoffice-example), a React and React Router commerce back office with 209 tests across 28 files, every screen state lives as a normal TWD test.

Here are three cases from `src/features/orders/tests/order-detail.twd.test.ts` covering an empty notes list, a `404`, and a `500`:

```ts
it('should say when an order has no notes', async () => {
  await openOrder(draftOrder, [])
  await twd.waitForRequest('getNotes')

  twd.should(await screenDom.findByText('No notes yet.'), 'be.visible')
})

it('should say the order does not exist when the server answers 404', async () => {
  await mockOrder(draftOrder, 404)
  await twd.visit('/orders/1001')
  await twd.waitForRequest('getOrder')

  twd.should(await screenDom.findByRole('heading', { name: 'Order not found' }), 'be.visible')
  twd.should(await screenDom.findByRole('link', { name: 'Back to orders' }), 'be.visible')
})

it('should show an error for any other failure', async () => {
  await mockOrder(draftOrder, 500)
  await twd.visit('/orders/1001')
  await twd.waitForRequest('getOrder')

  twd.should(await screenDom.findByRole('alert'), 'contain.text', 'Could not load the order')
})
```

`mockOrder` is a thin wrapper around `twd.mockRequest('getOrder', { method: 'GET', url: '/api/orders/1001', status })`. Nothing inside React Router, axios, or the page component is stubbed. When you want to tweak the `404` layout or the `500` alert banner, you run that single test from the sidebar and your browser lands right on `/orders/1001` in that failure state.

## Roles, permissions, and multi-step flows

<video src="/posts/storybook/roles-and-refund.mp4" poster="/posts/storybook/roles-and-refund-poster.jpg" controls muted loop playsinline preload="none" aria-label="Tests played from the TWD sidebar: a Support user has no access to invoices, a Finance user sees an order without action buttons, and a rejected refund keeps the typed values."></video>

The gap between Storybook and real-app testing gets even wider once auth and multi-step forms enter the picture.

In `src/features/auth/tests/roles.twd.test.ts`, switching roles is just mocking `GET /api/me` through a `signInAs` helper and visiting the real route:

```ts
it('should not open a page outside the areas of the role', async () => {
  await signInAs(users.support)
  await mockInvoices([])

  await twd.visit('/invoices')

  twd.should(
    await screenDom.findByRole('heading', { name: "You don't have access to this page" }),
    'be.visible',
  )
  twd.should(await screenDom.findByText(/Your role \(Support\) cannot open it/), 'be.visible')
  expect(twd.getRequestCount('getInvoices')).to.equal(0)
})

it('should let finance read orders without creating, changing or deleting them', async () => {
  await signInAs(users.finance)
  await mockOrders([draftOrder])
  await twd.visit('/orders')

  twd.should(await screenDom.findByRole('row', { name: /ORD-1001/ }), 'be.visible')
  expect(screenDom.queryByRole('link', { name: 'New order' })).to.equal(null)

  twd.should(await openDraft(), 'be.visible')
  expect(screenDom.queryByRole('button', { name: 'Submit order' })).to.equal(null)
  expect(screenDom.queryByRole('link', { name: 'Edit' })).to.equal(null)
  expect(screenDom.queryByRole('button', { name: 'Cancel order' })).to.equal(null)
  expect(screenDom.queryByRole('button', { name: 'Delete' })).to.equal(null)
})
```

The same pattern handles form failures mid-flow. In `src/features/refunds/tests/new-refund.twd.test.ts`, the test fills out the refund form, mocks `POST /api/refunds` with status `500`, submits, and verifies the error message appears without clearing what the user typed:

```ts
it('should keep what the user typed when the server rejects the refund', async () => {
  await openForm()
  await twd.mockRequest('createRefund', {
    method: 'POST',
    url: '/api/refunds',
    response: { message: 'boom' },
    status: 500,
  })

  await chooseOrder(/ORD-1010/)
  await userEvent.type(await screenDom.findByLabelText('Amount'), '10')
  await userEvent.type(await screenDom.findByLabelText('Reason'), 'Late delivery')
  await userEvent.click(await screenDom.findByRole('button', { name: 'Request refund' }))
  await twd.waitForRequest('createRefund')

  twd.should(await screenDom.findByText('Could not request the refund'), 'be.visible')
  await twd.url().should('contain.url', '/refunds/new')
  twd.should(await screenDom.findByLabelText('Reason'), 'have.value', 'Late delivery')
})
```

Every part of the real app participates: the route guard checks the role, `getInvoices` is confirmed never to fire, and the form preserves its input state on a `500`. In CI, [twd-cli](https://www.npmjs.com/package/twd-cli) runs the exact same 209 tests headlessly with `npx twd-cli run`.

## Storybook vs. TWD: where each one fits

You do not have to pick one and delete the other. They cover adjacent layers:

| | Storybook | TWD |
| --- | --- | --- |
| **Best for** | Isolated UI components and design systems | Full pages, roles, and multi-step flows |
| **Runtime** | Separate catalog server | Sidebar inside your Vite dev server |
| **Routing and global state** | Rebuilt in decorators and wrappers | Your real router, providers, and stores |
| **Empty, 404, and 500 states** | One story per state, requests mocked with an addon | `twd.mockRequest` via Service Worker |
| **Visual inspection** | Component workbench | Click play in the sidebar to jump to any state |
| **CI** | Stories run as tests with the Vitest addon | Same tests run headlessly with `twd-cli` |

Keep Storybook for the reusable primitives your whole org shares. Use TWD for everything that happens once those components are wired into real routes, permissions, and API calls. (If you also want occasional isolated component tests without running Storybook, TWD supports [Testing Library `render()` in the same browser session](https://twd.dev/component-testing).)

## Try it on a real app

You can browse the full 209-test back-office suite in [BRIKEV/twd-backoffice-example](https://github.com/BRIKEV/twd-backoffice-example), try the interactive browser demo at [try.twd.dev](https://try.twd.dev), or set up TWD in your Vite app from the [Getting Started guide](https://twd.dev/getting-started).
