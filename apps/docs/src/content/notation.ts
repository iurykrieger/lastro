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
  id: "P-regional-discount.F-charge-shipping",
  model: "shipping_fee",
  check: {
    kind: "clause",
    requires: {
      op: "and",
      args: [
        {
          op: "in",
          args: [{ var: "in.country" }, { const: "BR" }, { const: "PT" }],
        },
        {
          op: "or",
          args: [
            { var: "in.member" },
            { op: "ge", args: [{ var: "in.subtotal" }, { const: 100 }] },
          ],
        },
      ],
    },
    ensures: {
      op: "eq",
      args: [
        { var: "out.fee" },
        {
          op: "ite",
          args: [
            { var: "in.member" },
            { const: 0 },
            { op: "sub", args: [{ const: 25 }, { const: 10 }] },
          ],
        },
      ],
    },
    assumptions: [],
  },
  because: [
    "In Brazil or Portugal",
    "from a member or of 100 or more",
    "members pay nothing, everyone else pays the 25 standard fee minus 10",
  ],
} as const;

export const REGIONAL_TEXT = `proof P-regional-discount.F-charge-shipping on shipping_fee
when
  -- "In Brazil or Portugal"
  input.country is one of {"BR", "PT"}
  -- "from a member or of 100 or more"
  and (input.member or input "order subtotal" >= 100)
ensures
  -- "members pay nothing, everyone else pays the 25 standard fee minus 10"
  output "shipping fee" = (if input.member then 0 else 25 - 10)`;

/** The same proof with no `because` (derived before quotes existed) and no labels. */
export const REGIONAL_PLAIN = `proof P-regional-discount.F-charge-shipping on shipping_fee
when
  input.country is one of {"BR", "PT"}
  and (input.member or input.subtotal >= 100)
ensures
  output.fee = (if input.member then 0 else 25 - 10)`;

export const SCENARIO_PROOF = {
  id: "P-guest-with-40.F-charge-shipping",
  model: "shipping_fee",
  check: {
    kind: "scenario",
    input: { subtotal: 40, member: false },
    expect: { op: "eq", args: [{ var: "out.fee" }, { const: 15 }] },
  },
  because: ["A non-member order under 100 pays a shipping fee of exactly 15."],
} as const;

export const SCENARIO_TEXT = `proof P-guest-with-40.F-charge-shipping on shipping_fee
-- "A non-member order under 100 pays a shipping fee of exactly 15."
given
  input.member = false
  input.subtotal = 40
expect
  output.fee = 15`;

// State machines, driven scenarios and properties (P-006): the same blocks, with the heads their checks read as.
export const MACHINE_PROOF = {
  id: "P-counter-steps.F-order-counter",
  model: "order_counter",
  check: {
    kind: "machine",
    clause: "step",
    requires: { op: "eq", args: [{ var: "in.event" }, { const: "add" }] },
    ensures: {
      op: "eq",
      args: [
        { var: "out.n" },
        { op: "add", args: [{ var: "in.n" }, { const: 1 }] },
      ],
    },
  },
  because: ["Each add", "raises the count by one"],
} as const;

export const MACHINE_TEXT = `proof P-counter-steps.F-order-counter on order_counter
when
  -- "Each add"
  input.event = "add"
after each step
  -- "raises the count by one"
  output.n = input.n + 1`;

export const DRIVEN_PROOF = {
  id: "P-orders-listed.F-orders-page",
  model: "orders_page",
  check: {
    kind: "driven",
    surface: { kind: "screen", locator: "/orders" },
    steps: [
      { input: { open: "/orders" }, expect: { header: "3 orders" } },
      { input: { click: "new order" }, expect: { header: "4 orders" } },
    ],
  },
  because: [
    "The orders page shows the count in the header",
    "a new order raises it",
  ],
} as const;

export const DRIVEN_TEXT = `proof P-orders-listed.F-orders-page on orders_page
on screen "/orders"
steps
  -- "The orders page shows the count in the header"
  1. given open = "/orders" expect header = "3 orders"
  -- "a new order raises it"
  2. given click = "new order" expect header = "4 orders"`;

export const PROPERTY_PROOF = {
  id: "P-cart-round-trip.F-cart-api",
  model: "cart_api",
  check: {
    kind: "property",
    surface: { kind: "api", locator: "POST /cart" },
    actions: [{ add: 1 }, { remove: 1 }],
    invariant: {
      op: "and",
      args: [
        { op: "ge", args: [{ var: "out.items" }, { const: 0 }] },
        { op: "le", args: [{ var: "out.items" }, { const: 99 }] },
      ],
    },
  },
  because: ["never below zero", "at most 99 items"],
} as const;

export const PROPERTY_TEXT = `proof P-cart-round-trip.F-cart-api on cart_api
on api "POST /cart"
actions
  {"add":1}
  {"remove":1}
always
  -- "never below zero"
  output.items >= 0
  -- "at most 99 items"
  and output.items <= 99`;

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
  [
    "ite",
    "(if c then a else b)",
    "always in parentheses inside another expression",
  ],
  ["call", "name(a, b)", "a model definition"],
];
