# Architecture doc format

Everything under `docs/architecture/` is an [OKF v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/tree/main/okf) bundle whose root is `docs/architecture/`.

## Layout

```
docs/architecture/
├── index.md                          # bundle root index
├── guardrails.md                     # the gate, where the code lives and how it is arranged, what is protected
├── outside-setup.md                  # the accounts at outside services, only when the code needs one
├── libraries.md                      # decision (system-wide)
├── contract-conventions.md           # decision (system-wide)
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
- **`outside-setup.md`** sits at the bundle root, only in a project whose code needs an account at an outside service.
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

## `server` database

```sql
create type order_state as enum ('placed', 'delivered', 'cancelled');

create table orders (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers (id) on delete restrict,
  state       order_state not null default 'placed',
  placed_at   timestamptz not null default now()
);

create table refunds (
  id            uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references order_items (id) on delete restrict,  -- orders.partial_refund_allowed
  amount_cents  integer not null check (amount_cents > 0),
  refunded_at   timestamptz not null default now()
);
```

## `mobile` storage

```ts
// key "draftOrder": one per device, removed once the order is placed
type DraftOrder = { items: { productId: ProductId; quantity: number }[] }
```

# Facts

- The refunds of an order never add up to more than was paid for it. The database does not check this, so every
  writer of `refunds` must.
````

### Sections

Both sections appear, in this order.

- **Stores:** everything the domain keeps between requests or launches, written in the store's own language: `create
  table` statements for a relational database, with keys, references, `not null`, `unique` and `check`; each key of a
  client's local storage with the type of its value and when it is removed. A comment names the rule a constraint
  exists for, when one does. Indexes appear only when a rule depends on them (a uniqueness, a sort order a rule
  states). A table another domain owns is referenced, never repeated.

  Nothing in a definition is left to the writer of the migration:

  - every reference says what a deletion does to it, with `on delete` on the same line;
  - a column that gets a value the writer does not give shows it as `default`, a generated id included; an id with no
    default is given by the writer;
  - a closed set of values is an enum type, declared once and named by every column that holds it, as the rule on
    closed sets of values in the `codebase-design` skill says. A `check` states ranges and conditions across columns,
    never a list of values.

  When the domain stores in more than one place (an app's database, a phone's storage), Stores has one `##` heading
  per place, named after the app in the guardrails file's Layout and the kind of store.
- **Facts:** every fact about the stored data that the definitions cannot show and a writer must respect, one bullet
  each: invariants across rows, who may change a value, what a deletion takes with it, the order in which a writer
  locks the domain's rows. `None.` when there are none. An order in which rows of several domains are locked is
  written once, in `contract-conventions.md`, never in one domain's data file.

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

# Types

```ts
type OrderState = "placed" | "delivered" | "cancelled"
type RefundRejection = "not_found" | "refund_period_expired" | "not_delivered" | "already_refunded"
type DeliveryRejection = "not_found" | "already_delivered"
type OrderSummary = { orderId: OrderId; state: OrderState; total: Money }
```

# Endpoints

## `GET /orders/{orderId}`

Signed-in customers, for their own orders.

```ts
type GetOrderResult = { kind: "found"; order: OrderSummary } | { kind: "not_found" }
```

- An order the customer may not see answers `not_found`, the same as one that does not exist.

## `POST /orders/{orderId}/refunds`

Signed-in customers, for their own orders.

```ts
type RequestRefundBody = { items: OrderItemId[] }
type RequestRefundResult =
  | { kind: "accepted"; amount: Money }
  | { kind: "rejected"; reason: RefundRejection }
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

## `POST /orders/{orderId}/delivery`

The courier service.

```ts
type MarkDeliveredBody = { deliveredAt: Instant }
type MarkDeliveredResult = { kind: "accepted" } | { kind: "rejected"; reason: DeliveryRejection }
```

- A request whose signature does not verify against the courier service's key is answered 401 and changes nothing.

# Screens

## `order/:orderId`

```ts
type OrderScreenParams = { orderId: OrderId; highlight?: OrderItemId }
```

Calls: `GET /orders/{orderId}`, `POST /orders/{orderId}/refunds`

# Notifications

## `order_delivered`

```ts
type OrderDeliveredPayload = { orderId: OrderId }
```

Sent by: `POST /orders/{orderId}/delivery`, once, when the order becomes delivered.

- Opens `order/:orderId`.

# Jobs

## Close stale carts

Every hour, on the hour, UTC. When a run is still going as the next one is due, the next one is skipped.

# Rules owned

| Rule | Entry point |
| --- | --- |
| `orders.refund_window` | `POST /orders/{orderId}/refunds` |
| `orders.partial_refund_allowed` | `POST /orders/{orderId}/refunds`, `order/:orderId` |
| `orders.delivery_notice` | `POST /orders/{orderId}/delivery`, `order_delivered` |
| `orders.stale_cart` | Close stale carts |
````

### Sections

- **Types**, optional and first: the types that several entry points of the domain share, or that another domain's
  contract uses, defined once in a code block. A type every domain uses (money, an instant, an id) is defined in
  `contract-conventions.md` instead.
- **One section per kind of entry point** the domain has, named for the kind: endpoints, screens, links, notifications,
  scheduled jobs, consumed events, command-line commands, pages. Under it, one `##` heading per entry point, named as
  the code will name it (a method and path, a route, a notification kind, a job's name). Below the heading: who may use
  it, then its contract as types in the project's language (request and result, parameters, payload), then every fact a
  caller must know, one bullet each: invariants, ordering, error modes. Business outcomes are typed results. Every
  check whose failure a caller sees is a fact: a signature, a token's audience, a nonce, a rate limit. Leave out what
  the spec already says and how the entry point works inside.

  Some kinds carry one more line, between the contract and the facts:

  - A **screen** has `Calls:` and the endpoints it calls, in backticks, separated by commas. A parameter that appears
    in its route is a path parameter; every other parameter of its type is a query parameter.
  - A **notification** has `Sent by:` and the entry points that send it, in backticks, then when.
  - A **job** says when it runs, with the time zone, and what happens when a run is still going as the next one is
    due.

  Below the facts, a **flow** is drawn when the entry point's work reaches two or more shared modules, other domains or
  outside services, and the order of the steps or what happens when one fails would otherwise be guessed: a Mermaid
  sequence diagram, with no heading of its own. Its participants are only what the architecture names: the caller,
  entry points, shared modules, stores and outside services, never an internal service. A fact the diagram shows is
  not written again as a bullet.
- **Rules owned**, always last: every rule that an entry point of this file carries, from this domain's specs or
  another's, as `<domain>.<rule_name>`, with the entry point its examples are tested at. An example falls at an entry
  point when a test of it calls, opens or observes that entry point to act or to check the outcome; an entry point used
  only to set the test up is not a place it is tested at. When a rule's examples fall on several entry points of the
  file (an endpoint and the screen that shows its outcome), name them all, separated by commas. When an example falls
  on an entry point of another entry points file, or on an operation of a shared module, name it as a link to that
  file, with the path from this file, the name in backticks inside the brackets: an order delivered by
  `POST /orders/{orderId}/delivery` shows as delivered in the customer's order list, so the rule's cell reads
  `` `POST /orders/{orderId}/delivery`, [`GET /customers/{customerId}/orders`](../customers/entry-points.md) ``.
  The rule is still owned once, by the file that holds the row. A rule owned by a shared module is listed there
  instead. Every rule in `docs/specs/` that is not retired and not in a deprecated spec is owned exactly once, by one
  entry points file or one shared module. Every entry point is named in at least one row, of its own file or, as a
  link, of another, as a place a rule is tested at: a ticket only builds what the rules it closes are tested at. An
  entry point no rule reaches is either a place to test at missing from a row, a rule missing from the specs, or not
  needed.

A screen's contract is its route and its parameters, because links, notifications and other screens open it. What it
shows and how is the spec's and the implementer's.

## Shared module file

Write one only when two or more entry points must apply the same rule in exactly the same way, and a difference between
them would be a bug: who may see what, a count shown in several places, the local time of a traveler. Every other rule
belongs to the entry point that carries it.

A block of interface that several screens show, and that must apply a rule the same way on each, is a shared module
too: the sign-in choices, with the terms a user accepts by choosing one, on a welcome screen and in a settings panel.
Its Interface is a component and its props, named after what it shows (`SignInChoices`), and the Operation column
names the component.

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

Owns every rule about who may see an order. No entry point decides it on its own; each one asks. It runs in `server`.

# Interface

```ts
canSeeOrder(viewer: Viewer, orderId: OrderId): Promise<boolean>
```

- A blocked customer never sees the other's orders, whichever entry point asks.

# Rules owned

| Rule | Operation |
| --- | --- |
| `orders.order_privacy` | `canSeeOrder`, [`GET /orders/{orderId}`](entry-points.md) |
````

### Sections

All three sections appear, in this order.

- **Purpose:** the rule the module owns and why it must be decided in one place, in one or two sentences. In a project
  with several apps, also the app it runs in.
- **Interface:** the operations every entry point calls, as signatures in the project's language, followed by every fact
  a caller must know. Every name follows the Naming section of the `codebase-design` skill. Nothing else: its
  dependencies, data and internals are the implementer's.
- **Rules owned:** every rule the module owns, from any domain's specs, with the operation its examples are tested
  at, or several separated by commas. An example that falls on an entry point, or on an operation of another shared
  module, is named as a link to that file, as in an entry points file: a customer who asks for another's order gets
  `not_found` from `GET /orders/{orderId}`, so the cell reads `` `canSeeOrder`, [`GET /orders/{orderId}`](entry-points.md) ``.
  At least one of the module's operations is named in a row, of this file or, as a link, of another: a shared module
  no rule is tested at is either a place to test at missing from a row, a rule missing from the specs, or not needed.

### What never goes in

In none of these files:

- File paths, internal services, helpers, function bodies, dependency graphs. Where a domain's code lives and how it is
  arranged is said once, in the guardrails file.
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

The libraries every domain uses are one decision file, `libraries.md`, written in the session that writes the guardrails file and extended when later work needs another. They pass the three gates by nature: no entry point hides them, so changing one touches every domain. It names each library, what it is used for, and why it was picked over the real alternative. It also says how the services the program needs beside it (a database, a queue) are started on a developer's machine: with what, and whether worktrees share them or how each gets a port of its own.

How every contract crosses a boundary is another, `contract-conventions.md`, written in the same session. Each entry
point's contract states only what is its own, so what all of them share is decided here once; left out, the first
ticket picks it by guessing and every later one copies or contradicts it. **Input** has a line for every way in that the project has, and is never left
out: an implementer who finds no rule lets the database be the first to refuse a value. Implementers are handed this file with
every ticket, so a rule every implementer must follow that no tool enforces yet (where secrets live, what a log line
may hold) is a bullet here too, added when a review finding or a decision calls for it. One bullet per subject, each
with its reason when the reason is not obvious:

```markdown
- **Results:** a business outcome is a typed result sent with 200, its `kind` first. 400 is a request that does not
  match its type, 401 a caller who is not signed in, 5xx a fault. No entry point lists these again.
- **Callers:** the app sends its session token as `Authorization: Bearer`; an outside service signs its request with
  its own key.
- **Pages:** a list takes `cursor` and `limit`, and answers `{ items, nextCursor }`, with no `nextCursor` on the last
  page.
- **Formats:** an `Instant` is an ISO 8601 string in UTC; `Money` is `{ amountCents: number; currency: string }`; every
  id is a UUID string.
- **Closed sets:** every value is written in upper case with underscores, in the store, a contract and the code:
  `'PLACED'`, `"NOT_FOUND"`.
- **Input:** nothing invalid reaches the database.
  - A request is checked against its contract type by the server's validation pipe, with the length of every text, and is
    refused with 400.
  - A form in the app shows the message beside the field and sends nothing.
  - Environment variables are checked for presence and format when the program starts. It refuses to start and names the
    variable, never its value.
  - An outside service's answer is checked before it is used. One that does not fit counts as a failed call.
- **Retries:** a request that changes something carries an `Idempotency-Key` header; the same key within 24 hours gets
  the first answer again.
- **Old app versions:** a field is only ever added. A field or an entry point that is removed keeps answering until
  the oldest app version still allowed to run no longer uses it.
```

## Guardrails file

`docs/architecture/guardrails.md` records how the project is kept honest by tools instead of by instructions: the one command that proves a change is good, where a domain's code lives and how it is arranged, and what only the user may change.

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

Type checking, linting and every test. Work is done only when it exits 0. CI runs it on each pull request merged with
the latest `main`, through a merge queue.

# Layout

`apps/<app>/src/<domain>/`

`<app>` is `server` or `mobile`. Other domains reach a domain only through `index.ts` in that folder.

- Server: a domain's folder holds `controllers/`, `services/`, `repositories/`, `entities/`, `dto/` and `utils/`, as far
  as it needs them. A controller only calls a service, and only a repository reaches the database. Files are
  `kebab-case.ts` and carry their layer: `refund-order.service.ts` holds `RefundOrderService`.
- App: a screen has a folder in `screens/`: `OrderScreen/` holds `OrderScreen.tsx`, `styles.ts`, its hooks
  (`useOrder.ts`) and its child components. What several screens of a domain share is in `components/`, what every
  domain shares in `apps/mobile/src/components/`. Components are `PascalCase.tsx`, the rest is `camelCase.ts`.
- Tests: `apps/<app>/test/unit/` and `apps/<app>/test/integration/`, each with the folders of `src/` below it, named
  `<file>.unit.test.ts` and `<file>.integration.test.ts`. Their helpers are in `test/support/`.
- Migrations: one file per change in `apps/server/migrations/`, named after its UTC timestamp.
- Language files: one per domain and language, `apps/mobile/src/<domain>/copy.<language>.json`.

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

- **Gate:** the first line is the command, alone on the line and in backticks, because skills and hooks read it from here. Below it, a sentence or two on what it runs. A project has exactly one gate: tickets, hooks and CI call this command and name no tool. CI runs it on the result of merging a pull request with the latest main branch (a merge queue), so two pull requests that pass alone cannot break main together. Write the command even if it does not exist yet; `lifecycle: architected` tells `to-tickets` to build it first.
- **Layout:** the first line is the path pattern for a domain's code, alone on the line and in backticks. `<domain>` stands for the domain's folder; every other placeholder in the pattern is explained below it, with its values. Then how other domains may reach in, and, one bullet each, how a domain adds to what every domain adds to (migrations, language files, a route table) without two pull requests touching the same lines. Then, one bullet per kind of app and one for the tests, how the code inside a domain is arranged: its folders and layers and who may call whom, what a screen is made of, how files are named and cased, where tests live and what they are called. The user chose these in the grilling; a Layout that stops at the domain's folder is not finished. Which modules, functions and components there are stays the implementer's. This is the only place in the bundle that names a code location.
- **Protected:** one bullet per path or glob, in backticks, optionally followed by why. These change only with the user's approval, never as a side effect of other work: tool configuration, the gate's own script, CI, and this file, which is always listed. Only a ticket whose subject they are changes them (the `gate` ticket, which also creates them in a new project), and the user approves the change by reviewing its pull request.
- **Banned markers:** one bullet per piece of text that switches a check off, in backticks: suppression comments, skipped tests. The gate fails when one appears in the code. `None.` when the stack has none.
- **Review only:** rules no tool can enforce yet that only a reviewer checks, one bullet each. Reviewers read this list; implementers are handed only Gate and Layout. A rule an implementer must follow goes into `contract-conventions.md`. It starts as `None.` and grows only from review findings.

### What never goes in

Rules beyond the Layout. No lint rules, no import restrictions, no other coding conventions. Where a tool can enforce a line of the Layout (the case of a file's name, who may import whom), the `gate` ticket sets it up. Any other rule lives in the configuration of the tool that enforces it, with its reason in the tool's error message, and it is added when a review finding calls for it, never designed in advance. Only a rule that no tool can enforce and only a reviewer checks lands here, under Review only.

## Outside setup file

`docs/architecture/outside-setup.md` lists what only the user can prepare: the accounts at outside services, and the keys the code reads from them. Implementers run without the user, so an account found missing halfway stops the work or leaves it untried. `to-tickets` turns each account into a ticket for the user, and `check-docs`'s `setup` command says what is still missing.

```markdown
---
type: Setup
title: Outside setup
description: The accounts at outside services the code needs, and where their keys are kept.
status: stable
lifecycle: architected
generated: { by: to-architecture/<model-id>, at: 2026-10-30T23:30:00Z }
verified:
  - { by: "human:<user-id>", at: 2026-10-30T23:40:00Z }
---

# Secrets

Kept in Bitwarden Secrets Manager, in the project `shop`, for development and test accounts only. A machine reads them
with an access token of its own in `BWS_ACCESS_TOKEN`. The live keys are kept at the host. Values that are no secret are
in `fnox-public.toml`.

# Accounts

## Payment provider

- Open a test account and turn on refunds.
- Add a webhook for refund events, sent to `/api/payments/events` at the site's address.

| Variable | What it holds |
| --- | --- |
| `PAYMENT_ACCOUNT_ID` | the test account's id, which is public |
| `PAYMENT_API_KEY` | the test account's secret key |
| `PAYMENT_WEBHOOK_SECRET` | the secret the webhook is signed with |

Needed by: `POST /orders/{orderId}/refunds`
```

### Sections

Both sections appear, in this order.

- **Secrets:** where the values are kept, in a few sentences: the provider the user chose, the place in it, and what a machine needs to read them, by name and never by value.
- **Accounts:** one `##` heading per account, named after what it is for or who runs it. Below it: what the user does there, one bullet each, in enough detail to do it in one sitting (what to turn on, which address to give); a table of the environment variables it fills, each a name in capitals and in backticks, and what it holds; and `Needed by:` with the entry points whose code calls the service or checks its keys, in backticks. A variable belongs to one account. An account needed before another can be opened (a domain before a verified return address) is listed first.

Only what the code cannot be tried without belongs here. What only a launch waits for (a lawyer's text, the live host) is not listed: it would hold up code that a marked placeholder lets anyone build and try. A value never goes in.

### `fnox.toml` and `fnox-public.toml`

The provider holds secrets only. A value that anyone may see, such as a client id, an address or a bucket's name, is in the repository.

[fnox](https://fnox.jdx.dev) reads every value, so that no project invents its own way: programs get their variables with `fnox exec -- <command>`. Which provider holds the values is the user's choice, project by project: any provider fnox has, among them Bitwarden, 1Password, a cloud's secret manager and Infisical. `to-architecture` writes both files at the project root together with the outside setup file, the one tool configuration it writes. They are committed, and between them name every variable of the file. `fnox.toml` names the secrets and where each one is, never its value:

```toml
import = ["./fnox-public.toml"]
default_provider = "vault"
redact_exec = true

[providers.vault]
type = "bitwarden-sm"
project_id = "00000000-0000-0000-0000-000000000000"

[secrets]
PAYMENT_API_KEY = { value = "PAYMENT_API_KEY" }
PAYMENT_WEBHOOK_SECRET = { value = "PAYMENT_WEBHOOK_SECRET" }
```

`fnox-public.toml` holds the values that are no secret. A value that is not known yet has no `default`, so `check-docs`'s `setup` command reports it as missing:

```toml
[secrets]
SITE_ADDRESS = { default = "http://localhost:8080", sensitive = false }
PAYMENT_ACCOUNT_ID = { sensitive = false }
```

- `redact_exec = true` keeps values out of the output an agent reads.
- `sensitive = false` leaves a public value readable in that output.
- When you cannot tell whether a value is a secret, it is one. Half of a pair of keys goes with the other half.
- The dash in `fnox-public.toml` matters: fnox takes `fnox.<name>.toml` for the file of a profile and skips the import.
- A provider that keeps the encrypted values in `fnox.toml` itself (`age`) puts them in the git history for good. Name that when the user chooses one, and check it against the project's own rule on secrets.
- The access a machine needs to the provider is given to that machine, outside the repository. The user's computer and whatever runs `implement` unattended get one each when the provider allows it, so that one can be withdrawn alone.

## Frontmatter

Data, entry points, shared module, decision, guardrails and outside setup files share the same keys.

| Key | Value |
| --- | --- |
| `type` | `Data`, `EntryPoints`, `Module`, `Decision`, `Guardrails` or `Setup` |
| `title` | Human-readable name |
| `description` | One sentence, repeated in the index |
| `tags` | Optional |
| `status` | OKF meaning: `stable` once confirmed, `deprecated` when the shared module or decision should no longer exist |
| `lifecycle` | See below |
| `generated` | `{ by: to-architecture/<model-id>, at: <ISO 8601> }`, updated on every write |
| `verified` | A one-element list with the user's confirmation, replaced each time the user confirms, never appended. Its `at` is the time it is written, so it is never earlier than `generated`'s. A doc written again before the user confirms keeps its old `verified`, and `check-docs` lists it as awaiting the user's confirmation |

### `lifecycle`

The same values as specs, so `to-tickets` can treat both the same way:

| Value | Meaning | Written by |
| --- | --- | --- |
| `architected` | The doc changed and the code does not match it yet | `to-architecture` |
| `ticketed` | Every gap between the doc and the code has a ticket | `to-tickets` |
| `implemented` | The code matches the doc at contract level | the step that verifies the implementation |

- Any edit to an architecture file sets `lifecycle: architected`, whatever it was before. There are three exceptions, because the design did not change:
  - `to-spec` renaming a rule's reference in a Rules owned table after an approved rename;
  - a ticket's pull request adding to a data file a column that only the domain's own code reads (a creation time, an outside service's id for a row). The code already matches it;
  - a ticket's pull request adding to the outside setup file an account the design missed. It opens the account's ticket itself.
- A shared module or decision file whose gaps are only partly ticketed, because the specs that need the rest were out of `to-tickets`' scope, stays `architected`.
- A data or entry points file serves many specs, and which column or entry point belongs to which spec cannot be told reliably. It becomes `ticketed` only when no spec outside `to-tickets`' scope is still `architected`.
- **Removing an entry point, a store or a column:** delete it from the doc. `to-tickets` finds it in the code and cuts a removal ticket.
- **Removing a shared module or decision:** do not delete the file. Set `status: deprecated` and `lifecycle: architected`, and state in Purpose what replaces it. `to-tickets` reads this as "remove from the code". The step that sets `implemented` deletes the file once the code no longer contains it.

### Specs

On every in-scope spec, `to-architecture` sets `lifecycle: architected` and leaves `pending` untouched. A deprecated spec keeps `status: deprecated`, which tells `to-tickets` to remove the feature. It never edits anything else in a spec, except to write a missing rule, or an existing rule's new statement or examples, that the user approves, as `to-spec`'s FORMAT.md says. On a spec it writes a rule into, it sets `generated` to `{ by: to-architecture/<model-id>, at: <ISO 8601> }` and replaces `verified` with the user's confirmation of the design, the keys `to-spec`'s FORMAT.md describes.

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

# Outside setup

* [Outside setup](outside-setup.md) - The accounts at outside services the code needs, and where their keys are kept.
```

`docs/architecture/<domain>/index.md`:

```markdown
# Orders

* [Orders data](data.md) - What the Orders domain stores.
* [Orders entry points](entry-points.md) - Every way into the Orders domain.
* [Order visibility](order-visibility.md) - Decides who may see an order; every entry point that returns an order asks it.
```
