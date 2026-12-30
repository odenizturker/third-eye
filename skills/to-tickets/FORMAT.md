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
| Status           | `open` when cut, `in-progress` while someone is implementing it, `needs-architecture` when the implementer found the contract wrong. A finished ticket is deleted (local) or closed (GitHub) |

A ticket has no description, no acceptance criteria, no pointer into the architecture docs, no file paths and no code.
Each of those already lives somewhere else, and a copy here would drift from it.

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
- **A scenario ticket's flow:** its subject, a scenario in the Scenarios section of the same file, with the command
  that runs it.
- **How every contract crosses a boundary:** `docs/architecture/contract-conventions.md`.

The contract is read-only for the implementer. When it cannot carry a rule, or is wrong, the implementer stops, sets
the ticket's status to `needs-architecture` with the reason, and leaves the contract to `to-architecture`. The one
change allowed is a column only the domain's own code reads (a creation time, an outside service's id for a row),
added to the data file in the same pull request. A ticket's pull request never changes a `lifecycle`.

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
- For a ticket that closes no rule, the code matches its subject doc. For a `scenario` ticket, a test walks the
  scenario's steps in order, and the scenarios command passes.
- The gate command exits 0.

## Tickets that close no rule

Allowed in five cases only. Each names its `kind` and its `subject`, an architecture doc given as a path from the
project root, or for a `scenario` one scenario in it.

| Kind           | When                                                                                                               | Subject                                  |
|----------------|--------------------------------------------------------------------------------------------------------------------|------------------------------------------|
| `gate`         | The gate command, the command that runs the scenarios, the protected files or the banned markers in the guardrails file are not in place yet; in a new project this ticket creates them, and its pull request is the user's approval | `docs/architecture/guardrails.md` |
| `prefactor`    | Existing code has to be reshaped before a slice can land: make the change easy, then make the easy change | The architecture doc the code is moved towards |
| `architecture` | An architecture-only change with no rule behind it: splitting a table, merging two endpoints, a step of a wide refactor | The data, entry points, shared module or decision doc that changed |
| `removal`      | A shared module or decision is marked for removal, or the code has an entry point, store or column the docs no longer list | The doc with `status: deprecated`, or the data or entry points file it was deleted from |
| `scenario`     | The draft closes a rule that a step of a scenario in the guardrails file names. Its pull request writes that scenario's end-to-end test and nothing else | `docs/architecture/guardrails.md#<anchor>`, the GitHub anchor of the scenario's `##` heading: lower case, punctuation dropped, each space a hyphen |

A `scenario` ticket is blocked by every ticket in the draft that closes a rule its steps name, directly or through
other tickets. When the draft closes none of a scenario's rules, the scenario gets no ticket.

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

A scenario ticket:

```markdown
---
type: Ticket
title: Refund part of a delivered order, end to end
status: open
kind: scenario
subject: docs/architecture/guardrails.md#refund-part-of-a-delivered-order
blocked_by: [02-refund-part-of-a-delivered-order]
---
```

- `closes` and `kind`/`subject` never appear together. `blocked_by` is omitted when nothing blocks the ticket.
- `reason` appears only with `status: needs-architecture`, and always with it.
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

- The title is the issue title. The status is the issue's state: open, open with the label `in-progress` or
  `needs-architecture`, or closed. The reason for `needs-architecture` is a comment on the issue.
- Leave out the Blocked by line when nothing blocks the ticket.
- A `scenario` ticket's Subject line holds the path with its anchor, as in the local file:
  `docs/architecture/guardrails.md#refund-part-of-a-delivered-order`.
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
  guardrails file; a `removal` ticket's subject is marked for removal, or is a data or entry points file; a `scenario`
  ticket's subject is a scenario of the guardrails file, and no two tickets have the same one.
- Every scenario whose steps name a rule a ticket in the draft closes has a `scenario` ticket in the draft, and that
  ticket is blocked, directly or through other tickets, by every ticket that closes such a rule.
- Every `blocked_by` entry is another ticket in the draft or an issue number, and the blocking edges form no cycle.
- If the guardrails file is `architected`, the draft holds a `gate` ticket.
