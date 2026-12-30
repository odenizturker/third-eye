---
name: check-docs
description: "Check docs/specs, docs/architecture and ticket drafts against their formats with a script: rule ownership by entry points and shared modules, rule names, operation names, domain folders, the guardrails file, frontmatter, sections, links, indexes, and that every rule needing work is closed by exactly one ticket. Use after writing or editing a spec, a data, entry points or shared module file, a decision file, the guardrails file or a ticket, or when another skill needs the rule coverage table."
---

Check the docs by running the script, never by reading them and judging. The script gives the same answer every time, and that answer is the one that counts.

The script is [check-docs.mjs](./check-docs.mjs), in the same directory as this file. It needs Node and nothing else. Run it from the project root:

```sh
node <directory of this file>/check-docs.mjs check
```

## Commands

- **`check`**: reports every broken format rule, one per line, as `<file>: <what is wrong>`. Prints `OK` and exits 0 when there is none, also when it lists docs awaiting the user's confirmation (see Frontmatter below).
- **`check --in-scope <spec-file>`**: the same, but treats that spec as being architected right now, so every one of its rules must be owned by an entry point or a shared module even though its `lifecycle` still says `draft`. Repeat the option for several specs.
- **`coverage [<domain>...]`**: prints the rule → owner → tested-at table for the given domains, or for all of them. The owner is the entry points file or shared module file that owns the rule; tested at is its entry point or operation, or several of them, as the table lists them; a name linked in another file is followed by that file, as in `GET /orders/{orderId} (orders/entry-points.md)`. Show this table to the user instead of building one by hand.
- **`order`**: prints the specs in build order from their `needs`, layer by layer, and lists the specs to architect (every spec in `draft`, and deprecated ones to remove: `to-architecture` takes them all at once) and the specs ready to ticket (`architected`, every need ticketed or further). It stops only on broken `needs`: other problems are `check`'s.
- **`tickets <dir>`**: checks the ticket files in that directory against the docs, on top of everything `check` reports. Pass each spec being ticketed with `--in-scope`: every rule of it that needs work must then be closed by exactly one ticket. A doc awaiting the user's confirmation is a problem here: tickets are cut only from a confirmed design.

Add `--root <dir>` when the project root is not the current directory.

## What it checks

- **Rule ownership:** every rule is owned exactly once, in the Rules owned table of an entry points file or of a shared module; no table names a rule that is retired, belongs to a deprecated spec or does not exist. A shared module marked for removal owns nothing. New rules of a spec still in `draft` are allowed to be unowned, because architecture has not seen them yet.
- **Needs:** every spec has `needs`, a list of specs as `<domain>/<feature>` that exist, are not deprecated, are not the spec itself and are not listed twice; together they form no cycle.
- **Rules:** names are snake_case, unique within a domain and never reuse a retired name; every rule has a statement and at least one `situation → outcome` example, and appears in at least one user story.
- **Domain folders:** every folder under `docs/architecture/` has the name of a domain under `docs/specs/`, and holds a `data.md` of type `Data` and an `entry-points.md` of type `EntryPoints`; every other file in it is a shared module, of type `Module`. A data or entry points file is never `status: deprecated`: what it no longer holds is deleted from it.
- **Stores:** a data file's Stores section holds at least one fenced code block, or the single line `None.`; in an SQL code block, every line with `references` also has `on delete`, and no `check` lists a column's values (`check (state in (...))`), since a closed set of values is an enum type; every `<domain>.<rule_name>` it names, code comments included, is a rule in `docs/specs/` that is not retired and not in a deprecated spec, unless that spec still awaits architecture. Only names whose first part is a domain are read as rule references.
- **Entry points:** an optional Types section comes first and holds a fenced code block; every other section of an entry points file holds one `##` heading per entry point, or the line `None.`; every name in backticks on a `Calls:` or `Sent by:` line is a `##` heading in some entry points file; no entry point appears twice and none is called `Flow`, because a flow is a Mermaid block under its entry point; Rules owned is the last section, its second column is `Entry point`, and each of its rows names one or more entry points, separated by commas, that are `##` headings in the same file (backticks are ignored).
- **Linked places to test at:** a Rules owned row of an entry points file or a shared module may also name, as a Markdown link such as ``[`GET /orders/{orderId}`](entry-points.md)``, an entry point or operation of another file, with the path from the file holding the row. The linked file is an entry points file or a shared module file of a domain, and holds the name: a `##` heading of an entry points file, or a name in a shared module's Interface section. A link to a data file, a decision file or a missing file is a problem. The rule is still owned by the file holding the row.
- **Places tested at:** every entry point, a `##` heading of an entry points file, is named in at least one Rules owned row, of its own file or as a link from another file's row; so is at least one operation of every shared module not marked for removal. A place no row names is tested by no rule, so `coverage` never shows it and no ticket builds it: either a place to test at is missing from a row, a rule is missing from the specs, or the entry point or module is not needed. The rows of a shared module marked for removal name nothing. A spec still in `draft` excuses none of them, because architecture writes an entry point together with the rows that name it.
- **Shared modules:** the second column of Rules owned is `Operation`, and each row names one or more operations, separated by commas, that appear as names in the Interface section (backticks and a trailing argument list are ignored).
- **Operation names:** no operation in a shared module's Interface section is named with a single word, because the naming rule of the `codebase-design` skill asks for a verb and its object. Only signatures that start a line and open with the name are read, and a module marked for removal is left alone.
- **Names of whole words:** no name in the code blocks of a data file's Stores, of an entry points file (Mermaid diagrams aside) or of a shared module's Interface holds, as a whole word, a common abbreviation or catch-all word: `ref`, `refs`, `info`, `obj`, `tmp`, `util`, `utils`, `mgr`, `cfg` or `ctx`. Words are split at camelCase, PascalCase and `_`; comments and quoted text are left out. The naming rule of the `codebase-design` skill asks for names that say what they hold.
- **Guardrails:** the file exists once there is a domain folder with files; Gate opens with its command in backticks, and Layout with a path pattern in backticks that contains `<domain>`; Protected lists paths in backticks, the guardrails file among them.
- **Tickets** (the `tickets` command only): a ticket closes rules or has a kind and a subject, never both; every rule it closes exists and needs work; no rule is closed by two tickets; a `removal` ticket's subject is a domain's data or entry points file, or a shared module or decision marked for removal (`status: deprecated`); a `follow-up` ticket's subject is a file that exists, and a ticket has a `why` exactly when it is a `follow-up`; blockers exist and form no cycle; a ticket file has no body; its status is `open`, `in-progress`, `needs-architecture` or, for a `follow-up` only, `needs-decision`, and it has a `reason` exactly when it is `needs-architecture`; an `architected` guardrails file has a `gate` ticket.
- **Frontmatter:** the required keys, and the allowed values of `type`, `status`, `lifecycle` and `pending`. A spec or architecture doc that has `generated` but no `verified` key is written and waits for the user's confirmation, since `verified` is written only once the user confirms: it is not a problem but a notice, `<file>: awaiting the user's confirmation (no verified)`, listed after any problems and counted on the `OK` line. A doc whose `generated` time is later than its `verified` time was written again after the user last confirmed it, and is listed the same way, as `(generated later than verified)`.
- **Sections:** all present, in order, none empty, none the format does not have: Stores and Facts in a data file, Purpose, Interface and Rules owned in a shared module. An entry points file names its own sections, one per kind of entry point. Headings are read as CommonMark reads them: up to three spaces before the hashes, and optional closing hashes. Table cells are split on unescaped pipes; `\|` is a pipe inside a cell.
- **Links and indexes:** every link points at a file that exists; every doc is listed in its folder's index with the description from its frontmatter.

It does not check whether a rule is right, whether an interface is good, whether a name of several words is a verb and its object, or whether a sentence belongs in the doc. Those stay with you and the user.

## When it reports problems

Fix the docs and run it again until it prints `OK`.

- A problem that is a slip (a missing index entry, a section out of order) is yours to fix.
- A problem that needs a decision (which entry point or shared module owns an unowned rule, which of two owners is right) is the user's: ask, don't pick.
- A problem in a file the calling skill does not own is reported to the user, not fixed.

Never edit the script to make a problem go away, and never report the docs as checked without having run it.
