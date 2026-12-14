# Screenshot

**Use it** for every intent that changes how a screen looks: words, layout, components, states shown. Such an
intent always has one.

**Files:** one PNG per side, `<intent>-<screen>-before.png` and `<intent>-<screen>-after.png`. The viewer compares
them side by side, with a slider, as onion skin or after only, so both sides should frame the same area at the same
size.

## In this repository

1. Start the before and the after review app (see the [README](README.md)) on the fixture workspace.
2. Open the same address in both. The routes changed with P-review-like-a-pull-request:

   | Screen | Before P-review-like-a-pull-request | From P-review-like-a-pull-request |
   | --- | --- | --- |
   | Changes | `#/proposals/P-002/changes` (`?uc=F-003`) | `#/proposals/P-002/features/F-001/I-01` |
   | Proofs | `#/proposals/P-005/proofs` | `#/proposals/P-005/proofs/I-01/PF-01` |
   | Runs | `#/proposals/P-003/timeline` | `#/proposals/P-003/runs` |

3. Bring the screen into the state the intent describes (select a tab, open a panel, switch the language) before
   you take it.
4. Shoot at a 1440 × 900 viewport, `deviceScaleFactor: 1`. Shoot the element the intent changes when the page
   around it does not matter: `page.getByTestId("<id>").screenshot()`. The app's `data-testid`s are listed by
   `grep -rhoE 'data-testid="[a-z-]+"' apps/review/src`.
5. A layout intent also gets a narrow shot, at 800 px wide.

```js
const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto("http://localhost:5241/#/proposals/P-002/features/F-001/I-01");
await p.waitForLoadState("networkidle");
await p.getByTestId("intent-view").screenshot({ path: ".lastro/demonstrations/P-review-like-a-pull-request/I-02-after.png" });
```

**Before shows the same part as the after.** Bring the old app to the closest state and shoot the same element or
region. Never reuse one generic page as the before of many intents: on P-review-like-a-pull-request, 17 intents shared one before
screenshot of the whole Changes page, which shows nothing to compare.

**A screen that did not exist yet:** if the screen did not exist yet, shoot the closest screen of the old app that the intent replaces, and
name it so in the title. Leave `before` empty only for a new screen with no predecessor.
