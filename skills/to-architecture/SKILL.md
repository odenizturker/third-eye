---
name: to-architecture
description: "Design the contracts of the whole system from the feature specs in draft (or for an architecture-only change): what each domain stores, every entry point and its contract, the shared modules that decide a rule once for several entry points, and which of them owns each rule, plus the project's guardrails file, written as living target-state docs under docs/architecture/."
disable-model-invocation: true
---

# To Architecture

Decide the **contracts** of the system: what each domain stores, every way into it (endpoints, screens, links, notifications, jobs) with the types that cross it, the few rules that several entry points must decide in exactly the same way, and which entry point or shared module owns each spec rule. Write them down as living docs under `docs/architecture/`, so that later sessions can cut tickets and implement without guessing at any of it.

Only what an implementer must not guess is fixed here. Everything behind the contracts, the services and internal modules, their interfaces and how they depend on each other, is the implementer's, inside the guardrails: it can be changed in one pull request, while a table, an endpoint the app already calls or a link already shared cannot.

Two things behind the contracts are fixed here all the same, once for the whole project, because every ticket repeats them and the user meets them in every pull request: how the code is arranged in folders and layers, and where input is checked.

Three artifacts, three roles:

- **Specs** (`docs/specs/`) say what the system must do. This skill reads them and never edits their content, except to write a rule the user approves (step 5).
- **Architecture docs** (`docs/architecture/`) hold the **target state** of the contracts. They are never versioned and never deleted when work ships; they always hold the latest decision.
- **The code** is the **current state**. The gap between the architecture docs and the code is what `to-tickets` turns into tickets.

Division of labour:

| Step | Decides | Never decides |
| --- | --- | --- |
| This skill | Stores and their constraints, entry points and their contracts, the conventions every contract follows, shared modules and their interfaces, rule ownership, flows of complex entry points, the libraries every domain uses, the accounts the user must open at outside services, the gate command, where each domain's code lives and how it is arranged in folders and layers, where and how input is checked, what is protected | Order of work, slicing, internal modules and services, tool configuration, lint rules |
| `to-tickets` | Order, vertical slices, blockers, prefactoring (from the gap between docs and code) | Anything architectural. If it finds a gap, it stops and asks |
| Implementer | Everything behind an entry point or a shared module's interface, following the `codebase-design` skill | Stores, entry points, shared modules, rule ownership |

Read [FORMAT.md](FORMAT.md) before writing.

**When the user cannot be asked**, as when this skill runs as a sub-agent, never answer for them. In step 3, return the questions, each with its recommended answer, and stop before writing. From step 5 on, apply what needs no answer, commit, and return every question left with its recommended answer, step 7's confirmation among them; the review's findings are handled as ARCHITECTURE-REVIEW.md says. `verified` and the specs' `lifecycle` wait for the answers.

## Process

### 1. Choose the scope

- By default the scope is every spec in `draft` and every deprecated spec, all at once: the stores and entry points of one feature are designed best while seeing every other feature that reads or writes them. Rules from specs already `architected` or further are in view too, because a new rule can change a store or an entry point they rely on.
- If the user names a feature, domain or doc, take it, and say which specs in `draft` it shares stores or entry points with: designing it alone may have to be redone when those are designed.
- The skill can also run with no spec change at all, for an architecture-only change ("split this table", "merge these two endpoints"). Then start from the named domain or doc. No spec is in scope: step 5 runs `check` without `--in-scope`, and step 7 leaves every spec's lifecycle as it is.
- If a spec has no `needs` (it was written before specs had them), fill them in first, as described below: `to-tickets` orders its work by them.

**Filling in `needs`.** Dispatch one sub-agent per spec domain, in parallel, each with a fresh context window. Each reads `docs/specs/index.md`, every domain index, FORMAT.md of the `to-spec` skill and the specs of its domain, opening other specs only to settle a doubt, and returns for every spec of its domain the specs it needs, each with the rule that shows it and one line why. Write them into the specs' frontmatter, changing nothing else, and run `check-docs`'s `order` command. Then put the graph to the user as one round of the `grilling` skill: show the order, and ask about every cycle it reports and every need a sub-agent was unsure of. Write the answers and run `order` again until it prints the order.

### 2. Gather

1. Read `docs/specs/index.md`, `docs/architecture/index.md`, the decision files it lists, `docs/architecture/guardrails.md` and `docs/architecture/outside-setup.md` if they exist, and every domain's data, entry points and shared module files.
2. Read `GLOSSARY.md` (or `GLOSSARY-MAP.md` and the glossaries it points to), if it exists. It is where the names in the design come from. Never create or edit the glossary; that is `grill-with-docs`'s job. A term the design needs and the glossary lacks goes to the user as a question in step 3.
3. The rules in scope are the `pending` map's rules of every in-scope spec, or all of its rules when it has none. In a deprecated spec (`status: deprecated`), every rule counts as retired: the feature was removed.
4. Dispatch one sub-agent per spec domain, in parallel, each with a fresh context window, to read the in-scope specs of its domain and report back concisely, with the rule that shows each item:
   - what the rules need stored: entities, their fields and how they relate, values that must be unique, what a deletion takes with it;
   - every entry point the rules need: the endpoints the app or a page calls, the screens and their parameters, links, notifications, scheduled jobs, pages; for each, who may use it and what crosses it, the endpoints each screen calls and what sends each notification;
   - for every rule, the entry points its examples are tested at, in whichever domain they are;
   - for every entry point and shared module the domain has or needs, the rules whose examples are tested at it; one no example reaches is reported as a missing rule or as not needed;
   - rules that two or more entry points must apply in exactly the same way, across any domain, a block of interface shown on several screens included: candidates for a shared module;
   - every point where an entry point's steps reach two or more shared modules, other domains or outside services and their order, or a failure in one, is not obvious from the rules: candidates for a flow.
5. Dispatch a sub-agent with a fresh context window to explore the code and report back concisely:
   - the stores and entry points the code already has, and where they differ from the architecture docs;
   - how the in-scope rules are implemented today, if at all: which entry point carries them, where they are tested;
   - if `docs/architecture/guardrails.md` does not exist: the stack and the libraries the code already uses throughout, the commands that check the code today (type checking, linting, tests), where each domain's code lives and how it is arranged in folders and layers, where input is checked, and which files configure those checks and CI.

Merge the domain reports into one picture before grilling: one store per entity, even when several domains asked for it, and one owner per rule.

Facts are yours to find, never the user's. Use sub-agents for any further lookups so the main context stays small, and the `research` skill for facts outside the repo (a third-party API, a library, a hosted service).

### 3. Grill the design

Call the Skill tool with `grilling` and walk the design tree with the user. Settle what the specs and decisions already answer yourself and list it when you close; ask only where two or more answers are reasonable and a wrong one would be expensive to change later. Decisions the user approved before this run (the answers to an earlier review's findings) are not grilled again: apply them as approved, and when nothing else is left to decide, write without a grilling round. Step 7's confirmation still covers the result.

The tree covers, for the work in scope:

- **Stores:** which domain owns each table or store, and where it lives when the project has several apps; its keys and references, what a deletion does to each reference, the defaults and who generates each id, and the constraints a rule depends on (a value that must be unique, a deletion that takes rows with it).
- **Entry points:** which exist, who may use each, and their contracts: request and result types, parameters, payloads, and the error modes a caller must handle, the security checks whose failure a caller sees among them. Business outcomes are typed results. Also the endpoints each screen calls, what sends each notification and when, and when each job runs, in which time zone, and what happens when a run is still going as the next one is due.
- **Shared modules:** which rules must be decided in one place, including a block of interface several screens show, the interface every entry point calls, and the app each runs in. A rule only one entry point carries stays with it.
- **Ownership:** which entry point or shared module owns each rule, and where each of its examples is tested. Every rule is owned exactly once. Its examples are tested at its owner, or at the entry point or operation of another file where they fall, named as a link in the owner's Rules owned row: a delivery rule owned by `POST /orders/{orderId}/delivery`, whose example is the order showing as delivered in the customer's order list, is tested at `GET /customers/{customerId}/orders` too.
- **Flows:** the order of the steps, and what happens when one fails, for an entry point that reaches two or more shared modules, other domains or outside services.
- **Guardrails**, when `docs/architecture/guardrails.md` does not exist yet: the gate command, and that CI runs it on the result of merging with the latest main branch; the layout pattern and its placeholders, and how each domain adds to the files every domain adds to (migrations, language files, a route table) without two pull requests touching the same lines; the protected files and the banned markers. Review only starts as `None.`
- **Code structure**, when the guardrails file does not exist yet, or its Layout stops at the domain's folder. Always ask, one question per kind of app (server, app, web pages), each with the folder tree of one example domain that you recommend, drawn out to its files, and where the usual practice of the framework differs from it (the `research` skill):
  - the layers inside a domain, a folder for each, and who may call whom: does a controller reach the database, or only a repository?
  - what one screen or component is made of: its own folder, its styles, its hooks, its child components; and where what several screens share lives;
  - how a file is named and cased, and whether a class or a file carries its layer in its name;
  - where tests and their helpers live, beside the code or in a folder of their own, and how a unit test and an integration test are told apart;
  - how a language file is grouped.
- **Input checks**, when `docs/architecture/contract-conventions.md` does not say where input is checked. Always ask, as one question with a row for every way in that the project has: a request, a form in the app, a link's parameters, an environment variable, an uploaded file, an outside service's answer. Each row says where it is checked, with which library, what is checked beyond its type (length, format, a text or a time zone the store would refuse), and what happens when it is wrong: a 400, a message beside the field, a program that refuses to start and names the variable. Nothing invalid reaches the store: a value only the store would refuse is a way in that was missed.
- **Contract conventions**, when `docs/architecture/contract-conventions.md` does not exist yet: how a result and the errors every entry point can return travel over the network, how a caller is identified, paging, the formats of times, money and ids, how a repeated request is recognised, how the values of a closed set are written (`PLACED` or `placed`), and how an entry point changes while older app versions still call it. They go into that decision file, as FORMAT.md shows.
- **Libraries**, when `docs/architecture/guardrails.md` does not exist yet, or when the work needs one that no decision file names: the libraries every domain will use, such as the server framework, data access and migrations, the schemas shared across a network boundary, the test runners, the linter and the app's navigation. Left out, the first ticket picks them by guessing, and changing one later touches every domain. They go into one decision file. A library used inside one domain stays the implementer's. For a library the user will read every day (data access, validation, styles), show the same few lines written with each real alternative: a syntax the user dislikes is a reason to choose another, and it is cheap only now. For data access, also settle how a migration is made, by the library's own command or by hand, and that the gate fails when the code's tables and the migrations differ.
- **Running it locally**, when `docs/architecture/libraries.md` does not say how: the services the program needs beside it on a developer's machine (a database, a queue, a file store), how one command starts them all and keeps their data (Docker Compose, unless the project has a reason against it), and whether worktrees share them. When they do not, each worktree needs a port of its own, and how it gets one is part of the answer. It goes into `libraries.md`. Left out, the tests get a throwaway database, and the user has none to run the program on and look into.
- **Outside setup**, when the work in scope calls a service the outside setup file does not list: each account the code needs, what the user turns on there, and the variables it fills. Find these steps yourself, with the `research` skill, and ask only for what is the user's: which service to use where several fit, and, once per project, which fnox provider keeps the values. Ask what the user already has before you recommend one. Implementers run without the user, so what is missing here is found when the work is already under way.

**Code structure and input checks are the user's taste as much as a technical choice.** So they are always asked, also when one answer is usual for the framework, and never settled alone and listed at the close. They are asked once per project: what the user answers goes into the Layout and the conventions, and no ticket asks again.

Do not design internal modules, services, lint rules, import restrictions or coding conventions, and do not write tool configuration, `fnox.toml` aside: those are the implementer's, or are built later, one at a time, from review findings.

When there are genuinely different ways to shape something, lay out the two or three real alternatives in their own question, grounded in what the code does today, say what each trades off, and recommend one. When the fork is a shared module's interface, design it twice instead, following DESIGN-IT-TWICE.md from the `codebase-design` skill.

Also put to the user, each as its own item:

- every contradiction between the code and an `implemented` doc: which one is right?
- every **decision file** you propose. Propose one only for a system-wide decision that passes all three gates in FORMAT.md.

The session is done when nothing is left to decide. Do not write until the user confirms the shared understanding.

### 4. Write

Write or update the data and entry points files of every touched domain, the shared module files, the decision files, the guardrails file, the outside setup file with its `fnox.toml` when the code needs an account, and the indexes following FORMAT.md. Edit existing docs in place; they hold only the latest decision. Every rule in scope goes into exactly one Rules owned table. Every entry point and every shared module is named in at least one row as a place a rule is tested at, in its own file or as a link from another: `to-tickets` never hands one no rule reaches to a ticket. Rules marked `retired` in the spec, and every rule of a deprecated spec, are removed from their owner's table, and the entry points, stores and columns only they needed are deleted from the docs. A shared module that should no longer exist is marked for removal as described in FORMAT.md, not deleted. When a shared module is dropped or renamed, update every decision file that names it. A rule a decision puts on every implementer, one no tool enforces (where secrets live, what a log line may hold), goes as a bullet into `contract-conventions.md`, never into the decision file, which links to it: implementers are handed that file with every ticket, not the decision files.

### 5. Check

Call the Skill tool with `check-docs` and run its `check` command, passing each in-scope spec with `--in-scope`. Fix what it reports and run it again until it prints `OK`; a file it lists as awaiting the user's confirmation is not a problem, since `verified` is written in step 7. Do not judge rule coverage by reading the docs: the script's answer is the one that counts.

A rule it reports as unowned or owned twice is a gap in the design, not a slip. Do not continue; take the gap back to the user.

An entry point or shared module it reports as named in no Rules owned row is a slip when an example of a spec rule plainly falls at it: name it in that rule's row and list it in the report. Only one no example reaches goes back to the user, as a missing rule or as an entry point or module not needed. Behaviour the system needs that no rule states (a job that cleans up storage, a reviewer's sign-in) is a missing rule too: propose its statement and examples. The same holds for an existing rule whose statement or examples must change, which the review can also require: propose the new wording. With the user's approval, write the rule or its new wording into its spec in this run, following FORMAT.md of the `to-spec` skill, and the spec joins the scope. Otherwise it goes to `to-spec`; until it lands, an entry point it reaches stays reported and the design is not confirmed.

### 6. Review

Run the architecture review in [ARCHITECTURE-REVIEW.md](ARCHITECTURE-REVIEW.md): six reviewers, one per point of view, check that every rule can be tested through the contract of its owner, that the stores hold what the rules need, that nothing is left for the implementer that two of them would build differently, failures, consistency with the decisions and the glossary, and what an implementer would still have to guess. It runs for every change, one that only edits Rules owned rows included. The user settles what the review finds about the work in scope before the design is confirmed.

### 7. Confirm and set state

Show the user the files written and the coverage table for every touched domain, as printed by `check-docs`'s `coverage` command, and ask for confirmation. For an architecture-only change, show only the rows that changed. Then, following FORMAT.md:

- set `lifecycle: architected`, `generated` and `verified` on every architecture file you created or changed, and `generated` and `verified` on every spec you wrote a rule into;
- set `lifecycle: architected` on every in-scope spec, leaving its `pending` map in place for `to-tickets`;
- update the indexes.

Run `check-docs`'s `check` command once more, this time without `--in-scope`. It must print `OK` and list no file as awaiting the user's confirmation.

Do not touch tickets or code, or spec content beyond a rule the user approved in step 5. Otherwise the only spec frontmatter this skill writes is `lifecycle`, `needs` when it fills them in, and `generated` and `verified` on a spec it wrote a rule into.

### 8. Report

List the files written, the decisions made outside the scope, the contradictions resolved, the names changed to follow the glossary, what the review changed, and the choices you made from its minor pile. The next step is `to-tickets`.

## Rules of thumb

- Fix a thing here only if two implementers, each working on their own ticket, would otherwise build it differently and the difference would be a bug or expensive to undo. Everything else is the implementer's.
- Never file paths, never internal services, never function bodies: where a domain's code lives and how it is arranged is said once, in the guardrails file's Layout.
- Every architecture doc must survive a full rewrite of the code behind the contracts unchanged. If a sentence would not, it describes the implementation, not the architecture.
- Mention a rejected alternative only when someone would otherwise propose it again.
- Use the glossary's domain terms for names, and never a word it lists under _Avoid_ for the concept you are naming. Use the `codebase-design` naming rule for every operation, field and parameter of a contract, and its rule on closed sets of values for every store and contract.
