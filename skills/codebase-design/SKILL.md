---
name: codebase-design
description: Shared vocabulary and rules for designing deep modules behind the architecture's contracts: interfaces, seams, adapters, dependency categories, testability, the naming rule, when a comment is written, one job per function and per file, and closed sets of values as enums. Use when implementing a ticket and shaping the modules behind an entry point, when designing a shared module's interface, when looking for deepening opportunities, or when another skill needs the deep-module vocabulary or the naming rule.
---

# Codebase design

The goal is **deep modules**: a lot of behaviour behind a small interface, placed at a clean seam, testable through that interface. That gives callers leverage, maintainers locality, and agents a codebase they can navigate and verify.

## Vocabulary

Use these terms exactly in conversation, in code review and in survey reports. Do not substitute "component", "service", "API" or "boundary". The architecture docs keep their own terms (store, entry point, shared module) and name no internal module.

- **Module:** anything with an interface and an implementation. Scale-agnostic on purpose: a function, a class, a package, or a slice spanning several tiers.
- **Interface:** everything a caller must know to use the module correctly. Not just the type signature: also invariants, ordering constraints, error modes, required configuration and performance characteristics.
- **Implementation:** the code inside a module.
- **Depth:** leverage at the interface: how much behaviour a caller, or a test, can exercise per unit of interface it has to learn. A module is **deep** when a lot of behaviour sits behind a small interface, and **shallow** when its interface is nearly as complex as its implementation.
- **Seam:** a place where behaviour can be altered without editing in that place; the location where a module's interface lives. Where the seam goes is a design decision of its own, separate from what goes behind it.
- **Adapter:** a concrete thing that satisfies an interface at a seam. The word describes a role (which slot it fills), not what is inside.
- **Leverage:** what callers get from depth: more capability per unit of interface. One implementation pays back across every call site and every test.
- **Locality:** what maintainers get from depth: change, bugs, knowledge and verification concentrate in one place instead of spreading across callers.

## Deep versus shallow

```
Deep module                         Shallow module (avoid)
┌─────────────────────┐             ┌─────────────────────────────────┐
│   Small interface   │             │         Large interface         │
├─────────────────────┤             ├─────────────────────────────────┤
│                     │             │  Thin implementation            │
│  Deep implementation│             └─────────────────────────────────┘
│                     │
└─────────────────────┘
```

When shaping an interface, ask:

- Can it have fewer entry points?
- Can the parameters be simpler?
- Can more of the complexity move inside?

## Principles

- **Depth belongs to the interface, not the implementation.** A deep module may be built from small, swappable internal parts. Those parts are not its interface. A module can have **internal seams**, used only by its own tests, as well as the **external seam** at its interface. Never expose an internal seam through the interface just because a test uses it.
- **The deletion test.** Imagine deleting the module. If the complexity disappears, it was a pass-through and should go. If the complexity reappears in every caller, it was earning its keep.
- **The interface is the test surface.** Callers and tests cross the same seam. If a test needs to reach past the interface, the module has the wrong shape.
- **One adapter means a hypothetical seam; two adapters mean a real one.** Do not introduce a seam unless something actually varies across it, typically a production adapter and a test adapter.
- **Highest seam, fewest seams.** Prefer an existing seam to a new one, and the highest seam that still runs fast. The ideal number of seams for a feature is one.

## Naming

A name in an interface is read far more often than it is written, and mostly away from its module: at a call site, in a search result, in a ticket. Name every operation, type, field and parameter of an interface so that it explains itself there. The rule covers every operation, type, field and parameter a caller sees: an entry point's contract and a shared module's Interface in the architecture docs, and the interface of every module the implementer writes. Names behind an interface are free.

- **An operation is a verb and its object:** what it does, and what it acts on or answers. `cancelOrder`, `getRefundTotal`, `rateDriver`. Never a bare noun (`refunds`) and never a bare verb (`cancel`, `rate`, `update`).
- **The object is always named,** also when it is the module's own name: `OrderLifecycle.cancelOrder`, not `OrderLifecycle.cancel`. The name has to stand without its module.
- **The object is a glossary term** wherever the glossary has one.
- **A read says that it reads.** `get` answers one thing, `list` an open-ended collection and `count` a number of things. A yes/no answer is a question: `isOrderRefundable`, `hasOpenOrders`, `canCancelOrder`. A project may add read verbs of its own.
- **One verb, one meaning.** A verb means the same thing wherever a project uses it: if `get` changes nothing in one module, it changes nothing in any.
- **A field or parameter is a noun that says what it holds** without its surroundings: `deliveredAt`, not `at`; `customerId`, not `id`.
- **A yes/no value reads as a question:** `isLocked`, not `locked`.
- **A name is whole words that say what it holds:** `ProductWithPrice` for a product's id and its price,
  `orderItemCount`, `ShippingAddress`. A reader who does not know the module can tell what the value is.
- **A verb is never a word the glossary uses for a thing:** where an order is a thing, a customer buys with
  `placeOrder`, and `orderItems` is the items of an order.
- **A component is named after what it shows:** `SignInChoices`, `OrderSummaryCard`. It is the one kind of interface
  that is no operation, so it takes no verb.
- **A handler is named after the event it answers:** `onOrderPlaced`, `onSessionChange`. `on` and the event take the
  place of a verb, both for the handler, called by whoever raises the event, and for the operation callers use by name
  to register one: `onSessionChange(clear)`.

Casing follows the project's language. `check-docs` reports an operation whose name is a single word, and a name in the architecture docs that holds a common abbreviation or catch-all word (`Ref`, `Info`, `Util` and the like); whether a name of several words is a verb and its object is for you and the user to judge.

## Comments

A comment is written only when it says something the reader needs and the code cannot show. When a comment seems needed to follow the code, change the code first: a better name, a named value, a function of its own. The rule covers every comment, one above a function or a type and one in a test too.

Worth a comment:

- **How something outside behaves:** `// The provider sends an amount of zero as an empty text.`
- **Why the plain way is not taken:** `// Not in parallel: the provider refuses a second request while one is open.`
- **What breaks elsewhere:** `// Longer than the server's own timeout, or a payment that worked is told as failed.`
- **What an empty stand-in waits for:** `// Empty until #42.`

`/** Cancels the order. */` above `cancelOrder` says nothing new, so it is left out. A reason that a test can hold is better kept there: the test fails when somebody forgets it.

## One job per function

A function does one job, or it orchestrates: it calls, in order, the functions that do the jobs, and holds none of their logic. `checkOut` calls `reserveStock`, `chargePayment` and `placeOrder`; reading it shows those calls, not how stock is reserved. Each job is then read, changed and tested on its own, and the orchestrator is tested for the order of its calls and what it does when one fails.

- An operation that does a different job depending on the shape of a parameter is two operations: `addAddress(address: NewAddress)` and `updateAddress(addressId: AddressId, address: NewAddress)`, not `saveAddress(address: NewAddress | { addressId: AddressId })`.
- This is not a reason for shallow modules: the jobs and their orchestrator can all sit behind one small interface.

## One job per file

A file defines one thing, a function, a class, a component or a set of constants that belong together, and is named after it: `requestRefund.ts`, `OrderSummaryCard.tsx`. What only that thing uses, such as the type of its parameters, stays beside it. As soon as a second file uses it, it gets a file of its own. A reader then finds a thing by its file's name, and two pull requests rarely touch the same file.

- Files that belong together share a folder named after what they do together. A file that gathers the folder's interface for its callers (an `index.ts`) only exports.
- The rule covers test helpers too: `placeDeliveredOrder.ts` and `fakePaymentProvider.ts`, not one `helpers.ts`.
- A file's size says nothing about its module's: a deep module is a folder of small files behind one interface.
- Where the project's Layout or its framework asks for something else, that wins.

## Code never reads the docs

The program, its tests and the gate's own checks run the same when `docs/` is not there. What they need from a doc they hold themselves: a test repeats the values of its example, and a check holds its own list of what it checks. A doc can then be reworded, moved or split without breaking a build. The one tool that reads the docs is one that checks the docs themselves, such as `check-docs`.

## Closed sets of values

A closed set of values is an enum: declared once, under a name, and named wherever it appears, in a store, a contract, a field, a parameter or a result's reason. The reader sees what the value can be in one place, and the compiler or the database refuses any other.

- In a relational store it is an enum type: `create type order_state as enum ('placed', 'delivered', 'cancelled')`, used as the column's type. A `check` constraint lists no values.
- In code it is the language's checked form of a named set. In TypeScript it is a named union of string literals, `type OrderState = "placed" | "delivered" | "cancelled"`: never the `enum` keyword, which type stripping cannot run, and never a type inferred from a validation schema. A schema that checks input at a boundary (a request, environment variables) is checked against the named type, not the other way round.
- How the values are written, `PLACED` or `placed`, is the project's to say, in `contract-conventions.md`. The examples in these skills choose nothing.
- The `kind` that tells the cases of a result apart is the one exception: the result's own type already names its cases.

## Designing for testability

1. **Accept dependencies, don't create them.**

   ```ts
   // Testable
   function processOrder(order: Order, gateway: PaymentGateway) {}

   // Hard to test
   function processOrder(order: Order) {
     const gateway = new StripeGateway();
   }
   ```

2. **Return results, don't produce side effects.**

   ```ts
   // Testable
   function calculateDiscount(cart: Cart): Discount {}

   // Hard to test
   function applyDiscount(cart: Cart): void {
     cart.total -= discount;
   }
   ```

3. **Small surface area.** Fewer entry points need fewer tests; simpler parameters need simpler setup.

## Dependency categories

Classify every dependency of a module. The category decides how the module is tested across its seam. It is the implementer's and is never written into an architecture doc.

1. **In-process:** pure computation or in-memory state, no I/O. Test directly through the interface. No adapter needed.
2. **Local-substitutable:** a dependency with a local stand-in that runs in the test suite (an in-memory or embedded database, an in-memory filesystem). Test with the stand-in. The seam is internal; no port at the external interface.
3. **Remote but owned:** your own services across a network boundary. Define a **port** at the seam; the module owns the logic and the transport is injected as an adapter: HTTP, gRPC or queue in production, in-memory in tests.
4. **True external:** third-party services you don't control (payment providers, email, SMS). The module takes the dependency as an injected port; tests use a fake adapter.

## Testing strategy: replace, don't layer

- Tests assert on observable outcomes through the interface, never on internal state.
- Tests must survive internal refactors. A test that has to change when the implementation changes is testing past the interface.
- When shallow modules are merged into a deep one, write tests at the new interface and delete the old tests on the shallow parts. Do not keep both layers.
- A spec rule's examples become tests at the owner its Rules owned row names (an entry point, or a shared module's operation), titled with `[<domain>.<rule_name>]`.

## Design it twice

When a module's interface could take genuinely different shapes, design it several ways in parallel before choosing: see [DESIGN-IT-TWICE.md](DESIGN-IT-TWICE.md).

---

_Credit: adapted from [Matt Pocock](https://github.com/mattpocock)'s [`codebase-design`](https://github.com/mattpocock/skills/tree/main/skills/engineering/codebase-design) skill in [mattpocock/skills](https://github.com/mattpocock/skills) (commit `a496f55`), which builds on John Ousterhout's *A Philosophy of Software Design* and Michael Feathers' *Working Effectively with Legacy Code*. Used under the MIT License: see [LICENSE](./LICENSE)._
