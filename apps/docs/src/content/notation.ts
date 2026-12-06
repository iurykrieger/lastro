// The readable notation page's examples: each proof as LSL, the intent it checks, and the text renderProof gives.
// test/notation.test.mjs renders every example through the TypeScript SDK and the Go and .NET cross-checks keep
// those SDKs byte for byte the same, so the text below is what all three print.

export const LABELED_MODEL = {
  name: "shipping_fee",
  inputs: {
    subtotal: { type: "int", min: 0, max: 200, label: "order subtotal" },
    member: { type: "bool" },
    country: { type: "enum", values: ["BR", "PT", "US"] },
  },
  outputs: { fee: { type: "int", min: 0, max: 25, label: "shipping fee" } },
} as const;

export const REGIONAL_INTENT =
  "In Brazil or Portugal, an order from a member or of 100 or more gets a discount: members pay nothing, everyone else pays the 25 standard fee minus 10.";

export const REGIONAL_PROOF = {
  id: "P-002.PF-01",
  model: "shipping_fee",
  check: {
    kind: "clause",
    requires: {
      op: "and",
      args: [
        { op: "in", args: [{ var: "in.country" }, { const: "BR" }, { const: "PT" }] },
        { op: "or", args: [{ var: "in.member" }, { op: "ge", args: [{ var: "in.subtotal" }, { const: 100 }] }] },
      ],
    },
    ensures: {
      op: "eq",
      args: [{ var: "out.fee" }, { op: "ite", args: [{ var: "in.member" }, { const: 0 }, { op: "sub", args: [{ const: 25 }, { const: 10 }] }] }],
    },
    assumptions: [],
  },
  because: ["In Brazil or Portugal", "from a member or of 100 or more", "members pay nothing, everyone else pays the 25 standard fee minus 10"],
} as const;

export const REGIONAL_TEXT = `proof P-002.PF-01 on shipping_fee
when
  -- "In Brazil or Portugal"
  input.country is one of {"BR", "PT"}
  -- "from a member or of 100 or more"
  and (input.member or input "order subtotal" >= 100)
ensures
  -- "members pay nothing, everyone else pays the 25 standard fee minus 10"
  output "shipping fee" = (if input.member then 0 else 25 - 10)`;

/** The same proof with no `because` (derived before quotes existed) and no labels. */
export const REGIONAL_PLAIN = `proof P-002.PF-01 on shipping_fee
when
  input.country is one of {"BR", "PT"}
  and (input.member or input.subtotal >= 100)
ensures
  output.fee = (if input.member then 0 else 25 - 10)`;

export const SCENARIO_PROOF = {
  id: "P-001.PF-04",
  model: "shipping_fee",
  check: { kind: "scenario", input: { subtotal: 40, member: false }, expect: { op: "eq", args: [{ var: "out.fee" }, { const: 15 }] } },
  because: ["A non-member order under 100 pays a shipping fee of exactly 15."],
} as const;

export const SCENARIO_TEXT = `proof P-001.PF-04 on shipping_fee
-- "A non-member order under 100 pays a shipping fee of exactly 15."
given
  input.member = false
  input.subtotal = 40
expect
  output.fee = 15`;

/** LSL operator → how the notation prints it, loosest first. */
export const NOTATION_OPS: [string, string, string][] = [
  ["implies", "a implies b", "1"],
  ["iff", "a exactly when b", "1"],
  ["or", "a or b", "2"],
  ["and", "a and b (a new line at the top of a block)", "3"],
  ["not", "not a", "4"],
  ["eq / neq", "a = b, a != b", "5"],
  ["lt / le / gt / ge", "a < b, a <= b, a > b, a >= b", "5"],
  ["in", "a is one of {x, y}", "5"],
  ["add / sub", "a + b, a - b", "6"],
  ["mul", "a * b", "7"],
  ["ite", "(if c then a else b)", "always in parentheses inside another expression"],
  ["call", "name(a, b)", "a model definition"],
];
