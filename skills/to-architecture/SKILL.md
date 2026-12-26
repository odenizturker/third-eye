---
name: to-architecture
description: "Design the architecture for feature specs in draft (or for an architecture-only change): deep modules, interfaces, seams, dependencies and rule ownership, plus the project's guardrails file, written as living target-state docs under docs/architecture/."
disable-model-invocation: true
---

# To Architecture

Decide the **shape** of the system for a feature: which modules own which rules, what each module's interface is, where its seam sits, and how it reaches its dependencies. Write it down as living docs under `docs/architecture/`, so that later sessions can cut tickets and implement without guessing at any of it.

Three artifacts, three roles:

- **Specs** (`docs/specs/`) say what the system must do. This skill reads them and never edits their content.
- **Architecture docs** (`docs/architecture/`) hold the **target state**: how the system should be shaped, at contract level. They are never versioned and never deleted when work ships; they always hold the latest decision.
- **The code** is the **current state**. The gap between the architecture docs and the code is what `to-tickets` turns into tickets.

Division of labour:

| Step | Decides | Never decides |
| --- | --- | --- |
| This skill | Modules, interfaces (types, invariants, ordering, errors), seams, dependencies and adapters, data ownership, rule ownership, the libraries every module uses, the gate command, where modules live, what is protected | Order of work, slicing, tool configuration, lint rules |
| `to-tickets` | Order, vertical slices, blockers, prefactoring (from the gap between docs and code) | Anything architectural. If it finds a gap, it stops and asks |
| Implementer | Everything behind an interface | Interfaces, seams, data ownership |

Call the Skill tool with `codebase-design` before designing, and read [FORMAT.md](FORMAT.md) before writing.

## Process

### 1. Choose the scope

- If a spec has no `needs` (it was written before specs had them), fill them in first, as described below.
- If the user named a feature, domain or module, take it. If it needs a spec that is still `draft`, say so: its design would have to guess at that spec's modules.
- Otherwise, run `check-docs`'s `order` command and offer the specs it lists as ready to architect, with their `pending` rules. Ask which to take: which of them comes first is a matter of value, and the user's call. Default: one feature per session, to stay in the smart zone. Take several only if the user asks and they are small.
- The skill can also run with no spec change at all, for an architecture-only change ("merge these two modules", "introduce a port for payments"). Then start from the named domain or module.

**Filling in `needs`.** Dispatch one sub-agent per spec domain, in parallel, each with a fresh context window. Each reads `docs/specs/index.md`, every domain index, FORMAT.md of the `to-spec` skill and the specs of its domain, opening other specs only to settle a doubt, and returns for every spec of its domain the specs it needs, each with the rule that shows it and one line why. Write them into the specs' frontmatter, changing nothing else, and run `check-docs`'s `order` command. Then put the graph to the user as one round of the `grilling` skill: show the order, and ask about every cycle it reports and every need a sub-agent was unsure of. Write the answers and run `order` again until it prints the order.

### 2. Gather

1. Read the in-scope spec(s), `docs/specs/index.md` and the architecture docs of every domain the spec touches, plus `docs/architecture/index.md`, the decision files it lists and `docs/architecture/guardrails.md` if it exists.
2. Read `GLOSSARY.md` (or `GLOSSARY-MAP.md` and the glossaries it points to), if it exists. It is where the names in the design come from. Never create or edit the glossary; that is `grill-with-docs`'s job. A term the design needs and the glossary lacks goes to the user as a question in step 3.
3. If the spec has a `pending` map, those rules start the work. Otherwise every rule in the spec is in scope. In a deprecated spec (`status: deprecated`), every rule counts as retired: the feature was removed.
4. Dispatch a sub-agent with a fresh context window to explore the code and report back concisely:
   - how the in-scope rules are implemented today, if at all: which code owns them, where they are tested;
   - for every module doc with `lifecycle: implemented` in the touched domains, whether the code contradicts its interface, seam or rule ownership;
   - candidates for duplication, modules that should merge, or a missing abstraction, across the touched domains and the specs and modules next to them;
   - if `docs/architecture/guardrails.md` does not exist: the stack and the libraries the code already uses throughout, the commands that check the code today (type checking, linting, tests), where modules live in the code, and which files configure those checks and CI.

Facts are yours to find, never the user's. Use sub-agents for any further lookups so the main context stays small, and the `research` skill for facts outside the repo (a third-party API, a library, a hosted service).

### 3. Grill the design

Call the Skill tool with `grilling` and walk the design tree with the user.

The tree covers, for the work in scope:

- **Ownership:** which module owns each rule. Every rule is owned by exactly one module.
- **Depth:** does each module put a lot of behaviour behind a small interface? Apply the deletion test.
- **Interface:** types, invariants, ordering constraints, error modes.
- **Seam:** where each rule's examples will be tested. Prefer existing seams and the highest seam possible.
- **Dependencies:** the category of each dependency and the adapters it needs, and which other modules each module may reach.
- **Data:** which module owns which entities.
- **Left to implementation:** what is deliberately delegated.
- **Guardrails**, when `docs/architecture/guardrails.md` does not exist yet: the gate command, the layout pattern, the protected files and the banned markers. Review only starts as `None.`
- **Libraries**, when `docs/architecture/guardrails.md` does not exist yet, or when the work needs one that no decision file names: the libraries every module will use and no module's interface can hide, such as the server framework, data access and migrations, the schemas shared across a network boundary, the test runners, the linter and the app's navigation. Left out, the first ticket picks them by guessing, and changing one later touches every module. They go into one decision file. A library used behind a single module's interface stays the implementer's.

Do not design lint rules, import restrictions or coding conventions, and do not write tool configuration: those are built later, one at a time, from review findings. This skill only says which libraries every module uses, which command is the gate, where modules live and what is protected.

When there are genuinely different ways to shape something, lay out the two or three real alternatives in their own question, grounded in what the code does today, say what each trades off, and recommend one. When the fork is a module's interface, design it twice instead, following DESIGN-IT-TWICE.md from the `codebase-design` skill.

Also put to the user, each as its own item:

- every change your exploration suggests to a module **outside** the feature (a merge, an extracted abstraction, removed duplication);
- every contradiction between the code and an `implemented` module doc: which one is right?
- every **decision file** you propose. Propose one only for a system-wide decision that passes all three gates in FORMAT.md.

The session is done when nothing is left to decide. Do not write until the user confirms the shared understanding.

### 4. Write

Write or update the module docs, decision files, guardrails file and indexes following FORMAT.md. Edit existing docs in place; they hold only the latest decision. Every rule in scope goes into exactly one module's Rules owned. Rules marked `retired` in the spec, and every rule of a deprecated spec, are removed from their module's Rules owned. A module that should no longer exist is marked for removal as described in FORMAT.md, not deleted.

### 5. Check

Call the Skill tool with `check-docs` and run its `check` command, passing each in-scope spec with `--in-scope`. Fix what it reports and run it again until it prints `OK`. Do not judge rule coverage by reading the docs: the script's answer is the one that counts.

A rule it reports as unowned or owned twice is a gap in the design, not a slip. Do not continue; take the gap back to the user.

### 6. Builder check

Dispatch a fresh sub-agent with this prompt, filling in the paths, those of the glossary from step 2 among them. When the project has no glossary, leave out its path and the paragraph about it:

```
You are an experienced software engineer. You will cut implementation
tickets from these documents and then implement them, without being able to
talk to their author. Read: [SPEC PATHS], [MODULE DOC PATHS],
[DECISION FILE PATHS], docs/architecture/guardrails.md, [GLOSSARY PATHS].
You may read the code.

List only the questions you would still have to guess at before you could
cut tickets and implement: places where a wrong guess about a module, an
interface, a seam, a dependency or data ownership would matter. Ignore
anything the documents explicitly leave to implementation, and anything
you could reasonably decide yourself behind an interface. For each question
say why the answer matters. Rank by importance. If nothing important is
left, say "nothing important left".

Apart from the questions, list every name and term in the module docs that
goes against the glossary: a word the glossary lists under _Avoid_, used
for the concept it is listed under, or another word for a concept the
glossary has a term for. Quote the line and name the glossary's term. If
there is none, say "no glossary conflicts".
```

Sort its questions into three piles:

- **Already answered** by the conversation or the code: put the answer into the docs.
- **Minor:** a sensible implementer could settle it behind an interface. Add it to the module's Left to implementation section.
- **The user's:** only the user can answer it and it changes the design. Ask all of these in one round, most important first (call the Skill tool with `discuss`), and update the docs with the answers.

A glossary conflict is not a question. Replace the word with the glossary's term, in the docs and in every name built from it, and run `check-docs` again. When the name was one the user had already agreed to, tell them what it became and why. When the glossary has no term that fits, the missing term is the user's to decide: ask.

### 7. Confirm and set state

Show the user the files written and the coverage table for every touched domain, as printed by `check-docs`'s `coverage` command, and ask for confirmation. Then, following FORMAT.md:

- set `lifecycle: architected`, `generated` and `verified` on every module, decision and guardrails file you created or changed;
- set `lifecycle: architected` on every in-scope spec, leaving its `pending` map in place for `to-tickets`;
- update the indexes.

Run `check-docs`'s `check` command once more, this time without `--in-scope`. It must print `OK`.

Do not touch spec content, tickets or code. The only spec frontmatter this skill writes is `lifecycle`, and `needs` when it fills them in.

### 8. Report

List the files written, the decisions made outside the feature, the contradictions resolved, the names changed to follow the glossary, and the choices you made from the builder check's minor pile. The next step is `to-tickets`.

## Rules of thumb

- Write only what the code cannot tell a reader: responsibility, contracts, seams, ownership, and reasons that would surprise. Never file paths, never function bodies: where modules live is said once, in the guardrails file's Layout.
- Every module doc must survive a full rewrite of its implementation unchanged. If a sentence would not, it describes the implementation, not the architecture.
- Mention a rejected alternative only when someone would otherwise propose it again.
- Use the glossary's domain terms for names, and never a word it lists under _Avoid_ for the concept you are naming. Use the `codebase-design` naming rule for every operation, field and parameter of an interface, and the `codebase-design` vocabulary for structure.
