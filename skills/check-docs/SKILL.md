---
name: check-docs
description: "Check docs/specs, docs/architecture and ticket drafts against their formats with a script: rule ownership, rule names, operation names, module dependencies, the guardrails file, frontmatter, sections, links, indexes, and that every rule needing work is closed by exactly one ticket. Use after writing or editing a spec, module doc, decision file, guardrails file or ticket, or when another skill needs the rule coverage table."
---

Check the docs by running the script, never by reading them and judging. The script gives the same answer every time, and that answer is the one that counts.

The script is [check-docs.mjs](./check-docs.mjs), in the same directory as this file. It needs Node and nothing else. Run it from the project root:

```sh
node <directory of this file>/check-docs.mjs check
```

## Commands

- **`check`**: reports every broken format rule, one per line, as `<file>: <what is wrong>`. Prints `OK` and exits 0 when there is none.
- **`check --in-scope <spec-file>`**: the same, but treats that spec as being architected right now, so every one of its rules must be owned by a module even though its `lifecycle` still says `draft`. Repeat the option for several specs.
- **`coverage [<domain>...]`**: prints the rule → module → seam table for the given domains, or for all of them. Show this table to the user instead of building one by hand.
- **`order`**: prints the specs in build order from their `needs`, layer by layer, and lists the specs ready to architect (`draft`, every need architected or further; deprecated ones to remove) and ready to ticket (`architected`, every need ticketed or further). It stops only on broken `needs`: other problems are `check`'s.
- **`tickets <dir>`**: checks the ticket files in that directory against the docs, on top of everything `check` reports. Pass each spec being ticketed with `--in-scope`: every rule of it that needs work must then be closed by exactly one ticket.

Add `--root <dir>` when the project root is not the current directory.

## What it checks

- **Rule ownership:** every rule is owned by exactly one module's Rules owned table; no table names a rule that is retired, belongs to a deprecated spec or does not exist. New rules of a spec still in `draft` are allowed to be unowned, because architecture has not seen them yet.
- **Needs:** every spec has `needs`, a list of specs as `<domain>/<feature>` that exist, are not deprecated, are not the spec itself and are not listed twice; together they form no cycle.
- **Rules:** names are snake_case, unique within a domain and never reuse a retired name; every rule has a statement and at least one `situation → outcome` example, and appears in at least one user story.
- **Dependencies:** every module doc has a `**Seam:**` line and either a dependency table or the line `No dependencies.`; every row has a known category and its adapters; a linked dependency ends at a module doc that is not itself, not listed twice and not marked for removal.
- **Operation names:** no operation in a module doc's Interface section is named with a single word, because the naming rule of the `codebase-design` skill asks for a verb and its object. Only signatures that start a line and open with the name are read, and a module marked for removal is left alone.
- **Guardrails:** the file exists once there is a module doc; Gate and Layout open with their command and path pattern in backticks; Protected lists paths in backticks, the guardrails file among them.
- **Tickets** (the `tickets` command only): a ticket closes rules or has a kind and a subject, never both; every rule it closes exists and needs work; no rule is closed by two tickets; blockers exist and form no cycle; a ticket file has no body; an `architected` guardrails file has a `gate` ticket.
- **Frontmatter:** the required keys, and the allowed values of `type`, `status`, `lifecycle` and `pending`.
- **Sections:** all present, in order, none empty, none the format does not have.
- **Links and indexes:** every link points at a file that exists; every doc is listed in its folder's index with the description from its frontmatter.

It does not check whether a rule is right, whether an interface is good, whether a name of several words is a verb and its object, or whether a sentence belongs in the doc. Those stay with you and the user.

## When it reports problems

Fix the docs and run it again until it prints `OK`.

- A problem that is a slip (a missing index entry, a section out of order) is yours to fix.
- A problem that needs a decision (which module owns an unowned rule, which of two owners is right) is the user's: ask, don't pick.
- A problem in a file the calling skill does not own is reported to the user, not fixed.

Never edit the script to make a problem go away, and never report the docs as checked without having run it.
