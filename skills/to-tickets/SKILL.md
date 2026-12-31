---
name: to-tickets
description: "Cut tickets from the gap between the architecture docs and the code: vertical slices that each close whole spec rules and declare what blocks them, published as GitHub issues or as files under docs/tickets/."
disable-model-invocation: true
---

# To Tickets

Turn the work that specs and architecture docs describe, and the code does not do yet, into **tickets**: vertical slices, each closing whole rules, each declaring the tickets that **block** it.

A ticket only groups and orders work. It carries a title, the rules it closes, its blockers and a status, and nothing about how to build it: no description, no acceptance criteria, no file paths, no classes to create. What to build is in the spec, the shape is in the architecture docs, and everything behind an interface is the implementer's decision.

This skill decides order, slices, blockers and prefactoring. It never decides anything architectural: if the docs leave a gap (a rule with no owner, a contract that cannot carry a rule, a store a rule needs that is missing), stop and send the user to `to-architecture`.

Read [FORMAT.md](FORMAT.md) before drafting.

## Process

### 1. Choose the scope

- If the user named a feature, domain or doc, take it.
- Otherwise take every spec with `lifecycle: architected`, deprecated ones included. List them in the order `check-docs`'s `order` command prints, marking those it lists as ready to ticket, and let the user narrow the set.
- The architecture docs come with the specs: the work in scope is the part of each data, entry points, shared module, decision and guardrails file that the in-scope rules need. A doc that is `architected` while no spec needs its change is an architecture-only change: offer it as its own item.
- A spec that is still `draft` is not ready: tell the user to run `to-architecture` on it first.

### 2. Gather

1. Call the Skill tool with `check-docs` and run its `check` command. Do not cut tickets from docs that do not pass, or that it lists as awaiting the user's confirmation.
2. Read the in-scope specs and collect the rules that need work: the `pending` map's rules, every rule when a spec has no `pending` map, every rule as retired when the spec is deprecated.
3. Run `check-docs`'s `coverage` command for the touched domains, then read the entry points files and shared modules that own those rules, the data files of their domains, the decision files, `docs/architecture/guardrails.md` and, when it exists, `docs/architecture/outside-setup.md`. Run its `setup` command, under fnox as its SKILL.md shows, to see which accounts still miss a value.
4. Find the tracker. If the repo has a GitHub remote and `gh` can reach it, tickets are GitHub issues; otherwise they are files under `docs/tickets/`.
5. List the open tickets that close an in-scope rule, or whose rules are owned by an entry point or shared module that changed, or that build a store that changed. They were cut before that change, so they are out of date.
6. Dispatch a sub-agent with a fresh context window to explore the code and report back concisely:
   - for each in-scope rule, how much of it the code already does and where it is tested;
   - for each in-scope architecture doc, where the code differs from it, including stores and entry points the code has that the docs no longer list;
   - whether the gate command in the guardrails file exists and passes, and whether the protected files and banned markers are in place;
   - existing code that would have to be reshaped before a slice could land;
   - any change so wide that no single slice could land it with the gate passing.

Facts are yours to find, never the user's.

### 3. Draft the slices

Break the work into **tracer-bullet** tickets.

- Each slice cuts a narrow but **complete** path through every layer the rule needs (storage, logic, interface, tests): vertical, never a horizontal slice of one layer.
- The smallest slice closes one rule. A rule is never split across tickets.
- Start from the spec's user stories: the rules on one story's `Rules:` line are the default slice. Split it when it would not fit in a single fresh context window, or when its pull request would be too long to read well (above about 1000 changed lines, tests included); merge two when neither is worth a ticket alone. A slice that is still too long with one rule, as the first one often is because it builds the infrastructure, stays one ticket: `implement` makes a stack of pull requests out of it.
- A finished slice is verifiable on its own: its rules' examples pass as tests at the places their Rules owned rows name.
- The ticket that closes a rule tests every example where it falls, at a linked entry point or operation of another file too. When another ticket builds that entry point or operation, the closing ticket is blocked by it: a rule owned by `POST /orders/{orderId}/delivery` whose example falls on `GET /customers/{customerId}/orders` waits for the ticket that builds that endpoint, and still closes the whole rule.
- Any prefactoring comes first, as its own ticket.
- Each table, each shared module and each piece of infrastructure (the server's start-up, the database connection, the app's shell) is built by exactly one ticket: the first slice that needs it. That ticket builds a table whole, every column its data file lists, never column by column. Every other ticket that needs it is blocked by that one, so two tickets running in parallel never build the same thing.
- A ticket that closes no rule is allowed only in the cases in FORMAT.md, and a `follow-up` is `implement`'s to open, not yours. Never cut a ticket for a layer.
- If the guardrails file is `architected`, cut a `gate` ticket. When the gate command does not exist yet, that ticket blocks every other one.
- Cut one `setup` ticket for each account that misses a value, is needed by an entry point in scope and has no open ticket yet. It blocks each ticket that builds an entry point its `Needed by:` line names, so that no work starts before its keys are there. An account that waits for another is blocked by that one's ticket.

Give each ticket its **blocking edges**: the tickets that must be done before it can start. Add an edge only when the blocker genuinely gates the work; a ticket with no blockers can start immediately.

A spec's `needs` reach across features: when a spec in scope needs one whose tickets are still open, a slice that uses what those tickets build is blocked by them. A needed spec that has no tickets and is not `implemented` is a gap in the order: tell the user before cutting slices that depend on it.

**Wide refactors are the exception to vertical slicing.** A wide refactor is one mechanical change (rename a column, retype a shared symbol) whose blast radius fans across the whole codebase, so no vertical slice can land with the gate passing. Sequence it as expand–contract, each step an `architecture` ticket. First expand: add the new form beside the old so nothing breaks. Then migrate the call sites in batches sized by blast radius (per package, per directory), each batch its own ticket blocked by the expand, the gate passing batch to batch because the old form still exists. Finally contract: delete the old form, in a ticket blocked by every migrate batch.

### 4. Put the breakdown to the user

Present the proposed tickets as a numbered list. For each one show:

- **Title**
- **Closes**: each rule with its one-sentence statement from the spec, or the kind and subject
- **Blocked by**

The rule statements are shown here so the user can judge the slices; they are not written into the tickets.

Also list the out-of-date tickets from step 2 and propose closing them as superseded.

Ask the user:

- Does the granularity feel right: too coarse, too fine?
- Does each ticket depend only on tickets that genuinely gate it?
- Should any tickets be merged or split?

Iterate until the user approves the breakdown.

### 5. Write the draft and check it

Write every approved ticket as a local ticket file following FORMAT.md: into `docs/tickets/` when tickets are local, into a fresh directory under the OS temp dir when they are GitHub issues.

Run `check-docs`'s `tickets` command on that directory, passing each in-scope spec with `--in-scope`. Fix what it reports and run it again until it prints `OK`. A rule it reports as closed by no ticket or by two is a gap in the breakdown: take it back to the user.

### 6. Publish

- **Local:** the files in `docs/tickets/` are the tickets. Delete the superseded ones.
- **GitHub:** create one issue per file in dependency order, blockers first, so each Blocked by line can name real issue numbers. Use the issue body from FORMAT.md and the label `ticket`, and for a setup ticket also `setup`, creating a label the repo does not have. Close the superseded issues with a comment naming the issue that replaces them. Delete the draft directory.

### 7. Set state

- Set `lifecycle: ticketed` on every in-scope spec, leaving its `pending` map in place.
- Set `lifecycle: ticketed` on a shared module, decision, guardrails or outside setup file only when every gap between it and the code now has a ticket, or the code already matches it. A doc whose remaining gap belongs to specs outside the scope stays `architected`: its lifecycle says what is still not ticketed.
- Set `lifecycle: ticketed` on a data or entry points file only when, after this step, no spec is still `architected`. Which column or entry point a spec needs cannot be told reliably, so these files wait for every spec.

Run `check-docs`'s `check` command once more. It must print `OK`.

Change nothing else in a spec or an architecture doc, and do not touch code.

### 8. Report

List the setup tickets first: the user does these, best all in one sitting, and what they block waits until then. Then the tickets published, the ones that can start immediately, the tickets closed as superseded, the docs set to `ticketed` without a ticket, and the docs left `architected` because part of their gap belongs to specs outside the scope. The next step is running `implement` on a ticket that nothing blocks, starting with the `gate` ticket when there is one.

## Rules of thumb

- If you want to write a sentence of explanation on a ticket, the sentence belongs in a spec or an architecture doc, or nowhere.
- A title names what works afterwards ("Refund part of a delivered order"), never a task list ("Add refund table and endpoint").
- Fewer blocking edges mean more tickets that can run in parallel. Question every edge.

---

_Credit: adapted from [Matt Pocock](https://github.com/mattpocock)'s [`to-tickets`](https://github.com/mattpocock/skills/tree/main/skills/engineering/to-tickets) skill in [mattpocock/skills](https://github.com/mattpocock/skills) (commit `abeeaf9`). The vertical-slice rules, blocking edges, the approval round and the wide-refactor exception are his. Here a ticket closes spec rules instead of describing the work, its sources are the spec and architecture docs, tickets that close no rule are limited to four kinds, and the draft is checked by `check-docs` before it is published. Used under the MIT License: see [LICENSE](./LICENSE)._
