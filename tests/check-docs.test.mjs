// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "check-docs", "check-docs.mjs");

const STAMP = `generated: { by: to-spec/model, at: 2026-10-30T21:00:00Z }
verified:
  - { by: "human:someone", at: 2026-10-30T21:05:00Z }`;

// A small project whose docs follow both formats exactly.
const VALID = {
  "docs/specs/index.md": `---
okf_version: "0.2"
---

# Domains

* [Orders](orders/) - Placing and refunding orders
`,
  "docs/specs/orders/index.md": `# Orders

* [Partial refund](partial-refund.md) - Customers can get money back for some items.
`,
  "docs/specs/orders/partial-refund.md": `---
type: FeatureSpec
title: Partial refund
description: Customers can get money back for some items.
tags: [refunds, payments]
status: stable
lifecycle: architected
pending:
  refund_window: changed
  partial_refund_allowed: new
needs: []
${STAMP}
---

# Purpose

Customers want money back for items they do not want.

# Actors

- **Customer**: a person who placed an order.

# User stories

- As a customer, I want to refund a delivered order, so that I get my money back.
  Rules: refund_window, partial_refund_allowed

# Rules

## refund_window
A refund can be requested within 30 days of delivery.
- Requested 30 days after delivery → accepted
- Requested 31 days after delivery → rejected

## partial_refund_allowed
A customer may refund some items of an order without refunding the rest.
- 2 of 3 items refunded → refund for those 2 items only

# Out of scope

None.

# Retired

- \`gift_card_refund\`: gift cards are no longer refundable.
`,
  "docs/architecture/index.md": `---
okf_version: "0.2"
---

# Domains

* [Orders](orders/) - Placing and refunding orders

# Decisions

* [Persistence](persistence.md) - One Postgres database, one schema per domain.

# Guardrails

* [Guardrails](guardrails.md) - The gate command, where each domain's code lives, and what only the user may change.
`,
  "docs/architecture/guardrails.md": `---
type: Guardrails
title: Guardrails
description: The gate command, where each domain's code lives, and what only the user may change.
status: stable
lifecycle: architected
${STAMP}
---

# Gate

\`pnpm check\`

Type checking, linting and every test.

# Layout

\`src/<domain>/\`

Other domains reach a domain only through its index file.

# Protected

- \`biome.json\`: the lint rules.
- \`docs/architecture/guardrails.md\`

# Banned markers

- \`@ts-ignore\`

# Review only

None.
`,
  "docs/architecture/persistence.md": `---
type: Decision
title: Persistence
description: One Postgres database, one schema per domain.
status: stable
lifecycle: architected
${STAMP}
---

One database keeps operations simple; a schema per domain keeps ownership visible.
`,
  "docs/architecture/orders/index.md": `# Orders

* [Orders data](data.md) - What the Orders domain stores.
* [Orders entry points](entry-points.md) - Every way into the Orders domain.
* [Refund policy](refund-policy.md) - Decides whether a refund request is accepted.
`,
  "docs/architecture/orders/data.md": `---
type: Data
title: Orders data
description: What the Orders domain stores.
status: stable
lifecycle: architected
${STAMP}
---

# Stores

\`\`\`sql
create table refunds (
  id            uuid primary key,
  order_item_id uuid not null unique  -- orders.partial_refund_allowed
);
\`\`\`

# Facts

- The refunds of an order never add up to more than was paid for it.
`,
  "docs/architecture/orders/entry-points.md": `---
type: EntryPoints
title: Orders entry points
description: Every way into the Orders domain.
status: stable
lifecycle: architected
${STAMP}
---

# Endpoints

## \`POST /orders/{orderId}/refunds\`

Signed-in customers, for their own orders.

\`\`\`ts
type RequestRefundBody = { items: OrderItemId[] }
\`\`\`

- Items already refunded reject the whole request.

\`\`\`mermaid
sequenceDiagram
  participant App
  participant E as POST /orders/{orderId}/refunds
  App->>E: items
\`\`\`

# Screens

None.

# Rules owned

| Rule | Entry point |
| --- | --- |
| \`orders.partial_refund_allowed\` | \`POST /orders/{orderId}/refunds\` |
`,
  "docs/architecture/orders/refund-policy.md": `---
type: Module
title: Refund policy
description: Decides whether a refund request is accepted.
status: stable
lifecycle: architected
${STAMP}
---

# Purpose

Owns every rule about whether a refund is accepted, for every entry point that takes one.

# Interface

\`\`\`ts
# not a heading, and [not a link](nowhere.md)
evaluateRefund(request: RefundRequest): RefundDecision
\`\`\`

# Rules owned

| Rule | Operation |
| --- | --- |
| \`orders.refund_window\` | \`evaluateRefund\` |
`,
};

const SPEC = "docs/specs/orders/partial-refund.md";
const MODULE = "docs/architecture/orders/refund-policy.md";
const ENTRY_POINTS = "docs/architecture/orders/entry-points.md";
const DATA = "docs/architecture/orders/data.md";
const GUARDRAILS = "docs/architecture/guardrails.md";
const ENTRY_POINT_ROW = "| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds` |\n";
const MODULE_ROW = "| `orders.refund_window` | `evaluateRefund` |\n";

// Writes VALID with the given edits applied and runs the script on it.
// An edit is either new file content or a function from the old content to the new.
function run(edits = {}, args = ["check"]) {
  const root = mkdtempSync(join(tmpdir(), "check-docs-"));
  try {
    const files = { ...VALID };
    for (const [path, edit] of Object.entries(edits)) {
      files[path] = typeof edit === "function" ? edit(files[path]) : edit;
    }
    for (const [path, content] of Object.entries(files)) {
      if (content === null) continue;
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    const result = spawnSync(process.execPath, [SCRIPT, ...args, "--root", root], { encoding: "utf8" });
    return { status: result.status, output: result.stdout + result.stderr };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function fails(edits, expected, args) {
  const { status, output } = run(edits, args);
  assert.equal(status, 1, output);
  assert.match(output, expected);
}

const replace = (from, to) => (content) => {
  assert.ok(from instanceof RegExp ? from.test(content) : content.includes(from), `fixture no longer contains: ${from}`);
  return content.replace(from, to);
};

// The first fenced example in a FORMAT doc that opens with \`opening\`, at or after the text \`after\`.
function block(file, opening, after = "") {
  const text = readFileSync(join(dirname(SCRIPT), "..", file), "utf8");
  const start = text.indexOf(opening, text.indexOf(after));
  assert.notEqual(start, -1, `${file} has no ${opening} block`);
  const fence = opening.match(/^`+/)[0];
  const from = start + opening.length + 1;
  return text.slice(from, text.indexOf(`\n${fence}\n`, from) + 1);
}

test("accepts docs that follow both formats", () => {
  const { status, output } = run();
  assert.equal(status, 0, output);
  assert.match(output, /OK \(1 specs, 2 rules, 1 architected domains, 1 shared modules, 1 decisions\)/);
});

test("has nothing to check in a project without docs", () => {
  const empty = Object.fromEntries(Object.keys(VALID).map((path) => [path, null]));
  const { status, output } = run(empty);
  assert.equal(status, 0, output);
  assert.match(output, /nothing to check/);
});

test("the example files in the FORMAT docs still pass", () => {
  // Guards the checker and the formats against drifting apart.
  const { status, output } = run({
    [SPEC]: block("to-spec/FORMAT.md", "```markdown").replace("lifecycle: draft", "lifecycle: architected"),
    "docs/specs/orders/order-cancellation.md": VALID[SPEC]
      .replace(/pending:\n.*\n.*\n/, "")
      .replace(/## refund_window[\s\S]*# Out of scope/, "## cancellation_window\nAn order can be cancelled before it ships.\n- Not shipped → cancelled\n\n# Out of scope")
      .replace("Rules: refund_window, partial_refund_allowed", "Rules: cancellation_window")
      .replace(/# Retired[\s\S]*/, "")
      .replace("lifecycle: architected", "lifecycle: draft")
      .replace("Customers can get money back for some items.", "Customers can cancel an order before it ships."),
    // The other rules the architecture examples own.
    "docs/specs/orders/order-delivery.md": VALID[SPEC]
      .replace(/pending:\n.*\n.*\n/, "")
      .replace(
        /## refund_window[\s\S]*# Out of scope/,
        "## delivery_notice\nA customer is told when an order is delivered.\n- Order delivered → notified\n\n" +
          "## stale_cart\nA cart left alone for a day is emptied.\n- Untouched for 25 hours → emptied\n\n" +
          "## order_privacy\nOnly the customer who placed an order sees it.\n- Another customer asks → not found\n\n# Out of scope",
      )
      .replace("Rules: refund_window, partial_refund_allowed", "Rules: delivery_notice, stale_cart, order_privacy")
      .replace(/# Retired[\s\S]*/, "")
      .replace("Customers can get money back for some items.", "Customers follow an order until it arrives."),
    ...withSpec("order-placement"),
    "docs/specs/orders/index.md": `# Orders

* [Partial refund](partial-refund.md) - Customers can get money back for some of the items in a delivered order.
* [Order cancellation](order-cancellation.md) - Customers can cancel an order before it ships.
* [Order delivery](order-delivery.md) - Customers follow an order until it arrives.
* [order-placement](order-placement.md) - The order-placement feature.
`,
    [DATA]: block("to-architecture/FORMAT.md", "````markdown", "## Data file"),
    [ENTRY_POINTS]: block("to-architecture/FORMAT.md", "````markdown", "## Entry points file"),
    [MODULE]: null,
    "docs/architecture/orders/order-visibility.md": block("to-architecture/FORMAT.md", "````markdown", "## Shared module file"),
    [GUARDRAILS]: block("to-architecture/FORMAT.md", "```markdown", "## Guardrails file"),
    "docs/architecture/orders/index.md": block("to-architecture/FORMAT.md", "```markdown", "`docs/architecture/<domain>/index.md`:"),
  });
  assert.equal(status, 0, output);
});

test("spec frontmatter", () => {
  fails({ [SPEC]: replace("lifecycle: architected", "lifecycle: shipped") }, /lifecycle must be one of/);
  fails({ [SPEC]: replace("status: stable", "status: draft") }, /status must be stable or deprecated/);
  fails({ [SPEC]: replace("type: FeatureSpec", "type: Spec") }, /type must be FeatureSpec/);
  fails({ [SPEC]: replace(/---\n[\s\S]*?\n---\n/, "") }, /has no frontmatter/);
  fails(
    { [SPEC]: replace('  - { by: "human:someone", at: 2026-10-30T21:05:00Z }', '  - { by: "human:a", at: 1 }\n  - { by: "human:b", at: 2 }') },
    /verified must be a list with exactly one/,
  );
});

test("a doc with generated but no verified awaits the user's confirmation, without failing check", () => {
  const unverified = replace(/verified:\n  - .*\n/, "");
  const { status, output } = run({ [MODULE]: unverified, [SPEC]: unverified });
  assert.equal(status, 0, output);
  assert.match(output, /orders\/refund-policy\.md: awaiting the user's confirmation \(no verified\)/);
  assert.match(output, /partial-refund\.md: awaiting the user's confirmation \(no verified\)/);
  assert.match(output, /check-docs: OK \(.*\), 2 docs awaiting the user's confirmation\n/);
  assert.doesNotMatch(output, /verified must be/);

  // Alongside a real problem, the notice is still listed but only the problem is counted.
  const both = run({ [MODULE]: unverified, [DATA]: replace("type: Data", "type: Store") });
  assert.equal(both.status, 1, both.output);
  assert.match(both.output, /type must be Data/);
  assert.match(both.output, /refund-policy\.md: awaiting the user's confirmation/);
  assert.match(both.output, /check-docs: 1 problem, 1 doc awaiting the user's confirmation/);

  // A verified that is there but malformed, or no generated either, is still a problem.
  fails({ [MODULE]: replace(/verified:\n  - .*\n/, "verified: []\n") }, /verified must be a list with exactly one/);
  fails({ [MODULE]: replace(/generated: .*\nverified:\n  - .*\n/, "") }, /generated must be[\s\S]*verified must be a list/);
});

test("a doc written again after the user last confirmed it awaits the user's confirmation again", () => {
  const later = replace("generated: { by: to-spec/model, at: 2026-10-30T21:00:00Z }", "generated: { by: to-spec/model, at: 2026-10-30T22:00:00Z }");
  const { status, output } = run({ [MODULE]: later });
  assert.equal(status, 0, output);
  assert.match(output, /refund-policy\.md: awaiting the user's confirmation \(generated later than verified\)/);
  assert.match(output, /1 doc awaiting the user's confirmation/);

  // Confirmed at the same time it was written, or later, is confirmed.
  const same = replace("generated: { by: to-spec/model, at: 2026-10-30T21:00:00Z }", "generated: { by: to-spec/model, at: 2026-10-30T21:05:00Z }");
  assert.doesNotMatch(run({ [MODULE]: same }).output, /awaiting/);
  assert.doesNotMatch(run({}).output, /awaiting/);
});

test("pending map", () => {
  fails({ [SPEC]: replace("refund_window: changed", "refund_window: updated") }, /pending\.refund_window must be new, changed or retired/);
  fails({ [SPEC]: replace("refund_window: changed", "no_such_rule: changed") }, /no rule no_such_rule under Rules/);
  fails({ [SPEC]: replace("refund_window: changed", "refund_window: changed\n  other_rule: retired") }, /other_rule is not listed under Retired/);
  fails({ [SPEC]: replace("lifecycle: architected", "lifecycle: implemented") }, /an implemented spec has no pending map/);
});

test("spec sections", () => {
  fails({ [SPEC]: replace("# Actors\n\n- **Customer**: a person who placed an order.\n\n", "") }, /missing section "# Actors"/);
  fails({ [SPEC]: replace("# Out of scope", "# Open questions\n\n- What about gift cards?\n\n# Out of scope") }, /unexpected section "# Open questions"/);
  fails({ [SPEC]: replace("# Out of scope\n\nNone.", "# Out of scope") }, /section "# Out of scope" is empty/);
  fails(
    { [SPEC]: replace(/(# Purpose\n[\s\S]*?\n)(# Actors\n[\s\S]*?\n)(# User stories)/, "$2$1$3") },
    /sections are out of order/,
  );
});

test("rules", () => {
  fails({ [SPEC]: replace("## refund_window", "## Refund-Window") }, /must be snake_case/);
  fails({ [SPEC]: replace("A refund can be requested within 30 days of delivery.\n", "") }, /rule refund_window has no statement/);
  fails({ [SPEC]: replace("- 2 of 3 items refunded → refund for those 2 items only\n", "") }, /rule partial_refund_allowed has no examples/);
  fails({ [SPEC]: replace("30 days after delivery → accepted", "30 days after delivery is accepted") }, /not in the form "situation → outcome"/);
  fails({ [SPEC]: replace("Rules: refund_window, partial_refund_allowed", "Rules: refund_window") }, /rule partial_refund_allowed appears in no user story/);
  fails({ [SPEC]: replace("\n  Rules: refund_window, partial_refund_allowed", "") }, /has no "Rules:" line/);
  fails({ [SPEC]: replace("- `gift_card_refund`:", "- `refund_window`:") }, /both under Rules and under Retired/);
});

test("rule names across a domain", () => {
  const second = (rule) =>
    VALID[SPEC].replace(/pending:\n.*\n.*\n/, "")
      .replace(/## refund_window[\s\S]*# Out of scope/, `## ${rule}\nSomething holds.\n- A → B\n\n# Out of scope`)
      .replace("Rules: refund_window, partial_refund_allowed", `Rules: ${rule}`)
      .replace(/# Retired[\s\S]*/, "")
      .replace("lifecycle: architected", "lifecycle: draft");
  const index = replace("some items.\n", "some items.\n* [Other](other.md) - Customers can get money back for some items.\n");
  fails(
    { "docs/specs/orders/other.md": second("refund_window"), "docs/specs/orders/index.md": index },
    /rule name refund_window is used in .*names are unique within a domain/,
  );
  fails(
    { "docs/specs/orders/other.md": second("gift_card_refund"), "docs/specs/orders/index.md": index },
    /gift_card_refund was retired in .*never reused/,
  );
});

test("links and indexes", () => {
  fails({ [SPEC]: replace("None.", "See [cancellation](/orders/order-cancellation.md).") }, /link to \/orders\/order-cancellation\.md points at nothing/);
  fails({ "docs/specs/orders/index.md": "# Orders\n" }, /does not list partial-refund\.md/);
  fails({ "docs/specs/orders/index.md": replace("some items.", "some of the items.") }, /description of partial-refund\.md differs/);
  fails({ "docs/specs/orders/index.md": null }, /index\.md: is missing/);
  fails({ "docs/specs/index.md": replace('okf_version: "0.2"', "title: Specs") }, /must declare okf_version/);
  fails({ "docs/specs/index.md": replace("* [Orders](orders/) - Placing and refunding orders\n", "") }, /does not list the orders\/ folder/);
  fails({ "docs/architecture/index.md": replace(/\* \[Persistence\].*\n/, "") }, /does not list persistence\.md under "# Decisions"/);
  fails({ "docs/specs/orders/index.md": (content) => `---\ntitle: Orders\n---\n\n${content}` }, /only the bundle root index carries any/);
});

test("domain folders", () => {
  fails({ [DATA]: null }, /orders\/data\.md: is missing: every domain folder has a data file and an entry points file/);
  fails({ [ENTRY_POINTS]: null }, /orders\/entry-points\.md: is missing: every domain folder has a data file and an entry points file/);
  fails(
    { "docs/architecture/billing/index.md": "# Billing\n", "docs/architecture/index.md": replace("# Decisions", "* [Billing](billing/) - Billing\n\n# Decisions") },
    /is not a domain under docs\/specs/,
  );
  // The shared/ folder of the old format is no domain either.
  fails(
    { "docs/architecture/shared/index.md": "# Shared\n", "docs/architecture/index.md": replace("# Decisions", "* [Shared](shared/) - Shared\n\n# Decisions") },
    /shared: is not a domain under docs\/specs/,
  );
  fails({ "docs/architecture/persistence.md": replace("type: Decision", "type: Module") }, /type must be Decision/);
});

test("data files", () => {
  fails({ [DATA]: replace("type: Data", "type: Module") }, /data\.md: type must be Data/);
  fails({ [DATA]: replace(/# Facts[\s\S]*/, "") }, /data\.md: missing section "# Facts"/);
  fails({ [DATA]: replace("# Facts", "# Indexes\n\nNone.\n\n# Facts") }, /unexpected section "# Indexes"/);
  fails({ [DATA]: replace("lifecycle: architected", "lifecycle: draft") }, /lifecycle must be one of architected, ticketed, implemented/);
});

test("entry points files", () => {
  fails({ [ENTRY_POINTS]: replace("type: EntryPoints", "type: Module") }, /entry-points\.md: type must be EntryPoints/);
  fails({ [ENTRY_POINTS]: replace(/# Rules owned[\s\S]*/, "") }, /entry-points\.md: missing section "# Rules owned"/);
  fails({ [ENTRY_POINTS]: (content) => `${content}\n# Jobs\n\nNone.\n` }, /section "# Rules owned" must be the last/);
  fails({ [ENTRY_POINTS]: replace("# Screens\n\nNone.", "# Screens\n\nThe order screen.") }, /section "# Screens" has no entry point/);
  fails({ [ENTRY_POINTS]: replace("# Screens\n\nNone.", "# Screens") }, /section "# Screens" is empty/);
  fails({ [ENTRY_POINTS]: replace("# Screens\n\nNone.", "# Endpoints\n\nNone.") }, /a section appears more than once/);
  fails(
    { [ENTRY_POINTS]: replace("# Screens\n\nNone.", "# Screens\n\n## `POST /orders/{orderId}/refunds`") },
    /entry point POST \/orders\/\{orderId\}\/refunds appears more than once/,
  );
  fails(
    { [ENTRY_POINTS]: replace("| `POST /orders/{orderId}/refunds` |\n", "| `POST /orders/{orderId}/returns` |\n") },
    /Rules owned: orders\.partial_refund_allowed names the entry point "POST \/orders\/\{orderId\}\/returns", which is not a "##" heading in this file/,
  );
  fails({ [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, "| `orders.partial_refund_allowed` | |\n") }, /orders\.partial_refund_allowed has no entry point/);
  // Backticks do not count when the row is matched with its heading.
  assert.equal(run({ [ENTRY_POINTS]: replace("| `POST /orders/{orderId}/refunds` |\n", "| POST /orders/{orderId}/refunds |\n") }).status, 0);
  // A heading inside a code block is no entry point.
  fails(
    {
      [ENTRY_POINTS]: (content) =>
        replace("`POST /orders/{orderId}/refunds` |\n", "Close stale carts |\n")(replace("App->>E: items", "App->>E: items\n## Close stale carts")(content)),
    },
    /names the entry point "Close stale carts", which is not a "##" heading/,
  );
});

test("shared module files", () => {
  fails({ [MODULE]: replace("# Rules owned", "# Seam and dependencies\n\nNo dependencies.\n\n# Rules owned") }, /unexpected section "# Seam and dependencies"/);
  fails({ [MODULE]: replace(/# Purpose\n\n.*\n\n/, "") }, /missing section "# Purpose"/);
  fails({ [MODULE]: replace("lifecycle: architected", "lifecycle: draft") }, /lifecycle must be one of architected, ticketed, implemented/);
  fails({ [MODULE]: replace(MODULE_ROW, "| `refund_window` | `evaluateRefund` |\n") }, /not a rule reference of the form <domain>\.<rule_name>/);
  fails({ [MODULE]: replace(MODULE_ROW, "| `orders.refund_window` | |\n") }, /orders\.refund_window has no operation/);
  fails({ [MODULE]: replace(MODULE_ROW, `${MODULE_ROW}${MODULE_ROW}`) }, /Rules owned lists orders\.refund_window more than once/);
});

test("operation names", () => {
  fails({ [MODULE]: replace("evaluateRefund(request", "evaluate(request") }, /operation `evaluate` is a single word/);
  fails({ [MODULE]: replace("evaluateRefund(request", "refunds(request") }, /operation `refunds` is a single word/);
  fails({ [MODULE]: replace("evaluateRefund(request", "export async function evaluate<T>(request") }, /operation `evaluate` is a single word/);
  assert.equal(run({ [MODULE]: (content) => content.replaceAll("evaluateRefund", "evaluate_refund") }).status, 0);
  assert.equal(run({ [MODULE]: replace("evaluateRefund(request", "evaluateRefund<T>(request") }).status, 0);
  // Only a signature that starts a line is an operation: a member of a type is not.
  assert.equal(
    run({ [MODULE]: replace("): RefundDecision", "): RefundDecision\n\ntype Listener = {\n  handle(request: RefundRequest): void\n}") }).status,
    0,
  );
  // A module marked for removal is not renamed first.
  const removed = run({ [MODULE]: (content) => content.replace("status: stable", "status: deprecated").replace("evaluateRefund(request", "evaluate(request") });
  assert.doesNotMatch(removed.output, /is a single word/);
  // The types of an entry point are no operations.
  assert.equal(run({ [ENTRY_POINTS]: replace("type RequestRefundBody", "refund(body: RequestRefundBody): void\ntype RequestRefundBody") }).status, 0);
});

test("names of whole words", () => {
  fails({ [MODULE]: replace("evaluateRefund(request", "evaluateRefundInfo(request") }, /Interface: `evaluateRefundInfo` holds the word "info"/);
  fails({ [ENTRY_POINTS]: replace("type RequestRefundBody", "type OrderRef = { orderId: string }\ntype RequestRefundBody") }, /Endpoints: `OrderRef` holds the word "ref"/);
  fails({ [DATA]: replace("create table", "create table order_refs (id uuid primary key);\ncreate table") }, /Stores: `order_refs` holds the word "refs"/);
  fails({ [DATA]: replace("create table", "create table order_notes (kind text check (kind in ('gift', 'other')));\ncreate table") }, /the check on kind lists its values/);
  // A check that states a range lists no values.
  assert.equal(run({ [DATA]: replace("create table", "create table order_notes (length integer check (length between 1 and 80));\ncreate table") }).status, 0);
  // A word that only starts like one is a whole word of its own.
  assert.equal(run({ [ENTRY_POINTS]: replace("type RequestRefundBody", "type RefundPreference = { reference: string }\ntype RequestRefundBody") }).status, 0);
  // Comments and quoted text hold no names.
  assert.equal(run({ [ENTRY_POINTS]: replace("type RequestRefundBody", "type RefundNote = { kind: \"info\" } // no ref here\ntype RequestRefundBody") }).status, 0);
});

test("guardrails file", () => {
  fails({ [GUARDRAILS]: null }, /guardrails\.md: is missing: once a domain is architected/);
  fails({ [GUARDRAILS]: replace("type: Guardrails", "type: Decision") }, /type must be Guardrails/);
  fails({ [GUARDRAILS]: replace("# Review only\n\nNone.\n", "") }, /missing section "# Review only"/);
  fails({ [GUARDRAILS]: replace("`pnpm check`\n\n", "") }, /Gate: the first line must be the gate command/);
  fails({ [GUARDRAILS]: replace("`src/<domain>/`", "`src/`") }, /Layout: the first line must be the path pattern for a domain's code/);
  fails({ [GUARDRAILS]: replace("`src/<domain>/`", "`src/<module>/`") }, /with <domain> in it/);
  fails({ [GUARDRAILS]: replace("- `biome.json`: the lint rules.", "- biome.json") }, /Protected: "- biome\.json" must start with a path or glob in backticks/);
  fails({ [GUARDRAILS]: replace("- `docs/architecture/guardrails.md`\n", "") }, /the guardrails protect themselves/);
  fails({ [GUARDRAILS]: replace("- `@ts-ignore`", "- ts-ignore comments") }, /must start with the marker in backticks/);
  fails({ [GUARDRAILS]: replace("# Review only\n\nNone.", "# Review only\n\nNothing yet.") }, /Review only must be a bullet list/);
  fails({ "docs/architecture/index.md": replace(/# Guardrails\n\n.*\n/, "") }, /does not list guardrails\.md under "# Guardrails"/);
});

// An optional Scenarios section for the guardrails file. The "!" shows that an
// anchor drops punctuation: the scenario's anchor is refund-part-of-a-delivered-order.
const SCENARIOS = `# Scenarios

\`pnpm e2e\`

Runs on a phone emulator, apart from the gate.

## Refund part of a delivered order!

1. The customer asks for a refund of two items within 30 days: \`orders.refund_window\`, \`orders.partial_refund_allowed\`
2. The order shows those two items
   as refunded: \`orders.partial_refund_allowed\`.

`;
const withScenarios = (scenarios = SCENARIOS) => replace("# Layout", `${scenarios}# Layout`);
const scenarioStep = (step) => withScenarios(SCENARIOS.replace(/1\. .*\n/, `1. ${step}\n`));

test("scenarios in the guardrails file", () => {
  const { status, output } = run({ [GUARDRAILS]: withScenarios() });
  assert.equal(status, 0, output);
  fails({ [GUARDRAILS]: (content) => `${content}\n${SCENARIOS}` }, /sections are out of order: expected Gate, Scenarios, Layout/);
  fails({ [GUARDRAILS]: withScenarios(SCENARIOS.replace("`pnpm e2e`", "Run pnpm e2e.")) }, /Scenarios: the first line must be the command that runs the scenarios/);
  fails({ [GUARDRAILS]: withScenarios("# Scenarios\n\n`pnpm e2e`\n\n") }, /Scenarios: holds no scenario/);
  fails({ [GUARDRAILS]: withScenarios(`${SCENARIOS}## Cancel an order\n\n`) }, /"## Cancel an order" has no steps/);
  fails({ [GUARDRAILS]: withScenarios(SCENARIOS.replace("1. The customer", "The customer")) }, /holds "The customer asks .*", which is no step: a scenario is a numbered list of steps/);
  fails({ [GUARDRAILS]: scenarioStep("The customer asks for a refund.") }, /"## Refund part of a delivered order!", step 1 must end with the rule or rules it passes through/);
  fails({ [GUARDRAILS]: scenarioStep("The customer taps `Refund`") }, /step 1 ends with "Refund", which is no rule/);
  fails({ [GUARDRAILS]: scenarioStep("The customer asks: `orders.no_such_rule`") }, /step 1 names orders\.no_such_rule, but there is no rule orders\.no_such_rule in docs\/specs\//);
  fails({ [GUARDRAILS]: scenarioStep("The customer pays with a gift card: `orders.gift_card_refund`") }, /step 1 names orders\.gift_card_refund, which is retired or its spec is deprecated/);
  fails(
    { [GUARDRAILS]: withScenarios(), [SPEC]: replace("status: stable", "status: deprecated") },
    /step 1 names orders\.refund_window, which is retired or its spec is deprecated/,
  );
  fails(
    { [GUARDRAILS]: withScenarios(SCENARIOS + SCENARIOS.replace(/[\s\S]*?## /, "## ").replace("order!", "order")) },
    /"## Refund part of a delivered order" has the same name as "## Refund part of a delivered order!" \(#refund-part-of-a-delivered-order\)/,
  );
});

test("rule ownership", () => {
  fails({ [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, "") }, /rule orders\.partial_refund_allowed is owned by no entry point or shared module/);
  fails({ [MODULE]: replace(MODULE_ROW, "") }, /rule orders\.refund_window is owned by no entry point or shared module/);
  fails({ [ENTRY_POINTS]: replace("orders.partial_refund_allowed", "orders.no_such_rule") }, /entry-points\.md: Rules owned: there is no rule orders\.no_such_rule/);
  fails({ [MODULE]: replace("orders.refund_window", "orders.no_such_rule") }, /refund-policy\.md: Rules owned: there is no rule orders\.no_such_rule/);
  fails({ [ENTRY_POINTS]: replace("orders.partial_refund_allowed", "orders.gift_card_refund") }, /orders\.gift_card_refund is retired/);
  // Owned by an entry point and by a shared module.
  fails(
    { [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, `${ENTRY_POINT_ROW}| \`orders.refund_window\` | \`POST /orders/{orderId}/refunds\` |\n`) },
    /rule orders\.refund_window is owned 2 times \(docs\/architecture\/orders\/entry-points\.md, docs\/architecture\/orders\/refund-policy\.md\)/,
  );
  // Owned by two shared modules.
  fails(
    {
      "docs/architecture/orders/second.md": VALID[MODULE],
      "docs/architecture/orders/index.md": replace("accepted.\n", "accepted.\n* [Second](second.md) - Decides whether a refund request is accepted.\n"),
    },
    /rule orders\.refund_window is owned 2 times/,
  );
});

test("a draft spec's new rules wait for architecture, unless the spec is in scope", () => {
  const edits = {
    [SPEC]: replace("lifecycle: architected", "lifecycle: draft"),
    [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, ""),
    // The entry point is still a place a rule is tested at.
    [MODULE]: replace(MODULE_ROW, "| `orders.refund_window` | `evaluateRefund`, [`POST /orders/{orderId}/refunds`](entry-points.md) |\n"),
  };
  assert.equal(run(edits).status, 0);
  fails(edits, /rule orders\.partial_refund_allowed is owned by no entry point or shared module/, ["check", "--in-scope", SPEC]);

  // A changed rule was owned before the change, so it stays owned while the spec is draft.
  fails({ ...edits, [MODULE]: replace(MODULE_ROW, "") }, /rule orders\.refund_window is owned by no entry point or shared module/);
});

test("every entry point and shared module is a place some rule is tested at", () => {
  const job = replace("# Screens\n\nNone.", "# Jobs\n\n## Close stale carts\n\nEvery hour.");
  fails({ [ENTRY_POINTS]: job }, /entry-points\.md: entry point `Close stale carts` is named in no Rules owned row, so no rule tests it/);
  // Named in its own file's row, or linked from another file's row.
  assert.equal(run({ [ENTRY_POINTS]: (content) => replace("`POST /orders/{orderId}/refunds` |\n", "`POST /orders/{orderId}/refunds`, Close stale carts |\n")(job(content)) }).status, 0);
  assert.equal(
    run({ [ENTRY_POINTS]: job, [MODULE]: replace(MODULE_ROW, "| `orders.refund_window` | `evaluateRefund`, [`Close stale carts`](entry-points.md) |\n") }).status,
    0,
  );
  // A shared module none of whose operations a row names.
  const unnamed = /refund-policy\.md: no Rules owned row names an operation of this shared module, so no rule tests it/;
  const moved = {
    [MODULE]: replace(/\| Rule \| Operation \|[\s\S]*/, "None.\n"),
    [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, `${ENTRY_POINT_ROW}| \`orders.refund_window\` | \`POST /orders/{orderId}/refunds\` |\n`),
  };
  fails(moved, unnamed);
  // A link from another file's row names it too.
  assert.equal(
    run({
      ...moved,
      [ENTRY_POINTS]: (content) =>
        replace(
          "| `orders.refund_window` | `POST /orders/{orderId}/refunds` |\n",
          "| `orders.refund_window` | `POST /orders/{orderId}/refunds`, [`evaluateRefund`](refund-policy.md) |\n",
        )(moved[ENTRY_POINTS](content)),
    }).status,
    0,
  );
  // A shared module marked for removal is tested at nowhere, and its rows name nothing.
  const { output } = run({
    [ENTRY_POINTS]: job,
    [MODULE]: (content) =>
      replace(MODULE_ROW, "| `orders.refund_window` | `evaluateRefund`, [`Close stale carts`](entry-points.md) |\n")(replace("status: stable", "status: deprecated")(content)),
  });
  assert.doesNotMatch(output, unnamed);
  assert.match(output, /entry point `Close stale carts` is named in no Rules owned row/);
  // A spec still in draft does not excuse an entry point: architecture writes both the entry point and its rows.
  fails(
    { [SPEC]: replace("lifecycle: architected", "lifecycle: draft"), [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, "") },
    /entry point `POST \/orders\/\{orderId\}\/refunds` is named in no Rules owned row/,
  );
});

test("a deprecated shared module does not count as an owner", () => {
  fails({ [MODULE]: replace("status: stable", "status: deprecated") }, /rule orders\.refund_window is owned by no entry point or shared module/);
});

test("coverage prints the rule to owner to tested-at table", () => {
  const { status, output } = run({ [MODULE]: replace(MODULE_ROW, "") }, ["coverage", "orders"]);
  assert.equal(status, 0, output);
  assert.match(output, /\| Rule \| Owner \| Tested at \|/);
  assert.match(output, /\| `orders\.partial_refund_allowed` \| orders\/entry-points\.md \| POST \/orders\/\{orderId\}\/refunds \|/);
  assert.match(output, /\| `orders\.refund_window` \| UNOWNED \| - \|/);
  const shared = run({}, ["coverage"]);
  assert.match(shared.output, /\| `orders\.refund_window` \| orders\/refund-policy\.md \| evaluateRefund \|/);
});

test("a shared module's operation column", () => {
  // The older header is still read.
  assert.equal(run({ [MODULE]: replace("| Rule | Operation |", "| Rule | Seam |") }).status, 0);
  fails({ [MODULE]: replace("| Rule | Operation |", "| Rule | Function |") }, /refund-policy\.md: Rules owned: the second column is "Function": name it "Operation"/);
  fails({ [ENTRY_POINTS]: replace("| Rule | Entry point |", "| Rule | Endpoint |") }, /entry-points\.md: Rules owned: the second column is "Endpoint": name it "Entry point"/);
  // An operation is a name in the Interface section.
  fails(
    { [MODULE]: replace(MODULE_ROW, "| `orders.refund_window` | `decideRefund` |\n") },
    /Rules owned: orders\.refund_window names the operation "decideRefund", which does not appear in the Interface section/,
  );
  // Matched on word boundaries: part of a longer name is not the name.
  fails({ [MODULE]: replace(MODULE_ROW, "| `orders.refund_window` | `evaluate` |\n") }, /names the operation "evaluate"/);
  // Backticks and a trailing argument list are left out.
  assert.equal(run({ [MODULE]: replace(MODULE_ROW, "| `orders.refund_window` | `evaluateRefund(request)` |\n") }).status, 0);
  // The Interface is read as plain text, signatures or not.
  assert.equal(
    run({
      [MODULE]: (content) =>
        replace(MODULE_ROW, "| `orders.refund_window` | `refundLimit` |\n")(replace("): RefundDecision", "): RefundDecision\nconst refundLimit: Money")(content)),
    }).status,
    0,
  );
});

test("an owner cell may list several entry points or operations", () => {
  const twoOperations = (content) =>
    replace(MODULE_ROW, "| `orders.refund_window` | `evaluateRefund`, `previewRefund(request, at)` |\n")(
      replace("): RefundDecision", "): RefundDecision\npreviewRefund(request: RefundRequest, at: Instant): RefundDecision")(content),
    );
  assert.equal(run({ [MODULE]: twoOperations }).status, 0);
  fails(
    { [MODULE]: replace(MODULE_ROW, "| `orders.refund_window` | `evaluateRefund`, `previewRefund` |\n") },
    /names the operation "previewRefund", which does not appear/,
  );
  const twoEntryPoints = (content) =>
    replace(ENTRY_POINT_ROW, "| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds`, Close stale carts |\n")(
      replace("# Screens\n\nNone.", "# Jobs\n\n## Close stale carts\n\nEvery hour.")(content),
    );
  assert.equal(run({ [ENTRY_POINTS]: twoEntryPoints }).status, 0);
  fails(
    { [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, "| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds`, Close stale carts |\n") },
    /names the entry point "Close stale carts", which is not a "##" heading/,
  );
  // Coverage prints the cell as it is written.
  const { output } = run({ [MODULE]: twoOperations }, ["coverage"]);
  assert.match(output, /\| `orders\.refund_window` \| orders\/refund-policy\.md \| evaluateRefund, previewRefund\(request, at\) \|/);
});

test("an owner cell may link to entry points or operations of another file", () => {
  const moduleRow = (cell) => replace(MODULE_ROW, `| \`orders.refund_window\` | ${cell} |\n`);
  const entryPointRow = (cell) => replace(ENTRY_POINT_ROW, `| \`orders.partial_refund_allowed\` | ${cell} |\n`);
  // A shared module's row links to an entry point; an entry points file's row links to an operation.
  assert.equal(run({ [MODULE]: moduleRow("`evaluateRefund`, [`POST /orders/{orderId}/refunds`](entry-points.md)") }).status, 0);
  assert.equal(run({ [ENTRY_POINTS]: entryPointRow("`POST /orders/{orderId}/refunds`, [`evaluateRefund`](refund-policy.md)") }).status, 0);
  // The path is read from the file holding the row; a trailing argument list and its commas are left out.
  assert.equal(run({ [ENTRY_POINTS]: entryPointRow("`POST /orders/{orderId}/refunds`, [`evaluateRefund(request, at)`](../orders/refund-policy.md)") }).status, 0);
  // A screen route may hold brackets of its own.
  const screen = replace("# Screens\n\nNone.", "# Screens\n\n## `orders/[orderId]`\n\nCalls: `POST /orders/{orderId}/refunds`");
  assert.equal(run({ [ENTRY_POINTS]: screen, [MODULE]: moduleRow("`evaluateRefund`, [`orders/[orderId]`](entry-points.md)") }).status, 0);
  // The file holding the row still owns the rule: the linked file does not.
  const { output } = run({ [MODULE]: moduleRow("`evaluateRefund`, [`POST /orders/{orderId}/refunds`](entry-points.md)") }, ["coverage"]);
  assert.match(output, /\| `orders\.refund_window` \| orders\/refund-policy\.md \| evaluateRefund, POST \/orders\/\{orderId\}\/refunds \(orders\/entry-points\.md\) \|/);
  // The linked name must be in the linked file.
  fails(
    { [MODULE]: moduleRow("`evaluateRefund`, [`GET /orders/{orderId}`](entry-points.md)") },
    /refund-policy\.md: Rules owned: orders\.refund_window links the entry point "GET \/orders\/\{orderId\}" to entry-points\.md, which has no such "##" heading/,
  );
  fails(
    { [ENTRY_POINTS]: entryPointRow("`POST /orders/{orderId}/refunds`, [`decideRefund`](refund-policy.md)") },
    /entry-points\.md: Rules owned: orders\.partial_refund_allowed links the operation "decideRefund" to refund-policy\.md, whose Interface section does not name it/,
  );
  // Only an entry points file or a shared module holds a place to test at.
  const notAnOwner = /Rules owned: orders\.refund_window links "\w+" to [./a-z-]+\.md, which is not an entry points file or a shared module file/;
  fails({ [MODULE]: moduleRow("`evaluateRefund`, [`refunds`](data.md)") }, notAnOwner);
  fails({ [MODULE]: moduleRow("`evaluateRefund`, [`Persistence`](../persistence.md)") }, notAnOwner);
  fails({ [MODULE]: moduleRow("`evaluateRefund`, [`checkout`](../carts/entry-points.md)") }, notAnOwner);
});

test("data and entry points files are never marked for removal", () => {
  const message = /status: deprecated is for shared modules and decisions; remove an entry point, store or column by deleting it/;
  fails({ [DATA]: replace("status: stable", "status: deprecated") }, message);
  fails({ [ENTRY_POINTS]: replace("status: stable", "status: deprecated") }, message);
  // It still owns its rules: only the problem above is reported.
  const { output } = run({ [ENTRY_POINTS]: replace("status: stable", "status: deprecated") });
  assert.doesNotMatch(output, /owned by no entry point/);
});

test("table cells split on unescaped pipes only", () => {
  const piped = (content) =>
    replace(ENTRY_POINT_ROW, "| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds`, `GET /orders?state=open\\|closed` |\n")(
      replace("# Screens\n\nNone.", "# Screens\n\n## `GET /orders?state=open|closed`")(content),
    );
  assert.equal(run({ [ENTRY_POINTS]: piped }).status, 0);
  fails(
    { [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, "| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds\\|x` |\n") },
    /names the entry point "POST \/orders\/\{orderId\}\/refunds\|x"/,
  );
});

test("headings are read as CommonMark reads them", () => {
  const { status, output } = run({
    [MODULE]: (content) => content.replace("# Purpose", "   # Purpose #").replace("# Interface", "#\tInterface\t##"),
    [ENTRY_POINTS]: replace("## `POST /orders/{orderId}/refunds`", "  ##\t`POST /orders/{orderId}/refunds` ##"),
    [SPEC]: replace("## refund_window", " ## refund_window ##"),
  });
  assert.equal(status, 0, output);
  // A hash with no space after it starts no heading.
  fails({ [MODULE]: replace("# Purpose", "#Purpose") }, /missing section "# Purpose"/);
});

test("types and the lines that name other entry points", () => {
  const types = "# Types\n\n```ts\ntype OrderState = \"placed\" | \"delivered\"\n```\n\n# Endpoints";
  assert.equal(run({ [ENTRY_POINTS]: replace("# Endpoints", types) }).status, 0);
  fails({ [ENTRY_POINTS]: replace("# Endpoints", "# Types\n\nOrderState is placed or delivered.\n\n# Endpoints") }, /section "# Types" must hold the types in a fenced code block/);
  fails({ [ENTRY_POINTS]: replace("# Screens\n\nNone.", "# Screens\n\nNone.\n\n# Types\n\n```ts\ntype A = string\n```") }, /section "# Types" must be the first/);
  const screen = (calls) => (content) =>
    replace(ENTRY_POINT_ROW, "| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds`, `order/:orderId` |\n")(
      replace("# Screens\n\nNone.", `# Screens\n\n## \`order/:orderId\`\n\n${calls}`)(content),
    );
  assert.equal(run({ [ENTRY_POINTS]: screen("Calls: `POST /orders/{orderId}/refunds`") }).status, 0);
  fails({ [ENTRY_POINTS]: screen("Calls: `GET /orders/{orderId}`") }, /Calls: names "GET \/orders\/\{orderId\}", which is no "##" heading in any entry points file/);
  fails({ [ENTRY_POINTS]: screen("Calls: the refund endpoint") }, /Calls: names no entry point/);
  fails({ [ENTRY_POINTS]: screen("Sent by: `Mark delivered`, once.") }, /Sent by: names "Mark delivered"/);
  // Inside a code block, the line is code.
  assert.equal(run({ [ENTRY_POINTS]: screen("```ts\nCalls: `GET /nowhere`\n```") }).status, 0);
});

test("a flow has no heading", () => {
  fails(
    { [ENTRY_POINTS]: replace("```mermaid", "## Flow\n\n```mermaid") },
    /section "# Endpoints": "## Flow" is no entry point: a flow is a Mermaid block under its entry point, with no heading/,
  );
});

test("stores", () => {
  fails({ [DATA]: replace(/```sql[\s\S]*?```\n/, "A refunds table, one row per item.\n") }, /Stores must hold the definitions in a fenced code block, or the single line "None\."/);
  assert.equal(run({ [DATA]: replace(/```sql[\s\S]*?```\n/, "None.\n") }).status, 0);
  // Every rule a store names exists and is in use.
  fails(
    { [DATA]: replace("-- orders.partial_refund_allowed", "-- orders.no_double_refund") },
    /data\.md: Stores: names orders\.no_double_refund, but there is no rule orders\.no_double_refund in docs\/specs\//,
  );
  fails({ [DATA]: replace("-- orders.partial_refund_allowed", "-- orders.gift_card_refund") }, /Stores: names orders\.gift_card_refund, which is retired/);
  // A name whose first part is no domain is no rule reference.
  assert.equal(run({ [DATA]: replace("uuid primary key,", "uuid primary key references customers.accounts (id) on delete cascade,") }).status, 0);
  // In code, only comments are read: a schema-qualified name is no rule reference.
  assert.equal(run({ [DATA]: replace("uuid primary key,", "uuid primary key references orders.order_items (id) on delete cascade,") }).status, 0);
  // In SQL, a reference says what a deletion does to it.
  fails(
    { [DATA]: replace("uuid primary key,", "uuid primary key references order_items (id),  -- on delete is said elsewhere") },
    /Stores: "id {12}uuid primary key references order_items \(id\)," references a table without saying what a deletion does/,
  );
  // Stores grouped by place, with a client's storage in another language.
  assert.equal(
    run({
      [DATA]: replace("# Facts", "## `mobile` storage\n\n```ts\n// key \"draftOrder\": removed once the order is placed\ntype DraftOrder = { references: string[] }\n```\n\n# Facts"),
    }).status,
    0,
  );
  // A deprecated spec's rules may stay named until architecture removes it.
  const deprecated = replace(/status: stable\nlifecycle: architected\npending:\n.*\n.*\n/, "status: deprecated\nlifecycle: deprecated\n");
  assert.equal(run({ [SPEC]: deprecated }).status, 0);
});

// Another spec in the orders domain, listed in its index, with the given needs and lifecycle.
function withSpec(name, { needs = "[]", lifecycle = "draft" } = {}) {
  const rule = `${name.replace(/-/g, "_")}_rule`;
  return {
    [`docs/specs/orders/${name}.md`]: VALID[SPEC]
      .replace(/pending:\n.*\n.*\n/, "")
      .replace("needs: []", `needs: ${needs}`)
      .replace("lifecycle: architected", `lifecycle: ${lifecycle}`)
      .replace("status: stable", `status: ${lifecycle === "deprecated" ? "deprecated" : "stable"}`)
      .replace(/## refund_window[\s\S]*# Out of scope/, `## ${rule}\nA rule.\n- A situation → an outcome\n\n# Out of scope`)
      .replace("Rules: refund_window, partial_refund_allowed", `Rules: ${rule}`)
      .replace(/# Retired[\s\S]*/, "")
      .replace("Customers can get money back for some items.", `The ${name} feature.`),
  };
}

function withSpecs(...specs) {
  const edits = Object.assign({}, ...specs.map(([name, options]) => withSpec(name, options)));
  const names = specs.map(([name]) => name);
  edits["docs/specs/orders/index.md"] = (content) => content + names.map((name) => `* [${name}](${name}.md) - The ${name} feature.\n`).join("");
  return edits;
}

test("needs", () => {
  fails({ [SPEC]: replace("needs: []\n", "") }, /frontmatter is missing needs/);
  fails({ [SPEC]: replace("needs: []", "needs: orders/order-placement") }, /needs must be a list/);
  fails({ [SPEC]: replace("needs: []", "needs: [orders/order-placement.md]") }, /needs entry "orders\/order-placement\.md" must name a spec/);
  fails({ [SPEC]: replace("needs: []", "needs: [orders/partial-refund]") }, /needs lists the spec itself/);
  fails({ [SPEC]: replace("needs: []", "needs: [orders/order-placement]") }, /needs orders\/order-placement, but there is no spec/);
  fails(
    { ...withSpecs(["order-placement", {}]), [SPEC]: replace("needs: []", "needs: [orders/order-placement, orders/order-placement]") },
    /needs lists orders\/order-placement more than once/,
  );
  fails(
    { ...withSpecs(["order-placement", { lifecycle: "deprecated" }]), [SPEC]: replace("needs: []", "needs: [orders/order-placement]") },
    /needs orders\/order-placement, which is deprecated/,
  );
  fails(
    { ...withSpecs(["order-placement", { needs: "[orders/partial-refund]" }]), [SPEC]: replace("needs: []", "needs: [orders/order-placement]") },
    /needs form a cycle: orders\/order-placement → orders\/partial-refund → orders\/order-placement/,
  );
  const { status, output } = run({
    ...withSpecs(["order-placement", {}]),
    [SPEC]: replace("needs: []", "needs:\n  - orders/order-placement"),
  });
  assert.equal(status, 0, output);
});

test("order prints the build order and what is ready", () => {
  const { status, output } = run(
    {
      ...withSpecs(["order-placement", {}], ["order-tracking", { needs: "[orders/order-placement]" }], ["gift-cards", { lifecycle: "deprecated" }]),
      [SPEC]: replace("needs: []", "needs: [orders/order-placement]"),
    },
    ["order"],
  );
  assert.equal(status, 0, output);
  // Every draft spec is to architect, whatever its needs: to-architecture takes them all at once.
  assert.match(
    output,
    /## To architect\n\n- orders\/order-placement\n- orders\/order-tracking: needs orders\/order-placement \(draft\)\n- orders\/gift-cards: deprecated, to remove\n\n/,
  );
  assert.match(output, /## Ready to ticket\n\nNone\.\n/);
  assert.match(output, /1\. orders\/order-placement \(draft\)\n2\. orders\/order-tracking \(draft\), orders\/partial-refund \(architected\)\n/);

  const ready = run({ ...withSpecs(["order-placement", { lifecycle: "deprecated" }]) }, ["order"]);
  assert.match(ready.output, /## Ready to ticket\n\n- orders\/partial-refund\n/);
});

test("order stops on broken needs only", () => {
  fails({ [SPEC]: replace("needs: []", "needs: [orders/nope]") }, /needs orders\/nope, but there is no spec/, ["order"]);
  const { status, output } = run({ [SPEC]: replace("# Out of scope\n\nNone.", "# Out of scope") }, ["order"]);
  assert.equal(status, 0, output);
  assert.doesNotMatch(output, /Out of scope/);
});

test("rejects unknown commands and options", () => {
  assert.equal(run({}, ["verify"]).status, 2);
  assert.equal(run({}, ["check", "--strict"]).status, 2);
  assert.equal(run({}, ["check", "--in-scope", "docs/specs/orders/nope.md"]).status, 2);
});

// ---------------------------------------------------------------- tickets

const GATE = "docs/tickets/01-set-up-the-gate.md";
const REFUND = "docs/tickets/02-refund-part-of-a-delivered-order.md";
const EXTRA = "docs/tickets/03-something-else.md";
const TICKETS = {
  [GATE]: `---
type: Ticket
title: Set up the gate
status: open
kind: gate
subject: docs/architecture/guardrails.md
---
`,
  [REFUND]: `---
type: Ticket
title: Refund part of a delivered order
status: open
closes: [orders.refund_window, orders.partial_refund_allowed]
blocked_by: [01-set-up-the-gate]
---
`,
};
const TICKET_ARGS = ["tickets", "docs/tickets", "--in-scope", SPEC];
const ticket = (fields) => `---\ntype: Ticket\ntitle: Something else\nstatus: open\n${fields}\n---\n`;

function runTickets(edits = {}, args = TICKET_ARGS) {
  const files = { ...TICKETS };
  for (const [path, edit] of Object.entries(edits)) {
    files[path] = typeof edit === "function" ? edit(files[path] ?? VALID[path]) : edit;
  }
  return run(files, args);
}

function ticketsFail(edits, expected, args) {
  const { status, output } = runTickets(edits, args);
  assert.equal(status, 1, output);
  assert.match(output, expected);
}

test("accepts a draft that closes every rule needing work exactly once", () => {
  const { status, output } = runTickets();
  assert.equal(status, 0, output);
  assert.match(output, /OK \(2 tickets closing 2 rules\)/);
});

test("the example tickets in the FORMAT doc still pass", () => {
  const { status, output } = runTickets({
    [GATE]: block("to-tickets/FORMAT.md", "```markdown", "A ticket that closes no rule:"),
    [REFUND]: block("to-tickets/FORMAT.md", "```markdown", "## Local tickets"),
  });
  assert.equal(status, 0, output);
  const stopped = runTickets({ [REFUND]: block("to-tickets/FORMAT.md", "```markdown", "A ticket the implementer stopped on:") });
  assert.equal(stopped.status, 0, stopped.output);
  const scenario = runTickets({ [GUARDRAILS]: withScenarios(), [EXTRA]: block("to-tickets/FORMAT.md", "```markdown", "A scenario ticket:") });
  assert.equal(scenario.status, 0, scenario.output);
});

test("every rule that needs work is closed by exactly one ticket", () => {
  ticketsFail(
    { [REFUND]: replace("orders.refund_window, orders.partial_refund_allowed", "orders.refund_window") },
    /rule orders\.partial_refund_allowed is closed by no ticket/,
  );
  ticketsFail(
    { [EXTRA]: ticket("closes: [orders.refund_window]") },
    /rule orders\.refund_window is closed by 02-refund-part-of-a-delivered-order, 03-something-else/,
  );
  // Without --in-scope nothing has to be covered, but a rule still cannot be closed twice.
  assert.equal(runTickets({ [REFUND]: replace(", orders.partial_refund_allowed", "") }, ["tickets", "docs/tickets"]).status, 0);
});

test("a ticket only closes rules that need work", () => {
  ticketsFail({ [EXTRA]: ticket("closes: [orders.no_such_rule]") }, /closes orders\.no_such_rule, but there is no such rule/);
  ticketsFail(
    { [EXTRA]: ticket("closes: [orders.gift_card_refund]") },
    /closes orders\.gift_card_refund, but that rule needs no work: it is not in the spec's pending map/,
  );
  ticketsFail({ [SPEC]: replace("lifecycle: architected", "lifecycle: draft") }, /is in scope but its lifecycle is draft/);
  ticketsFail(
    { [SPEC]: replace(/lifecycle: architected\npending:\n.*\n.*\n/, "lifecycle: implemented\n") },
    /that rule needs no work: its spec is implemented/,
    ["tickets", "docs/tickets"],
  );
});

test("a deprecated spec's rules are all closed as retired", () => {
  const deprecated = replace(/status: stable\nlifecycle: architected\npending:\n.*\n.*\n/, "status: deprecated\nlifecycle: architected\n");
  // Architecture deleted the entry point only those rules needed and marked the shared module for removal.
  const unowned = {
    [MODULE]: (content) => replace(/\| Rule \| Operation \|[\s\S]*/, "None.\n")(replace("status: stable", "status: deprecated")(content)),
    [ENTRY_POINTS]: (content) =>
      replace(/\| Rule \| Entry point \|[\s\S]*/, "None.\n")(replace(/## `POST [\s\S]*?(?=# Screens)/, "None.\n\n")(content)),
    [DATA]: replace("  -- orders.partial_refund_allowed", ""),
  };
  assert.equal(runTickets({ [SPEC]: deprecated, ...unowned }).status, 0);
  ticketsFail(
    { [SPEC]: deprecated, ...unowned, [REFUND]: replace(", orders.partial_refund_allowed", "") },
    /rule orders\.partial_refund_allowed is closed by no ticket/,
  );
});

test("tickets that close no rule", () => {
  ticketsFail({ [EXTRA]: ticket("blocked_by: [01-set-up-the-gate]") }, /closes no rule, so it needs a kind/);
  ticketsFail({ [EXTRA]: ticket("kind: layer\nsubject: docs/architecture/persistence.md") }, /There is no ticket for building a layer/);
  ticketsFail({ [REFUND]: replace("blocked_by:", "kind: prefactor\nblocked_by:") }, /closes rules, so it has no kind and no subject/);
  ticketsFail({ [GATE]: replace("docs/architecture/guardrails.md", "docs/architecture/persistence.md") }, /a gate ticket's subject is/);
  ticketsFail({ [EXTRA]: ticket(`kind: removal\nsubject: ${MODULE}`) }, /a removal ticket's subject is a data or entry points file, or a shared module or decision marked for removal/);
  ticketsFail({ [EXTRA]: ticket(`kind: removal\nsubject: docs/architecture/persistence.md`) }, /marked for removal/);
  // A removed entry point, store or column is deleted from its file, which is the subject.
  assert.equal(runTickets({ [EXTRA]: ticket(`kind: removal\nsubject: ${ENTRY_POINTS}`) }).status, 0);
  assert.equal(runTickets({ [EXTRA]: ticket(`kind: removal\nsubject: ${DATA}`) }).status, 0);
  // A shared module marked for removal is a removal ticket's subject, and owns nothing any more.
  assert.equal(
    runTickets({ [EXTRA]: ticket(`kind: removal\nsubject: ${MODULE}`), [MODULE]: replace("status: stable", "status: deprecated"), [ENTRY_POINTS]: replace(ENTRY_POINT_ROW, `${ENTRY_POINT_ROW}| \`orders.refund_window\` | \`POST /orders/{orderId}/refunds\` |\n`) }).status,
    0,
  );
  ticketsFail({ [EXTRA]: ticket(`kind: architecture\nsubject: ${SPEC}`) }, /subject must be an architecture doc/);
  assert.equal(runTickets({ [EXTRA]: ticket(`kind: prefactor\nsubject: ${MODULE}`) }).status, 0);
});

const SCENARIO_SUBJECT = "docs/architecture/guardrails.md#refund-part-of-a-delivered-order";
const SCENARIO_TICKET = "docs/tickets/04-refund-end-to-end.md";
const scenarioTicket = (blockers = "[02-refund-part-of-a-delivered-order]", subject = SCENARIO_SUBJECT) =>
  ticket(`kind: scenario\nsubject: ${subject}${blockers ? `\nblocked_by: ${blockers}` : ""}`);

test("scenario tickets", () => {
  const { status, output } = runTickets({ [GUARDRAILS]: withScenarios(), [SCENARIO_TICKET]: scenarioTicket() });
  assert.equal(status, 0, output);
  // A scenario whose rules the draft closes has a ticket.
  ticketsFail(
    { [GUARDRAILS]: withScenarios() },
    /guardrails\.md: scenario "Refund part of a delivered order!" names orders\.refund_window, which 02-refund-part-of-a-delivered-order closes: cut a scenario ticket with subject docs\/architecture\/guardrails\.md#refund-part-of-a-delivered-order/,
  );
  // A scenario none of whose rules the draft closes has none.
  const unrelated = withScenarios(SCENARIOS.replace(/1\. .*\n/, "1. The customer picks two items: `orders.partial_refund_allowed`\n"));
  assert.equal(runTickets({ [GUARDRAILS]: unrelated, [REFUND]: replace(", orders.partial_refund_allowed", "") }, ["tickets", "docs/tickets"]).status, 0);
  // Its subject names a scenario by the anchor of its heading.
  ticketsFail(
    { [GUARDRAILS]: withScenarios(), [SCENARIO_TICKET]: scenarioTicket(undefined, "docs/architecture/guardrails.md#refund") },
    /a scenario ticket's subject is a scenario of the guardrails file, .* found "docs\/architecture\/guardrails\.md#refund", such as docs\/architecture\/guardrails\.md#refund-part-of-a-delivered-order for "## Refund part of a delivered order!"/,
  );
  ticketsFail({ [SCENARIO_TICKET]: scenarioTicket(undefined, GUARDRAILS) }, /found "docs\/architecture\/guardrails\.md", but docs\/architecture\/guardrails\.md has no scenario/);
  ticketsFail(
    { [GUARDRAILS]: withScenarios(), [SCENARIO_TICKET]: scenarioTicket(), [EXTRA]: scenarioTicket() },
    /scenario "Refund part of a delivered order!" is the subject of 03-something-else, 04-refund-end-to-end: every scenario has at most one ticket/,
  );
  ticketsFail(
    { [GUARDRAILS]: withScenarios(), [SCENARIO_TICKET]: (content) => replace("kind: scenario", "closes: [orders.refund_window]\nkind: scenario")(scenarioTicket()) },
    /closes rules, so it has no kind and no subject/,
  );
});

test("a scenario ticket waits for every ticket that closes a rule its steps name", () => {
  // Blocked through another ticket is enough.
  const split = {
    [GUARDRAILS]: withScenarios(),
    [REFUND]: replace(", orders.partial_refund_allowed", ""),
    [EXTRA]: ticket("closes: [orders.partial_refund_allowed]\nblocked_by: [02-refund-part-of-a-delivered-order]"),
  };
  const { status, output } = runTickets({ ...split, [SCENARIO_TICKET]: scenarioTicket("[03-something-else]") });
  assert.equal(status, 0, output);
  ticketsFail(
    { ...split, [SCENARIO_TICKET]: scenarioTicket("[02-refund-part-of-a-delivered-order]") },
    /04-refund-end-to-end\.md: is not blocked by 03-something-else, which closes orders\.partial_refund_allowed: a scenario ticket waits/,
  );
  ticketsFail(
    { [GUARDRAILS]: withScenarios(), [SCENARIO_TICKET]: scenarioTicket(null) },
    /is not blocked by 02-refund-part-of-a-delivered-order, which closes orders\.refund_window/,
  );
});

test("blocking edges", () => {
  ticketsFail({ [REFUND]: replace("01-set-up-the-gate", "07-nowhere") }, /blocked_by names 07-nowhere, which is not a ticket/);
  ticketsFail({ [REFUND]: replace("01-set-up-the-gate", "02-refund-part-of-a-delivered-order") }, /is blocked by itself/);
  ticketsFail(
    { [GATE]: replace("kind: gate", "kind: gate\nblocked_by: [02-refund-part-of-a-delivered-order]") },
    /blocking edges form a cycle: .* -> .* -> /,
  );
  assert.equal(runTickets({ [REFUND]: replace("[01-set-up-the-gate]", '[01-set-up-the-gate, "#12"]') }).status, 0);
});

test("ticket files", () => {
  ticketsFail({ [GATE]: (content) => `${content}\nCreate a check script in package.json.\n` }, /has a body: a ticket is its frontmatter only/);
  ticketsFail({ [GATE]: replace("status: open", "status: done") }, /status must be one of open, in-progress, needs-architecture/);
  ticketsFail({ [GATE]: replace("type: Ticket", "type: Task") }, /type must be Ticket/);
  ticketsFail({ [GATE]: null, "docs/tickets/gate.md": TICKETS[GATE], [REFUND]: replace("blocked_by: [01-set-up-the-gate]\n", "") }, /must be named <NN>-<slug>\.md/);
  ticketsFail({ [REFUND]: replace("closes: [orders.refund_window, orders.partial_refund_allowed]", "closes: orders.refund_window") }, /closes must be a list/);
});

test("a ticket the implementer stopped on says why", () => {
  assert.equal(runTickets({ [REFUND]: replace("status: open", 'status: needs-architecture\nreason: "No result for a gift card order."') }).status, 0);
  ticketsFail({ [REFUND]: replace("status: open", "status: needs-architecture") }, /status is needs-architecture, so reason must say what the contract lacks/);
  ticketsFail({ [REFUND]: replace("status: open", "status: open\nreason: just because") }, /reason belongs only to status: needs-architecture/);
});

test("an architected guardrails file needs a gate ticket", () => {
  const alone = { [GATE]: null, [REFUND]: replace("blocked_by: [01-set-up-the-gate]\n", "") };
  ticketsFail(alone, /guardrails\.md: is architected, so the gate is not in place yet: cut a gate ticket/);
  assert.equal(runTickets({ ...alone, [GUARDRAILS]: replace("lifecycle: architected", "lifecycle: implemented") }).status, 0);
});

test("tickets are cut only from confirmed docs", () => {
  ticketsFail(
    { [MODULE]: replace(/verified:\n  - .*\n/, "") },
    /refund-policy\.md: awaiting the user's confirmation \(no verified\): tickets are cut only from confirmed docs/,
  );
});

test("tickets needs a directory that exists", () => {
  assert.equal(run({}, ["tickets"]).status, 2);
  assert.equal(run({}, ["tickets", "docs/tickets"]).status, 2);
});
