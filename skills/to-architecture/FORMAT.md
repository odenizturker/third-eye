# Architecture doc format

Everything under `docs/architecture/` is an [OKF v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/tree/main/okf) bundle whose root is `docs/architecture/`.

## Layout

```
docs/architecture/
├── index.md                          # bundle root index
├── guardrails.md                     # the gate, where each domain's code lives, what is protected
├── libraries.md                      # decision (system-wide)
├── persistence.md                    # decision (system-wide)
├── orders/                           # same domain names as docs/specs/
│   ├── index.md
│   ├── data.md                       # what the domain stores
│   ├── entry-points.md               # every way into the domain, and the rules each carries
│   └── order-visibility.md           # shared module: a rule several entry points apply the same way
└── invoices/
    ├── index.md
    ├── data.md
    └── entry-points.md
```

The architecture fixes only what the people and agents writing the code must not guess: what is stored, every way into
the system, and the rules several entry points must apply in exactly the same way. Everything behind them (services,
internal modules, their interfaces and how they depend on each other) is the implementer's, inside the guardrails.

- **Domain folders** use the same names as `docs/specs/`. Each has one data file and one entry points file, written
  for the whole domain at once; either holds `None.` under its sections when the domain has nothing to say.
- **Shared module files** sit in the folder of the domain whose concept they decide, named after the module, in
  kebab-case. They may own rules of several domains.
- **`guardrails.md`** sits at the bundle root. There is exactly one.
- **Decision files** sit at the bundle root, named after their subject, in kebab-case. No numbers, no `decisions/`
  folder. `grill-with-docs` also writes decision files here, in the same format with `generated.by` set to
  `grill-with-docs/<model-id>`.

## Data file

````markdown
---
type: Data
title: Orders data
description: What the Orders domain stores.
status: stable
lifecycle: architected
generated: { by: to-architecture/<model-id>, at: 2026-10-30T23:30:00Z }
verified:
  - { by: "human:<user-id>", at: 2026-10-30T23:40:00Z }
---

# Stores

```sql
create table orders (
  id          uuid primary key,
  customer_id uuid not null references customers (id),
  state       text not null check (state in ('placed', 'delivered', 'cancelled')),
  placed_at   timestamptz not null
);

create table refunds (
  id            uuid primary key,
  order_item_id uuid not null unique references order_items (id),  -- orders.partial_refund_allowed
  amount_cents  integer not null check (amount_cents > 0),
  refunded_at   timestamptz not null
);
```

# Facts

- The refunds of an order never add up to more than was paid for it. The database does not check this, so every
  writer of `refunds` must.
````

### Sections

Both sections appear, in this order.

- **Stores:** everything the domain keeps between requests or launches, written in the store's own language: `create
  table` statements for a relational database, with keys, references, `not null`, `unique` and `check`; the keys and
  value types of a client's local storage. A comment names the rule a constraint exists for, when one does. Indexes
  appear only when a rule depends on them (a uniqueness, a sort order a rule states). A table another domain owns is
  referenced, never repeated.
- **Facts:** every fact about the stored data that the definitions cannot show and a writer must respect, one bullet
  each: invariants across rows, who may change a value, what a deletion takes with it. `None.` when there are none.

## Entry points file

````markdown
---
type: EntryPoints
title: Orders entry points
description: Every way into the Orders domain.
status: stable
lifecycle: architected
generated: { by: to-architecture/<model-id>, at: 2026-10-30T23:30:00Z }
verified:
  - { by: "human:<user-id>", at: 2026-10-30T23:40:00Z }
---

# Endpoints

## `POST /orders/{orderId}/refunds`

Signed-in customers, for their own orders.

```ts
type RequestRefundBody = { items: OrderItemId[] }
type RequestRefundResult =
  | { kind: "accepted"; amount: Money }
  | { kind: "rejected"; reason: "not_found" | "refund_period_expired" | "not_delivered" | "already_refunded" }
  | { kind: "failed" }
```

- Items already refunded reject the whole request; it is never partly accepted.

```mermaid
sequenceDiagram
  participant App
  participant E as POST /orders/{orderId}/refunds
  participant V as Order visibility
  participant P as Payment provider
  participant S as refunds
  App->>E: items
  E->>V: canSeeOrder
  alt cannot see
    E-->>App: rejected, not_found
  end
  E->>P: refund the amount
  alt provider fails
    E-->>App: failed, nothing stored
  end
  E->>S: store one row per item
  E-->>App: accepted
```

# Screens

## `order/:orderId`

```ts
type OrderScreenParams = { orderId: OrderId }
```

# Notifications

## `order_delivered`

```ts
type OrderDeliveredPayload = { orderId: OrderId }
```

- Opens `order/:orderId`.

# Jobs

## Close stale carts

Every hour.

# Rules owned

| Rule | Entry point |
| --- | --- |
| `orders.refund_window` | `POST /orders/{orderId}/refunds` |
| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds` |
| `orders.delivery_notice` | `order_delivered` |
| `orders.stale_cart` | Close stale carts |
````

### Sections

- **One section per kind of entry point** the domain has, named for the kind: endpoints, screens, links, notifications,
  scheduled jobs, consumed events, command-line commands, pages. Under it, one `##` heading per entry point, named as
  the code will name it (a method and path, a route, a notification kind, a job's name). Below the heading: who may use
  it, then its contract as types in the project's language (request and result, parameters, payload), then every fact a
  caller must know, one bullet each: invariants, ordering, error modes. Business outcomes are typed results. Leave out
  what the spec already says and how the entry point works inside.

  Below the facts, a **flow** is drawn when the entry point's work reaches two or more shared modules, other domains or
  outside services, and the order of the steps or what happens when one fails would otherwise be guessed: a Mermaid
  sequence diagram, with no heading of its own. Its participants are only what the architecture names: the caller,
  entry points, shared modules, stores and outside services, never an internal service. A fact the diagram shows is
  not written again as a bullet.
- **Rules owned**, always last: every rule that an entry point of this file carries, from this domain's specs or
  another's, as `<domain>.<rule_name>`, with the entry point its examples are tested at. When a rule's examples fall
  on several entry points of the file (an endpoint and the screen that shows its outcome), name them all, separated
  by commas. A rule owned by a shared module is listed there instead. Every rule in `docs/specs/` that is not retired
  and not in a deprecated spec is owned exactly once, by one entry points file or one shared module.

A screen's contract is its route and its parameters, because links, notifications and other screens open it. What it
shows and how is the spec's and the implementer's.

## Shared module file

Write one only when two or more entry points must apply the same rule in exactly the same way, and a difference between
them would be a bug: who may see what, a count shown in several places, the local time of a traveler. Every other rule
belongs to the entry point that carries it.

````markdown
---
type: Module
title: Order visibility
description: Decides who may see an order; every entry point that returns an order asks it.
status: stable
lifecycle: architected
generated: { by: to-architecture/<model-id>, at: 2026-10-30T23:30:00Z }
verified:
  - { by: "human:<user-id>", at: 2026-10-30T23:40:00Z }
---

# Purpose

Owns every rule about who may see an order. No entry point decides it on its own; each one asks.

# Interface

```ts
canSeeOrder(viewer: Viewer, orderId: OrderId): Promise<boolean>
```

- A blocked customer never sees the other's orders, whichever entry point asks.

# Rules owned

| Rule | Operation |
| --- | --- |
| `orders.order_privacy` | `canSeeOrder` |
````

### Sections

All three sections appear, in this order.

- **Purpose:** the rule the module owns and why it must be decided in one place, in one or two sentences.
- **Interface:** the operations every entry point calls, as signatures in the project's language, followed by every fact
  a caller must know. Every name follows the Naming section of the `codebase-design` skill. Nothing else: its
  dependencies, data and internals are the implementer's.
- **Rules owned:** every rule the module owns, from any domain's specs, with the operation its examples are tested
  at, or several separated by commas.

### What never goes in

In none of these files:

- File paths, internal services, helpers, function bodies, dependency graphs. Where a domain's code lives is said once,
  in the guardrails file.
- History: no "new", "changed" or "previously". The doc holds the latest decision only. What changed is visible from
  the spec's `pending` map and the `lifecycle` fields.
- Rejected alternatives, unless someone would otherwise propose them again. Then one line: what and why not.
- What a spec not architected yet will add. Only the specs architected so far are designed. A stand-in for a screen
  or a service that a later spec builds is the implementer's. A fact about stored data that every later writer must
  respect goes into Facts now.

## Decision file

```markdown
---
type: Decision
title: Inter-domain communication
description: Domains talk to each other through domain events, never through direct calls.
status: stable
lifecycle: architected
generated: { by: to-architecture/<model-id>, at: 2026-10-30T23:30:00Z }
verified:
  - { by: "human:<user-id>", at: 2026-10-30T23:40:00Z }
---

Orders and Invoices are deployed and changed by different people, so a module in one domain never calls a module in another directly; it publishes a domain event and the other domain reacts. Synchronous calls were rejected because a failing Invoices deploy would block order placement.
```

A decision file is one to three paragraphs: the context, the decision, and why. When the why rests on a research file under `docs/research/`, link it in that sentence. Write one only for a **system-wide** decision that passes all three gates:

1. **Hard to reverse:** changing your mind later has a real cost.
2. **Surprising without context:** a future reader would wonder why it was done this way.
3. **The result of a real trade-off:** there were genuine alternatives, and this one was picked for specific reasons.

A decision about one domain's stores goes into its data file's Facts, one about a single entry point into its facts,
and one about a shared module into its Purpose, not into a decision file.

The libraries every domain uses are one decision file, `libraries.md`, written in the session that writes the guardrails file and extended when later work needs another. They pass the three gates by nature: no entry point hides them, so changing one touches every domain. It names each library, what it is used for, and why it was picked over the real alternative.

## Guardrails file

`docs/architecture/guardrails.md` records how the project is kept honest by tools instead of by instructions: the one command that proves a change is good, where a domain's code lives, and what only the user may change.

```markdown
---
type: Guardrails
title: Guardrails
description: The gate command, where each domain's code lives, and what only the user may change.
status: stable
lifecycle: architected
generated: { by: to-architecture/<model-id>, at: 2026-10-30T23:30:00Z }
verified:
  - { by: "human:<user-id>", at: 2026-10-30T23:40:00Z }
---

# Gate

`pnpm check`

Type checking, linting and every test. Work is done only when it exits 0.

# Layout

`src/<domain>/`

Other domains reach a domain only through `index.ts` in that folder.

# Protected

- `package.json`: holds the gate command.
- `biome.json`
- `tsconfig.json`
- `.github/workflows/`
- `docs/architecture/guardrails.md`

# Banned markers

- `@ts-ignore`
- `biome-ignore`
- `.skip(`

# Review only

- A test's assertions are never weakened to make it pass.
```

### Sections

All five sections appear, in this order.

- **Gate:** the first line is the command, alone on the line and in backticks, because skills and hooks read it from here. Below it, a sentence or two on what it runs. A project has exactly one gate: tickets, hooks and CI call this command and name no tool. Write the command even if it does not exist yet; `lifecycle: architected` tells `to-tickets` to build it first.
- **Layout:** the first line is the path pattern for a domain's code, alone on the line and in backticks. `<domain>` stands for the domain's folder. Below it, how other domains may reach in. How the code inside a domain is split is the implementer's. This is the only place in the bundle that names a code location.
- **Protected:** one bullet per path or glob, in backticks, optionally followed by why. These change only with the user's approval, never as a side effect of other work: tool configuration, the gate's own script, CI, and this file, which is always listed. Only a ticket whose subject they are changes them (the `gate` ticket, which also creates them in a new project), and the user approves the change by reviewing its pull request.
- **Banned markers:** one bullet per piece of text that switches a check off, in backticks: suppression comments, skipped tests. The gate fails when one appears in the code. `None.` when the stack has none.
- **Review only:** rules no tool can enforce yet, one bullet each. Reviewers read this list; implementers are not handed it. It starts as `None.` and grows only from review findings.

### What never goes in

Rules. No lint rules, no import restrictions, no coding conventions. A rule lives in the configuration of the tool that enforces it, with its reason in the tool's error message, and it is added when a review finding calls for it, never designed in advance. Only a rule that no tool can enforce lands here, under Review only.

## Frontmatter

Data, entry points, shared module, decision and guardrails files share the same keys.

| Key | Value |
| --- | --- |
| `type` | `Data`, `EntryPoints`, `Module`, `Decision` or `Guardrails` |
| `title` | Human-readable name |
| `description` | One sentence, repeated in the index |
| `tags` | Optional |
| `status` | OKF meaning: `stable` once confirmed, `deprecated` when the shared module or decision should no longer exist |
| `lifecycle` | See below |
| `generated` | `{ by: to-architecture/<model-id>, at: <ISO 8601> }`, updated on every write |
| `verified` | A one-element list with the user's confirmation, replaced on every write |

### `lifecycle`

The same values as specs, so `to-tickets` can treat both the same way:

| Value | Meaning | Written by |
| --- | --- | --- |
| `architected` | The doc changed and the code does not match it yet | `to-architecture` |
| `ticketed` | Every gap between the doc and the code has a ticket | `to-tickets` |
| `implemented` | The code matches the doc at contract level | the step that verifies the implementation |

- Any edit to an architecture file sets `lifecycle: architected`, whatever it was before. The one exception is `to-spec` renaming a rule's reference in a Rules owned table after an approved rename: the design did not change, so the `lifecycle` stays.
- A file whose gaps are only partly ticketed, because the specs that need the rest were out of `to-tickets`' scope, stays `architected`.
- **Removing an entry point, a store or a column:** delete it from the doc. `to-tickets` finds it in the code and cuts a removal ticket.
- **Removing a shared module or decision:** do not delete the file. Set `status: deprecated` and `lifecycle: architected`, and state in Purpose what replaces it. `to-tickets` reads this as "remove from the code". The step that sets `implemented` deletes the file once the code no longer contains it.

### Specs

On every in-scope spec, `to-architecture` sets `lifecycle: architected` and leaves `pending` untouched. A deprecated spec keeps `status: deprecated`, which tells `to-tickets` to remove the feature. It never edits anything else in a spec.

## Index files

Index files have no frontmatter, except the bundle root, which declares the OKF version. Each entry's description is the `description` from the linked file's frontmatter.

`docs/architecture/index.md`:

```markdown
---
okf_version: "0.2"
---

# Domains

* [Orders](orders/) - Placing, changing, cancelling and refunding orders
* [Invoices](invoices/) - Issuing and correcting invoices

# Decisions

* [Inter-domain communication](inter-domain-communication.md) - Domains talk to each other through domain events, never through direct calls.
* [Persistence](persistence.md) - One Postgres database, one schema per domain.

# Guardrails

* [Guardrails](guardrails.md) - The gate command, where each domain's code lives, and what only the user may change.
```

`docs/architecture/<domain>/index.md`:

```markdown
# Orders

* [Orders data](data.md) - What the Orders domain stores.
* [Orders entry points](entry-points.md) - Every way into the Orders domain.
* [Order visibility](order-visibility.md) - Decides who may see an order; every entry point that returns an order asks it.
```
