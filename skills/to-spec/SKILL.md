---
name: to-spec
description: "Turn the decisions from the current grilling session into feature specs under docs/specs/<domain>/: business rules with examples, user stories, no technical decisions. Creates new specs or updates existing ones in place."
disable-model-invocation: true
---

# To Spec

Turn the decisions made in this conversation (usually a `grill-with-docs` session) into **feature specs**: what the system must do and why, in the project's own domain language. This skill records decisions. It does not make new ones.

A feature spec contains **no technical decisions**: no modules, interfaces, schemas, endpoints, file paths or code. Architecture and tickets are extracted later, in separate sessions, by other skills. If the conversation settled technical questions, leave them out; the architecture session grills them again.

Specs are living documents. Each one always holds the latest truth about a feature's behaviour and is never versioned: when behaviour changes, the existing spec is edited in place.

The exact shape of every file this skill writes is in [FORMAT.md](FORMAT.md). Read it before writing.

## Preconditions

- The conversation must contain resolved decisions. If there was no grilling session in this conversation, do not write anything: tell the user to run `grill-with-docs` first. If there was one but the user never confirmed its closing summary, finish it first.
- Read `GLOSSARY.md` (or `GLOSSARY-MAP.md` and the glossaries it points to) and the decision files listed in `docs/architecture/index.md`, if they exist. Use glossary terms everywhere. Never create or edit the glossary; that is `grill-with-docs`'s job.

## Process

### 1. Locate

1. Identify every feature and domain the conversation touched. A **domain** is a top-level concept from the glossary (Order, Invoice) and maps to a folder `docs/specs/<domain>/`. If there is no glossary, propose domains and let the user confirm them.
2. Each rule lives in exactly one domain: the one that owns the behaviour. Other domains link to it rather than restating it.
3. Read `docs/specs/index.md`, the `index.md` of every touched domain, and **every** spec file in those domains. Rule names are unique per domain, and a conflict can hide in a different feature file than the one you are editing.

### 2. Extract and classify

For every rule the conversation settled, classify it against what already exists:

| Class | Meaning |
| --- | --- |
| `new` | No existing rule covers it |
| `changed` | An existing rule, same subject, different behaviour |
| `unchanged` | Already captured exactly |
| `conflicting` | The conversation contradicts an existing rule the user may not have had in mind. Never resolve this yourself: ask |

Also collect rules the conversation removed (to be **retired**) and features it removed (to be **deprecated**).

Name new rules following the naming rules in FORMAT.md. Never rename an existing rule silently. If an existing name no longer describes its subject, propose the rename as its own item.

For every `changed`, retired or renamed rule, search the test suite for its reference `[<domain>.<rule_name>]` and collect the matching tests.

Find the **gaps**: behaviour the conversation did not settle (an example with no agreed outcome, an edge case nobody decided, an ambiguous term). Facts you can look up (existing specs, code, glossary) are yours to find; never ask the user for them. Decisions are the user's.

### 3. Settle what is new

The confirmation that closed the grilling session is the approval to write. Don't present the rules again and don't ask for another confirmation.

Stop only when writing needs a decision the user has not made:

- a `conflicting` rule: show the current text next to the new text;
- a gap;
- a rename;
- a domain folder the closing summary did not name.

Put all of these to the user as one round of the `grilling` skill (call the Skill tool with `grilling`), then wait. If the user defers a gap, leave that rule out of the spec entirely. Ask another round only if the answers open new gaps. If there is nothing to decide, go straight on.

### 4. Write

1. Create or update the spec files following FORMAT.md. When updating, edit rules in place, leave unchanged rules as they are, move retired rules to the Retired section and fix any user story that referenced a changed or retired rule.
2. Set the frontmatter (`status`, `lifecycle`, `pending`, `needs`, `generated`, `verified`) following the rules in FORMAT.md. For `needs`, read `docs/specs/index.md` and the domain indexes, and list only the specs this one's rules cannot work without.
3. For an approved rename, update the rule, every user story that references it, every test title containing the old reference, and the rule's row in its owner's Rules owned table under `docs/architecture/` (an entry points file or a shared module). In that doc change the reference and nothing else: its `lifecycle` and frontmatter stay as they are, because the design did not change.
4. Create or update the index files.
5. Call the Skill tool with `check-docs` and run its `check` command. Fix every problem it reports in the files you wrote and run it again until those are gone. A problem in a file this skill does not own is not yours to fix: it goes in the report.

Do not touch anything else: no tickets, architecture documents, decision files, glossary or code, except what the spec review in step 5 changes with the user's answers. The only changes this skill ever makes outside `docs/specs/` follow an approved rename: the reference in test titles and in the owner's Rules owned table.

### 5. Review the whole bundle

Run the spec review in [SPEC-REVIEW.md](SPEC-REVIEW.md), every time this skill has written: one reviewer per spec domain, across all domains, looks for contradictions between the specs and for situations an architect would have to guess at. Specs written in different sessions drift apart, and a new rule often breaks an older one in a domain this session never opened. The user settles what the review finds before anything is architected.

### 6. Report

Keep it short; the user has already approved the decisions and does not need to read the specs. List:

- the files written, with the number of new, changed and retired rules in each, and the `needs` of each;
- the rules left out because of deferred gaps;
- the tests that reference a `changed`, retired or renamed rule, to revisit;
- a warning for every spec whose `lifecycle` was `architected` or `ticketed`: work based on it is in flight, and existing tickets may be out of date. Tickets are not touched by this skill;
- any problem `check-docs` still reports in a file this skill does not own.
- what the spec review changed, and in which files.

The next step for every spec now in `draft` is an architecture session.

## Rules of thumb

- Every sentence must trace back to a decision the user made. Anything invented to fill a section is a defect.
- Technical-content test: would this sentence still be true if the implementation were rewritten from scratch? If not, it does not belong in a spec.
- Examples must be concrete enough to become test cases as written.
- There is no "open questions" section. Gaps are asked, never written down.
- What was left for later stays in `docs/milestones.md`. A spec's Out of scope section is for what the user refused or excluded from the feature itself.
