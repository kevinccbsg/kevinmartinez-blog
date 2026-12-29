---
title: Testing a Gea app through the page, not the compiler
description: >-
  Gea compiles your JSX into direct DOM updates. The tests run in the real browser and only see the page, so they read like the tests of any other app. One Vite plugin, a store you reset in one line, and video in the PR.
date: '2026-12-29'
tags:
  - gea
  - twd
  - javascript
  - testing
  - webdev
cover_image: /posts/gea/gea-cover.png
---

[Gea](https://geajs.com/) has one idea that I like a lot: JavaScript is enough. Stores are classes, computed values are getters, and components return JSX. There are no hooks and no signals. A compiler works out which DOM nodes depend on which state and writes the updates for you.

That raises a question when you want to test it. If the code that runs is not the code you wrote, what do you test?

My answer is the page. I build [TWD](https://twd.dev), a tool that runs your tests in the browser, next to your app, so I tried it with a small Gea todo app.

<video src="/posts/gea/gea-twd-sidebar.mp4" poster="/posts/gea/gea-twd-sidebar-poster.jpg" controls muted loop playsinline preload="none" aria-label="The TWD sidebar plays a test in a Gea app: todos are completed, a rocket flies to a planet, and then all the tests run"></video>

Those are real tests on the real app. No backend is running: TWD mocks every request.

## The setup is one plugin

```sh
npm install --save-dev twd-js
```

Gea already uses Vite, so [twd-js](https://www.npmjs.com/package/twd-js) goes next to its plugin:

```ts
import { defineConfig } from 'vite'
import { geaPlugin } from '@geajs/vite-plugin'
import { twd } from 'twd-js/vite-plugin'

export default defineConfig({
  plugins: [
    geaPlugin(),
    twd({ testFilePattern: '/**/*.twd.test.ts' }),
  ],
})
```

Run `npm run dev` and the sidebar is there. The plugin only works in the dev server, so nothing reaches your production build. Since [version 1.19.0](https://github.com/BRIKEV/twd/releases/tag/v1.19.0) it also serves the service worker that mocks the requests, so there is no file to copy into `public/`.

## The test never mentions Gea

Here is the core of the test in the video:

```ts
await twd.mockRequest("completeCourse", {
  method: "PATCH",
  url: "/api/todos/2",
  response: { ...course, done: true },
  status: 200,
});
await twd.visit("/todos");

await userEvent.click(await screenDom.findByRole("checkbox", { name: "Complete Plot the course" }));

const rule = await twd.waitForRequest("completeCourse");
expect(rule.request).to.deep.equal({ done: true });
await screenDom.findByText("2 of 3 todos complete");
```

It finds things by role and text, with [Testing Library](https://testing-library.com/docs/queries/about/) queries, and clicks like a person. It would read the same in React or Vue. Gea's router also works with `twd.visit()` as it is.

## The store resets in one line

There is one thing to know. `twd.visit()` does not reload the page, and a Gea store is a single object shared by the whole app. What one test leaves there, the next one finds.

In Gea the fix is short, because a store is an ordinary object and you change it by assigning to it:

```ts
import todoStore from "../todo-store";

beforeEach(() => {
  twd.clearRequestMockRules();
  Object.assign(todoStore, { todos: [], filter: "all", error: "", title: "", description: "", date: "" });
});
```

No provider to wrap and no test version of the store. You import the one your app uses.

## The one place the compiler showed up

Everything passed on my machine, and then one CI run failed.

Gea's compiler adds an import, `@geajs/core/compiler-runtime`, that is not in your source. When Vite starts with an empty cache, its first scan misses it. It finds it later and reloads the page, just while the tests were starting. CI always starts with an empty cache, so that is where it showed up.

The fix is to tell Vite about it:

```ts
optimizeDeps: {
  include: ['@geajs/core/compiler-runtime'],
},
```

If your Gea app reloads by itself the first time you open it, this may be why.

## The same tests in CI, and on video

[twd-cli](https://www.npmjs.com/package/twd-cli) runs the same tests headlessly. It also checks every mock against the OpenAPI spec of the API, so a mock with a field that does not exist fails the run.

And with a `record` label on the pull request, CI records one video for each new test. [This PR](https://github.com/BRIKEV/twd-gea-example/pull/1) adds the rocket, and the clips are in the comments:

<video src="/posts/gea/gea-pr-recording.mp4" poster="/posts/gea/gea-pr-recording-poster.jpg" controls muted loop playsinline preload="none" aria-label="CI recording of a TWD test in the Gea app: two todos are completed, the rocket reaches the planet and the mission is complete"></video>

You see what the feature does before you read the diff.

## Try it

```sh
git clone -b feat/mission-control https://github.com/BRIKEV/twd-gea-example
cd twd-gea-example
npm install
npm run dev
```

Open http://localhost:5173 and press Run All. The [README](https://github.com/BRIKEV/twd-gea-example#readme) is a short tutorial: the sidebar, contract testing, coverage, video and CI, one step at a time.

Thanks to Armagan Amcalar and everyone who works on Gea. When a store is just an object, testing it is just as simple.
