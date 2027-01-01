# Screenshot

**Use it** for every intent that changes how a screen looks: words, layout, components, states shown. Such an
intent always has one.

**Files:** one PNG per side, `<intent>-<screen>-before.png` and `<intent>-<screen>-after.png`. The review
app compares them side by side, with a slider, as onion skin or one side only, so both sides should frame the same area at the same
size.

## In this repository

1. Start the before and the after of the app the intent changes (see the [README](README.md)).
2. Open the same address in both, and wait for the element that shows the page is ready:

   | App | Address | Ready when this is visible |
   | --- | --- | --- |
   | Review app, on the fixture workspace | `#/proposals/<P>/...` | the `data-testid` of the part the intent changes |
   | Docs | `#/<slug>`, slugs in `apps/docs/src/content/nav.ts` | `main h1`; for an interactive example, `[data-playground="<id>"]` and its `outcome` test id |
   | Sandbox | `/` (one page) | the region named `Lastro feedback` |

   The review app's routes:

   | Screen | Address |
   | --- | --- |
   | Changes | `#/proposals/raise-free-shipping-threshold/features/free-shipping/I1` |
   | Proofs | `#/proposals/express-fee/proofs/I1/p-005-pf-01` |
   | Runs | `#/proposals/discount-codes/runs` |

3. Bring the screen into the state the intent describes (select a tab, open a panel, switch the language) before
   you take it.
4. Shoot at a 1440 × 900 viewport, `deviceScaleFactor: 1`. Shoot the element the intent changes when the page
   around it does not matter: `page.getByTestId("<id>").screenshot()`. An app's `data-testid`s are listed by
   `grep -rhoE 'data-testid="[a-z-]+"' apps/<app>/src`. The sandbox has none: use roles and names, as its
   tests in `apps/sandbox/e2e` do.
5. A layout intent also gets a narrow shot, at 800 px wide.

```js
// Every shot at the same time, each in its own page: [file, address, the element to wait for and shoot].
const OUT = ".lastro/demonstrations/<P>/";
const shots = [
  ["I2-intent-before.png", "http://localhost:5242/#/proposals/raise-free-shipping-threshold/features/free-shipping/I1", (p) => p.getByTestId("intent-view")],
  ["I2-intent-after.png", "http://localhost:5241/#/proposals/raise-free-shipping-threshold/features/free-shipping/I1", (p) => p.getByTestId("intent-view")],
];
await Promise.all(shots.map(async ([file, url, element]) => {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(url);
  await element(p).waitFor();
  await element(p).screenshot({ path: OUT + file });
}));
```

**Before shows the same part as the after.** Bring the old app to the closest state and shoot the same element or
region. Never reuse one generic page as the before of many intents: it gives the reviewer nothing to
compare.

**A screen that did not exist yet:** if the screen did not exist yet, shoot the closest screen of the old app that the intent replaces, and
name it so in the title. Leave `before` empty only for a new screen with no predecessor.
