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

* [Guardrails](guardrails.md) - The gate command, where modules live, and what only the user may change.
`,
  "docs/architecture/guardrails.md": `---
type: Guardrails
title: Guardrails
description: The gate command, where modules live, and what only the user may change.
status: stable
lifecycle: architected
${STAMP}
---

# Gate

\`pnpm check\`

Type checking, linting and every test.

# Layout

\`src/<domain>/<module>/\`

Other modules import a module only through its index file.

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

* [Refund policy](refund-policy.md) - Decides whether a refund request is accepted.
* [Order lifecycle](order-lifecycle.md) - Owns an order's states.
`,
  "docs/architecture/orders/order-lifecycle.md": `---
type: Module
title: Order lifecycle
description: Owns an order's states.
status: stable
lifecycle: architected
${STAMP}
---

# Purpose

Owns an order's states and the transitions between them.

# Interface

\`\`\`ts
placeOrder(order: NewOrder): OrderId
\`\`\`

# Seam and dependencies

**Seam:** \`placeOrder\`.

| Dependency | Category | Adapters |
| --- | --- | --- |
| Order store | Local-substitutable | Production: Postgres. Tests: the in-memory store. |

# Data

Owns orders.

# Rules owned

None.

# Left to implementation

None.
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

Owns every rule about refunds.

# Interface

\`\`\`ts
# not a heading, and [not a link](nowhere.md)
evaluateRefund(request: RefundRequest): RefundDecision
\`\`\`

# Seam and dependencies

**Seam:** \`evaluateRefund\`.

| Dependency | Category | Adapters |
| --- | --- | --- |
| [Order lifecycle](/orders/order-lifecycle.md) | In-process | None. |

# Data

None.

# Rules owned

| Rule | Seam |
| --- | --- |
| \`orders.refund_window\` | \`evaluateRefund\` |
| \`orders.partial_refund_allowed\` | \`evaluateRefund\` |

# Left to implementation

None.
`,
};

const SPEC = "docs/specs/orders/partial-refund.md";
const MODULE = "docs/architecture/orders/refund-policy.md";
const LIFECYCLE = "docs/architecture/orders/order-lifecycle.md";
const GUARDRAILS = "docs/architecture/guardrails.md";
const DEPENDENCY = "| [Order lifecycle](/orders/order-lifecycle.md) | In-process | None. |";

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
  assert.match(output, /OK \(1 specs, 2 rules, 2 modules, 1 decisions\)/);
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
    ...withSpec("order-placement"),
    "docs/specs/orders/index.md": `# Orders

* [Partial refund](partial-refund.md) - Customers can get money back for some of the items in a delivered order.
* [Order cancellation](order-cancellation.md) - Customers can cancel an order before it ships.
* [order-placement](order-placement.md) - The order-placement feature.
`,
    [MODULE]: block("to-architecture/FORMAT.md", "````markdown"),
    [GUARDRAILS]: block("to-architecture/FORMAT.md", "```markdown", "## Guardrails file"),
    "docs/architecture/orders/index.md": `# Orders

* [Refund policy](refund-policy.md) - Decides whether a refund request is accepted and for how much.
* [Order lifecycle](order-lifecycle.md) - Owns an order's states.
`,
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

test("module docs", () => {
  fails({ [MODULE]: replace("# Data\n\nNone.\n\n", "") }, /missing section "# Data"/);
  fails({ [MODULE]: replace("lifecycle: architected", "lifecycle: draft") }, /lifecycle must be one of architected, ticketed, implemented/);
  fails({ [MODULE]: replace("| `orders.refund_window` | `evaluateRefund` |", "| `refund_window` | `evaluateRefund` |") }, /not a rule reference of the form <domain>\.<rule_name>/);
  fails({ [MODULE]: replace("| `orders.refund_window` | `evaluateRefund` |", "| `orders.refund_window` | |") }, /orders\.refund_window has no seam/);
  fails({ "docs/architecture/persistence.md": replace("type: Decision", "type: Module") }, /type must be Decision/);
  fails(
    { "docs/architecture/billing/index.md": "# Billing\n", "docs/architecture/index.md": replace("# Decisions", "* [Billing](billing/) - Billing\n\n# Decisions") },
    /is not a domain under docs\/specs/,
  );
});

test("operation names", () => {
  fails({ [MODULE]: replace("evaluateRefund(request", "evaluate(request") }, /operation `evaluate` is a single word/);
  fails({ [MODULE]: replace("evaluateRefund(request", "refunds(request") }, /operation `refunds` is a single word/);
  fails({ [LIFECYCLE]: replace("placeOrder(order", "export async function place<T>(order") }, /operation `place` is a single word/);
  assert.equal(run({ [LIFECYCLE]: replace("placeOrder(order", "place_order(order") }).status, 0);
  assert.equal(run({ [LIFECYCLE]: replace("placeOrder(order", "placeOrder<T>(order") }).status, 0);
  // Only a signature that starts a line is an operation: a member of a type is not.
  assert.equal(run({ [LIFECYCLE]: replace("placeOrder(order: NewOrder): OrderId", "placeOrder(order: NewOrder): OrderId\n\ntype Listener = {\n  handle(order: NewOrder): void\n}") }).status, 0);
  // A module marked for removal is not renamed first.
  const removed = run({ [LIFECYCLE]: (content) => content.replace("status: stable", "status: deprecated").replace("placeOrder(order", "place(order") });
  assert.doesNotMatch(removed.output, /is a single word/);
});

test("dependencies", () => {
  fails({ [MODULE]: replace("**Seam:** `evaluateRefund`.", "Tested at `evaluateRefund`.") }, /has no "\*\*Seam:\*\*" line/);
  fails({ [MODULE]: replace("| In-process | None. |", "| Internal | None. |") }, /dependency Order lifecycle: category must be/);
  fails({ [MODULE]: replace("| In-process | None. |", "| In-process | |") }, /dependency Order lifecycle has no adapters/);
  fails({ [MODULE]: replace(/\| Dependency[\s\S]*None\. \|\n/, "") }, /lists no dependencies/);
  assert.equal(run({ [MODULE]: replace(/\| Dependency[\s\S]*None\. \|\n/, "No dependencies.\n") }).status, 0);
  fails({ [MODULE]: replace(DEPENDENCY, `${DEPENDENCY}\n${DEPENDENCY}`) }, /dependency Order lifecycle is listed more than once/);
  fails({ [MODULE]: replace("/orders/order-lifecycle.md", "/orders/refund-policy.md") }, /lists itself as a dependency/);
  fails({ [MODULE]: replace("/orders/order-lifecycle.md", "/persistence.md") }, /links to something that is not a module doc/);
  fails({ [MODULE]: replace("/orders/order-lifecycle.md", "/orders/nowhere.md") }, /points at nothing/);
  fails({ [LIFECYCLE]: replace("status: stable", "status: deprecated") }, /dependency Order lifecycle is marked for removal/);
});

test("guardrails file", () => {
  fails({ [GUARDRAILS]: null }, /guardrails\.md: is missing: once there is a module doc/);
  fails({ [GUARDRAILS]: replace("type: Guardrails", "type: Decision") }, /type must be Guardrails/);
  fails({ [GUARDRAILS]: replace("# Review only\n\nNone.\n", "") }, /missing section "# Review only"/);
  fails({ [GUARDRAILS]: replace("`pnpm check`\n\n", "") }, /Gate: the first line must be the gate command/);
  fails({ [GUARDRAILS]: replace("`src/<domain>/<module>/`", "`src/`") }, /Layout: the first line must be the path pattern/);
  fails({ [GUARDRAILS]: replace("- `biome.json`: the lint rules.", "- biome.json") }, /Protected: "- biome\.json" must start with a path or glob in backticks/);
  fails({ [GUARDRAILS]: replace("- `docs/architecture/guardrails.md`\n", "") }, /the guardrails protect themselves/);
  fails({ [GUARDRAILS]: replace("- `@ts-ignore`", "- ts-ignore comments") }, /must start with the marker in backticks/);
  fails({ [GUARDRAILS]: replace("# Review only\n\nNone.", "# Review only\n\nNothing yet.") }, /Review only must be a bullet list/);
  fails({ "docs/architecture/index.md": replace(/# Guardrails\n\n.*\n/, "") }, /does not list guardrails\.md under "# Guardrails"/);
});

test("rule ownership", () => {
  const unowned = replace("| `orders.partial_refund_allowed` | `evaluateRefund` |\n", "");
  fails({ [MODULE]: unowned }, /rule orders\.partial_refund_allowed is owned by no module/);
  fails({ [MODULE]: replace("orders.partial_refund_allowed", "orders.no_such_rule") }, /there is no rule orders\.no_such_rule/);
  fails({ [MODULE]: replace("orders.partial_refund_allowed", "orders.gift_card_refund") }, /orders\.gift_card_refund is retired/);
  fails(
    {
      "docs/architecture/orders/second.md": VALID[MODULE],
      "docs/architecture/orders/index.md": replace("accepted.\n", "accepted.\n* [Second](second.md) - Decides whether a refund request is accepted.\n"),
    },
    /rule orders\.refund_window is owned by 2 modules/,
  );
});

test("a draft spec's new rules wait for architecture, unless the spec is in scope", () => {
  const edits = {
    [SPEC]: replace("lifecycle: architected", "lifecycle: draft"),
    [MODULE]: replace("| `orders.partial_refund_allowed` | `evaluateRefund` |\n", ""),
  };
  assert.equal(run(edits).status, 0);
  fails(edits, /rule orders\.partial_refund_allowed is owned by no module/, ["check", "--in-scope", SPEC]);

  // A changed rule was owned before the change, so it stays owned while the spec is draft.
  fails(
    { ...edits, [MODULE]: replace("| `orders.refund_window` | `evaluateRefund` |\n", "") },
    /rule orders\.refund_window is owned by no module/,
  );
});

test("a deprecated module does not count as an owner", () => {
  fails({ [MODULE]: replace("status: stable", "status: deprecated") }, /rule orders\.refund_window is owned by no module/);
});

test("coverage prints the rule to module to seam table", () => {
  const { status, output } = run({ [MODULE]: replace("| `orders.partial_refund_allowed` | `evaluateRefund` |\n", "") }, ["coverage", "orders"]);
  assert.equal(status, 0, output);
  assert.match(output, /\| `orders\.refund_window` \| orders\/refund-policy\.md \| evaluateRefund \|/);
  assert.match(output, /\| `orders\.partial_refund_allowed` \| UNOWNED \| - \|/);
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
  assert.match(output, /## Ready to architect\n\n- orders\/order-placement\n- orders\/gift-cards: deprecated, to remove\n/);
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
  const unowned = replace(/\| Rule \| Seam \|[\s\S]*`evaluateRefund` \|\n/, "None.\n");
  assert.equal(runTickets({ [SPEC]: deprecated, [MODULE]: unowned }).status, 0);
  ticketsFail(
    { [SPEC]: deprecated, [MODULE]: unowned, [REFUND]: replace(", orders.partial_refund_allowed", "") },
    /rule orders\.partial_refund_allowed is closed by no ticket/,
  );
});

test("tickets that close no rule", () => {
  ticketsFail({ [EXTRA]: ticket("blocked_by: [01-set-up-the-gate]") }, /closes no rule, so it needs a kind/);
  ticketsFail({ [EXTRA]: ticket("kind: layer\nsubject: docs/architecture/persistence.md") }, /There is no ticket for building a layer/);
  ticketsFail({ [REFUND]: replace("blocked_by:", "kind: prefactor\nblocked_by:") }, /closes rules, so it has no kind and no subject/);
  ticketsFail({ [GATE]: replace("docs/architecture/guardrails.md", "docs/architecture/persistence.md") }, /a gate ticket's subject is/);
  ticketsFail({ [EXTRA]: ticket(`kind: removal\nsubject: ${LIFECYCLE}`) }, /must be marked for removal/);
  ticketsFail({ [EXTRA]: ticket(`kind: architecture\nsubject: ${SPEC}`) }, /subject must be an architecture doc/);
  assert.equal(runTickets({ [EXTRA]: ticket(`kind: prefactor\nsubject: ${LIFECYCLE}`) }).status, 0);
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
  ticketsFail({ [GATE]: replace("status: open", "status: done") }, /status must be open or in-progress/);
  ticketsFail({ [GATE]: replace("type: Ticket", "type: Task") }, /type must be Ticket/);
  ticketsFail({ [GATE]: null, "docs/tickets/gate.md": TICKETS[GATE], [REFUND]: replace("blocked_by: [01-set-up-the-gate]\n", "") }, /must be named <NN>-<slug>\.md/);
  ticketsFail({ [REFUND]: replace("closes: [orders.refund_window, orders.partial_refund_allowed]", "closes: orders.refund_window") }, /closes must be a list/);
});

test("an architected guardrails file needs a gate ticket", () => {
  const alone = { [GATE]: null, [REFUND]: replace("blocked_by: [01-set-up-the-gate]\n", "") };
  ticketsFail(alone, /guardrails\.md: is architected, so the gate is not in place yet: cut a gate ticket/);
  assert.equal(runTickets({ ...alone, [GUARDRAILS]: replace("lifecycle: architected", "lifecycle: implemented") }).status, 0);
});

test("tickets needs a directory that exists", () => {
  assert.equal(run({}, ["tickets"]).status, 2);
  assert.equal(run({}, ["tickets", "docs/tickets"]).status, 2);
});
