// The Summary tab's demonstrations carousel (P-demonstrations-carousel) as a subject Lastro can prove: the Playwright
// tests that keep it true. The model is docs/models/M-dc_ui_tests.json.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SPEC = fileURLToPath(new URL("../e2e/carousel.spec.ts", import.meta.url));

// What each test checks, besides its title.
const TESTS = {
  thumbnails: [/thumbs\(page\)\)\.toHaveCount\(9\)/, /aria-selected/, /demo-title/, /toBeInViewport/, /"title", /],
  "icon-thumbnail": [/locator\("img"\)/, /locator\("svg"\)/, /I-01-after\.png/],
  buttons: [/"1 \/ 9"/, /carousel-next/, /carousel-previous/, /toBeDisabled/],
  "arrow-keys": [/ArrowRight/, /ArrowLeft/],
  swipe: [/swipe\(/, /data-mode="slider"/],
  "one-only": [/carousel-thumb"\)\)\.toHaveCount\(0\)/, /carousel-next"\)\)\.toHaveCount\(0\)/, /carousel-position"\)\)\.toHaveCount\(0\)/],
  "only-the-strip-scrolls": [/390/, /scrollWidth/, /carousel-strip/],
  "still-page": [/scrollY/, /carousel-strip/, /route\(/, /"thumbnail", "button", "arrow", "swipe"/, /toEqual\(\{ strip: 0, page: 0 \}\)/],
};

// dc_ui_tests: each Playwright test exists under its title and checks what its intent promises.
export function carouselTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const at = text.indexOf(`test("${test}: `);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: TESTS[test].every((f) => f.test(body)) };
}
