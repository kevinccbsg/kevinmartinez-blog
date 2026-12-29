---
title: Testing VanJS, a 1 kB framework, without adding more tooling than app
description: >-
  VanJS has no JSX, no compiler and no router. Its tests can be just as small. One Vite plugin, normal queries on plain DOM, a router that fits in one file, and video of each test in the PR.
date: '2026-12-29'
tags:
  - vanjs
  - twd
  - javascript
  - testing
  - webdev
cover_image: /posts/vanjs/vanjs-cover.png
---

[VanJS](https://vanjs.org/) is a reactive UI framework that weighs 1.0 kB. No JSX, no build step, no dependencies. You write functions that return DOM elements, and that is almost all there is.

If you choose something that small, you probably don't want a big testing setup next to it. The todo app in this article, with its styles aside, is 4 kB of gzipped JavaScript, framework included.

So I tried it with [TWD](https://twd.dev), the tool I build, which runs your tests in the browser, next to your app. And since the framework is called Van, the app is a road trip.

<video src="/posts/vanjs/vanjs-twd-sidebar.mp4" poster="/posts/vanjs/vanjs-twd-sidebar-poster.jpg" controls muted loop playsinline preload="none" aria-label="The TWD sidebar plays a test in a VanJS app: a van drives to its last stop as todos are completed, and then all the tests run"></video>

Every todo is a stop. The sun goes down as the van moves, and at the last stop there are fireworks.

## Setup

VanJS needs no plugin, so TWD's is the only one:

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

That is everything. Since [version 1.19.0](https://github.com/BRIKEV/twd/releases/tag/v1.19.0) of [twd-js](https://www.npmjs.com/package/twd-js), the plugin also serves the service worker that mocks the requests, so there is no file to copy into `public/`. It only runs in the dev server: your 4 kB stay at 4 kB.

VanJS also works from a script tag, with no bundler. TWD does too, with [a CDN setup](https://twd.dev/frameworks#vanilla-js-cdn-no-bundler). There you still copy the worker yourself.

## Plain DOM, plain queries

VanJS creates normal elements, so normal [Testing Library](https://testing-library.com/docs/queries/about/) queries find them. There is no adapter in between:

```ts
await twd.visit("/todos");
await screenDom.findByText("1 of 3 stops visited");

await userEvent.click(await screenDom.findByRole("checkbox", { name: "Complete Fill the tank" }));

const rule = await twd.waitForRequest("completeFill");
expect(rule.request).to.deep.equal({ done: true });
await screenDom.findByRole("img", { name: "Fill the tank: visited" });
await screenDom.findByText("2 of 3 stops visited");
```

The requests are mocked before the visit, so there is no backend to start.

## A router in one file

VanJS has no router, and for three pages I didn't want to install one. A state with the current path and the History API are enough. This is the part that makes it testable:

```ts
window.addEventListener('popstate', () => {
  show(normalize(window.location.pathname))
})
```

`twd.visit()` changes the URL and sends a `popstate` event, the same one as the back button. So if the back button works in your app, `twd.visit()` should work too.

The router also creates the view again on every visit, even to the same path. The state lives inside the view, so each test starts clean and there is nothing to reset.

## Give the van its own state

The one thing that took some thought was the animation. In VanJS, a binding that returns an element creates a new one every time its state changes. If the van were inside one of those, it would jump to the next stop instead of driving there.

So each todo has its own `done` state, and the scene binds only an attribute:

```ts
section(
  { class: 'trip', style: () => `--progress: ${progress.val}` },
  // the road, the sun and the van are created once
)
```

The elements stay, one number changes, and CSS animates the rest: the van, its wheels, the sun and the sky.

It helps the tests too. The checkbox you click is still the same element after the update, so you can check it without finding it again.

## In CI, and on video

[twd-cli](https://www.npmjs.com/package/twd-cli) runs the same tests headlessly, collects coverage and checks the mocks against the OpenAPI spec of the API. In [this pull request](https://github.com/BRIKEV/twd-vanjs-example/pull/1), the 8 tests took 1.6 seconds.

With the `record` label, CI also records one video for each new test, so the reviewer can watch the trip before reading the code:

<video src="/posts/vanjs/vanjs-pr-recording.mp4" poster="/posts/vanjs/vanjs-pr-recording-poster.jpg" controls muted loop playsinline preload="none" aria-label="CI recording of a TWD test in the VanJS app: the van reaches the last stop at sunset and fireworks appear"></video>

## Try it

```sh
git clone -b feat/road-trip https://github.com/BRIKEV/twd-vanjs-example
cd twd-vanjs-example
npm install
npm run dev
```

Open http://localhost:5173 and press Run All. The [README](https://github.com/BRIKEV/twd-vanjs-example#readme) is a short tutorial with contract testing, coverage, video and CI.

Thanks to Tao Xin and the VanJS community. It is hard to add complexity to something this small, and that is a very good quality to test.
