# Recording

**Use it** for a flow across steps (navigating, opening a panel, a review action), and for the global walkthrough of
a feature with screen changes.

**Files:** one WebM per side, `<intent>-<flow>-before.webm` and `-after.webm`; for a feature,
`<feature>-walkthrough-before.webm` and `-after.webm`. The review app plays them side by side.

## In this repository

Playwright records the video itself. No ffmpeg is needed.

```js
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: OUT + "tmp", size: { width: 1280, height: 800 } },
});
const p = await ctx.newPage();
for (const step of steps) { await step(p); await p.waitForTimeout(1200); }
const video = p.video();
await ctx.close();                                  // the file is written on close
renameSync(await video.path(), OUT + "F-<slug>-walkthrough-after.webm");
```

- **What to walk through in each app.** Review app: the side menu, an intent, the view modes, the full screen. Docs: the
  sidebar, then the interactive example (its radio groups change the outcome). Sandbox: plant a bug with one of its
  buttons, and follow the pipeline gates and the feedback banner.
- **Record both sides at the same time**, one context each: the pauses are most of a recording's time.
- **Show the interaction, not just pages.** Click the side menu, select an intent, switch the view mode, open the
  full screen. A walkthrough that only loads addresses one after another shows the screens but not how they connect.
- **Open on a title card.** The recording starts with the page, and its first frame is the video's cover. Before the
  first step, show a card with the side and the feature for about 2 s (`page.setContent(...)`), so the cover is not
  the app loading. Check every video's first frame: the card's text can miss it.
- **Pause between steps** (about 1 s) so a person can follow, and keep it under about 30 s.
- **Record the before** with the same steps in the old app, as far as its screens allow. Leave out a step the old app
  has no screen for, and say so in the answer's `steps`.
- **A feature's walkthrough** covers every intent of the feature in the menu's order. Build it only after every
  intent has its own demonstrations.
