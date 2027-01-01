// apps/docs/examples/shipping/kinds.ts on the shipping example, with I1 of kinds ["logic"] and I4 of kinds ["ui"],
// in a repository whose docs/demonstrations/ has D-examples.md only. test/kinds.test.mjs runs it.
export const KINDS = {
  required: ["screenshot", "examples", "terminal"],
  guides: [
    { kind: "screenshot", path: "docs/demonstrations/D-screenshot.md", missing: true },
    { kind: "examples", path: "docs/demonstrations/D-examples.md", missing: false },
  ],
};
