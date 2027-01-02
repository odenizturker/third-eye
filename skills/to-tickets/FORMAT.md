# Ticket format

A ticket says **which work belongs together and what must come first**. Nothing else: what to build is in the spec, how
it is shaped is in the architecture docs, and how to write it is the implementer's call.

## Fields

| Field            | Value                                                                                                                    |
|------------------|--------------------------------------------------------------------------------------------------------------------------|
| Title            | A short name for what works once the ticket is done, in the glossary's terms                                             |
| Closes           | The rules this ticket closes, as `<domain>.<rule_name>`                                                                  |
| Kind and subject | Only on a ticket that closes no rule. See below                                                                          |
| Blocked by       | The tickets that must be done before this one can start. Empty when it can start now                                     |
| Status           | `open` when cut, `in-progress` while someone is implementing it, `needs-architecture` when the implementer found the contract wrong, `needs-decision` while a follow-up waits for the user. A finished ticket is deleted (local) or closed (GitHub) |

A ticket has no description, no acceptance criteria, no pointer into the architecture docs, no file paths and no code.
Each of those already lives somewhere else, and a copy here would drift from it. A follow-up is the one ticket that says
in its own words what it is for, because nothing else does. A setup ticket is the one kind the user does, not an
implementer.

## Reading a ticket

Everything an implementer needs follows from the rules a ticket closes:

- **What to build:** each rule's statement and examples in its spec. The spec's `pending` map says whether the rule is
  `new`, `changed` or `retired`; with no `pending` map every rule is new, and in a deprecated spec every rule is
  retired.
- **The contract:** the entry point or shared module that owns the rule, found through the Rules owned tables
  (`check-docs`'s `coverage` command prints them), with any entry point or operation of another file that its row
  links to, the data file of its domain, and the shared modules, stores and flow that its entry point names.
  Everything behind them is the implementer's.
- **How to shape the code behind it:** the `codebase-design` skill: its vocabulary, its design rules and its naming
  rule, inside the Layout of the guardrails file.
- **Where the code goes and how it is checked:** the Layout and Gate sections of `docs/architecture/guardrails.md`.
- **How every contract crosses a boundary:** `docs/architecture/contract-conventions.md`.
- **What the whole system has decided:** `docs/architecture/libraries.md`, which says what each library is used for, and
  every other decision file that `docs/architecture/index.md` lists and the ticket touches.

The contract is read-only for the implementer. When it cannot carry a rule, or is wrong, the implementer stops, sets
the ticket's status to `needs-architecture` with the reason, and leaves the contract to `to-architecture`. The one
changes allowed, in the same pull request, are a column only the domain's own code reads (a creation time, an outside
service's id for a row), added to the data file, and an account the design missed, added to the outside setup file. A ticket's pull request never changes a `lifecycle`.

## Done

The same for every ticket, so it is written here once and never on a ticket:

- For every rule the ticket closes, each example in the spec has a test at the place named in Rules owned where it
  falls, in the owner's file or in another file the row links to, titled `[<domain>.<rule_name>] ...`: at least as
  many tests as the rule has examples that state this feature's outcome. A pointer (`situation → see [<spec>](...)`,
  see to-spec's FORMAT.md) is tested with the rule it points to.
- Each test goes through the contract, the way a caller would: an endpoint over HTTP against a real database; a screen
  opened at its route, with the network faked at its edge; a shared module through its Interface; a job by running
  it. Only outside services are faked.
- For every retired rule the ticket closes, the behaviour is gone and no test title references the rule.
- For a ticket that closes no rule, the code matches its subject doc. For a follow-up, what its Why asks for is there.
- For a setup ticket, only this: `check-docs`'s `setup` command calls its account set up. The user puts the secrets into the provider,
  with `fnox set <NAME>` or on the provider's own site, and the values that are no secret into `fnox-public.toml`, and
  closes the ticket.
- The gate command exits 0.

## Tickets that close no rule

Allowed in six cases only. Each names its `kind` and its `subject`, an architecture doc given as a path from the
project root; a follow-up's subject may be any file.

| Kind           | When                                                                                                               | Subject                                  |
|----------------|--------------------------------------------------------------------------------------------------------------------|------------------------------------------|
| `gate`         | The gate command, the protected files or the banned markers in the guardrails file are not in place yet; in a new project this ticket creates them, and its pull request is the user's approval | `docs/architecture/guardrails.md` |
| `prefactor`    | Existing code has to be reshaped before a slice can land: make the change easy, then make the easy change | The architecture doc the code is moved towards |
| `architecture` | An architecture-only change with no rule behind it: splitting a table, merging two endpoints, a step of a wide refactor | The data, entry points, shared module or decision doc that changed |
| `removal`      | A shared module or decision is marked for removal, or the code has an entry point, store or column the docs no longer list | The doc with `status: deprecated`, or the data or entry points file it was deleted from |
| `follow-up`    | `implement` met work that no open ticket holds, or a question for the user. Only `implement` opens one             | The file or doc it is about              |
| `setup`        | The code needs an account at an outside service that is not set up yet. The user does it, never `implement`        | `docs/architecture/outside-setup.md`, with the `account` it sets up |

A follow-up also has a **Why**: what has to be done or decided and what happens if it is not, in at most three
sentences, ending with the ticket or pull request it was met in. "Order numbers are sorted as text, so 10 comes before 9
in the export. Met in #41." Its status is `open` when the work is clear, and `needs-decision` when the user has to answer
first: a question, or a change to a protected file or to the contract. It then also has a **Recommendation**: the answer
the implementer would choose and why, in one or two sentences, so that "yes" is enough of an answer. The answer is written on the ticket (a comment on
the issue, in `why` in a local file) and its status becomes `open`; an answer that changes the contract goes to
`to-architecture` instead.

Anything else closes at least one rule. In particular there is no ticket for building a layer ("create the
repositories", "set up the controllers"): new infrastructure is built by the first slice that needs it.

## Local tickets

When the project has no GitHub remote, tickets are files under `docs/tickets/`, one per ticket, named `<NN>-<slug>.md`:
a number and the title in kebab-case. Number in dependency order, blockers first, continuing from the highest number
already there.

```markdown
---
type: Ticket
title: Refund part of a delivered order
status: open
closes: [orders.refund_window, orders.partial_refund_allowed]
blocked_by: [01-set-up-the-gate]
---
```

A ticket the implementer stopped on:

```markdown
---
type: Ticket
title: Refund part of a delivered order
status: needs-architecture
reason: "POST /orders/{orderId}/refunds has no result for an order paid with a gift card."
closes: [orders.refund_window, orders.partial_refund_allowed]
---
```

A ticket that closes no rule:

```markdown
---
type: Ticket
title: Set up the gate
status: open
kind: gate
subject: docs/architecture/guardrails.md
---
```

A follow-up that waits for the user:

```markdown
---
type: Ticket
title: Decide how long an export file is kept
status: needs-decision
kind: follow-up
subject: docs/architecture/orders/data.md
why: "Export files are never deleted, so a customer's addresses stay in storage for good. Met in 02-refund-part-of-a-delivered-order."
recommendation: "Delete them after 7 days: an export can always be made again."
---
```

A ticket for the user, to set up an account:

```markdown
---
type: Ticket
title: Set up the payment provider
status: open
kind: setup
subject: docs/architecture/outside-setup.md
account: Payment provider
---
```

- `closes` and `kind`/`subject` never appear together. `blocked_by` is omitted when nothing blocks the ticket.
- `reason` appears only with `status: needs-architecture`, and always with it.
- `why` appears only with `kind: follow-up`, and always with it. So does `status: needs-decision`, when the user has to
  answer first, and `recommendation` always comes with that status. It may stay once the user has answered.
- `account` appears only with `kind: setup`, and always with it: an account of the outside setup file.
- `blocked_by` names other tickets by file name without `.md`.
- The file has frontmatter and no body.
- `docs/tickets/` has no index. A finished ticket's file is deleted; git keeps the history.

## GitHub issues

When the project has a GitHub remote and `gh` works, tickets are issues with the label `ticket`. The same fields, as
lines in the issue body:

```markdown
**Closes:** `orders.refund_window`, `orders.partial_refund_allowed`

**Blocked by:** #12
```

```markdown
**Kind:** gate

**Subject:** docs/architecture/guardrails.md
```

```markdown
**Kind:** follow-up

**Subject:** apps/server/src/orders/export.ts

**Why:** Order numbers are sorted as text, so 10 comes before 9 in the export. Met in #41.
```

```markdown
**Kind:** setup

**Subject:** docs/architecture/outside-setup.md

**Account:** Payment provider
```

- The title is the issue title. The status is the issue's state: open, open with the label `in-progress`,
  `needs-architecture` or `needs-decision`, or closed. The reason for `needs-architecture` is a comment on the issue.
- A `needs-decision` follow-up has a `**Recommendation:**` line after its Why.
- A setup ticket also has the label `setup`, so that the user finds what waits for them, and whatever picks the next
  ticket to implement passes over it.
- Leave out the Blocked by line when nothing blocks the ticket.
- The body holds these lines and nothing else.

## The draft

Before anything is published, the whole set is written as local ticket files (the format above) and checked with
`check-docs`'s `tickets` command. For local tickets the draft directory is `docs/tickets/` itself. For GitHub it is a
fresh directory under the OS temp dir, and each issue is then created from its file.

The check holds for every draft:

- Every rule in an in-scope spec that still needs work is closed by exactly one ticket, and no rule is closed by two.
- Every rule a ticket closes exists and needs work: its spec is `architected` or `ticketed`, and the rule is in the
  `pending` map when there is one.
- A ticket closes rules or has a `kind` and `subject`, never both and never neither. A `gate` ticket's subject is the
  guardrails file; a `removal` ticket's subject is marked for removal, or is a data or entry points file.
  A `setup` ticket's subject is the outside setup file, and no account has two.
- Every `blocked_by` entry is another ticket in the draft or an issue number, and the blocking edges form no cycle.
- If the guardrails file is `architected`, the draft holds a `gate` ticket.
