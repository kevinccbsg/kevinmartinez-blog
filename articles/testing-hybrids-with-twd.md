---
title: Testing Hybrids web components through the Shadow DOM
description: >-
  Every Hybrids component renders in its own Shadow DOM, and most queries stop there. Two small helpers are enough to test a whole Hybrids app in the real browser, and one of them works for any web component.
date: '2026-12-29'
tags:
  - hybrids
  - twd
  - webcomponents
  - testing
  - javascript
cover_image: /posts/hybrids/hybrids-cover.png
---

A query like `findByRole("button")` does not look inside a Shadow DOM. In an app made of web components, that is where everything is.

[Hybrids](https://hybrids.js.org/) is a good place to see it. You define components with plain objects and pure functions, and what you get are real custom elements. In this app the root, each view and the components inside them all have their own shadow root.

I build [TWD](https://twd.dev), a tool that runs your tests in the browser, next to your app. I wanted to know how much work it takes to test a complete Hybrids app with it. It was two small helpers.

<video src="/posts/hybrids/hybrids-twd-sidebar.mp4" poster="/posts/hybrids/hybrids-twd-sidebar-poster.jpg" controls muted loop playsinline preload="none" aria-label="The TWD sidebar plays a test in a Hybrids app: flowers bloom as todos are completed, and then all the tests run"></video>

Every flower is a todo. Complete it and it blooms. The app is real, the Shadow DOM is real, and only the API is mocked.

## Setup

Hybrids is plain ES modules and needs no plugin of its own. So this is the whole Vite config you need:

```sh
npm install --save-dev twd-js
```

```ts
import { defineConfig } from 'vite'
import { twd } from 'twd-js/vite-plugin'

export default defineConfig({
  plugins: [twd({ testFilePattern: '/**/*.twd.test.ts' })],
})
```

Since [version 1.19.0](https://github.com/BRIKEV/twd/releases/tag/v1.19.0) of [twd-js](https://www.npmjs.com/package/twd-js), the plugin also serves the service worker that mocks the requests. There is no file to copy into `public/`, and none of this is in your production build.

## Helper 1: go inside the shadow root

[Testing Library](https://testing-library.com/docs/queries/about/) has `within`, which runs its queries inside one element. A shadow root works too. The helper walks down the tags you give it and returns the queries for the last one:

```ts
import { twd, within } from "twd-js";

export async function viewScreen(...tags: string[]) {
  const shadowRoot = await twd.waitFor(() => {
    let root = document.querySelector("twd-app")?.shadowRoot;
    for (const tag of tags) {
      root = root?.querySelector(tag)?.shadowRoot;
      if (!root) throw new Error(`<${tag}> is not rendered yet`);
    }
    return root;
  });
  return within(shadowRoot as unknown as HTMLElement);
}
```

The `waitFor` matters: the view may not be there yet when the test asks for it.

This one is not about Hybrids. Change `twd-app` for your root element and it works with any web components that use open shadow roots.

## Helper 2: navigate like a user

In most apps a TWD test opens a page with `twd.visit("/todos")`. The Hybrids router keeps its stack of views in `history.state`, and `twd.visit()` replaces that state, so the router does not change the view.

Instead of working around the router, the tests use it: `visitByLink("/todos")` finds the link in the navigation and clicks it.

The router also keeps views in memory. If you are already on the todos page, clicking its link does not load the data again. So each test goes to Home first, and then to Todos.

## What a test looks like

With both helpers, the rest is normal:

```ts
await visitByLink("/");
await visitByLink("/todos");
const page = await viewScreen("todos-view");
const garden = await viewScreen("todos-view", "todo-garden");
await garden.findByRole("img", { name: "Plant the seeds: growing" });

// The API will return the seeds as done from now on
await mockTodos([soil, { ...seeds, done: true }, water]);
await userEvent.click(await page.findByRole("checkbox", { name: "Complete Plant the seeds" }));

const rule = await twd.waitForRequest("completeSeeds");
expect(rule.request).to.deep.equal({ done: true });
await garden.findByRole("img", { name: "Plant the seeds: in bloom" });
```

The click happens in one shadow root and the flower opens in another. Between them there is a request, the Hybrids store and a new list of todos. The test covers all of it without knowing any of it.

The store needs no reset between tests either. Its model uses `cache: false`, so the list loads again each time the view opens.

## In CI, and on video

[twd-cli](https://www.npmjs.com/package/twd-cli) runs the same tests headlessly, collects coverage and checks the mocks against the OpenAPI spec of the API. In [this pull request](https://github.com/BRIKEV/twd-hybrids-example/pull/1), the 8 tests took 1.5 seconds.

That PR adds the garden. It has the `record` label, so CI also recorded one video for each new test. This is what a reviewer sees:

<video src="/posts/hybrids/hybrids-pr-recording.mp4" poster="/posts/hybrids/hybrids-pr-recording-poster.jpg" controls muted loop playsinline preload="none" aria-label="CI recording of a TWD test in the Hybrids app: the last todos are completed and the whole garden is in full bloom"></video>

## Try it

```sh
git clone -b feat/hybrid-garden https://github.com/BRIKEV/twd-hybrids-example
cd twd-hybrids-example
npm install
npm run dev
```

Open http://localhost:5173 and press Run All. Both helpers are in [`support.ts`](https://github.com/BRIKEV/twd-hybrids-example/blob/main/src/twd-tests/support.ts), and the [README](https://github.com/BRIKEV/twd-hybrids-example#readme) is a short tutorial with contract testing, coverage, video and CI.

Thanks to Dominik Lubański and the Hybrids contributors. Web components have a reputation for being hard to test. In a real browser, with two helpers, they are not.
