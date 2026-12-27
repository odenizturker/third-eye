---
name: improve-codebase-architecture
description: Survey the codebase for deepening opportunities and present them as a visual HTML report. The candidate you pick is designed next in an architecture-only to-architecture session.
disable-model-invocation: true
---

# Improve Codebase Architecture

Survey the codebase for architectural friction and propose **deepening opportunities**: refactors that turn shallow modules into deep ones. The aim is testability and AI-navigability.

This skill is a **survey**: it finds candidates and writes nothing to the repo. How the code behind the architecture's contracts is split into modules is the implementer's, so most candidates are refactors under the gate, built following the `codebase-design` skill. Only a candidate that changes a store, an entry point or a shared module, or turns a rule several entry points apply into a shared module, goes to an architecture-only `to-architecture` session.

It is built on two vocabularies:

- Call the Skill tool with `codebase-design` for the architecture vocabulary (**module**, **interface**, **depth**, **seam**, **adapter**, **leverage**, **locality**) and its principles (the deletion test, "the interface is the test surface", "one adapter = hypothetical seam, two = real"). Use these terms exactly in every candidate.
- The domain language in `GLOSSARY.md` (or the glossaries `GLOSSARY-MAP.md` points to) names good seams and modules.

## Process

### 1. Explore

**Scope before you scan: YAGNI.** Deepening a module pays off by making future changes to it easier, so put extra weight on the parts of the codebase that have recently changed. Decide *where* to look before you look:

- If the user named a direction (a module, a domain, a pain point), take it, and skip the inference below.
- Otherwise, walk back a good stretch of the commit history (`git log --oneline`) to find the codebase's hot spots, the files and areas that keep coming up, and let those paths pull your attention first. If the changes are scattered with no clear hot spot, widen the net.

Read the glossary, `docs/architecture/index.md`, the decision files it lists, and the data, entry points and shared module docs for the areas you're scanning. They record choices this survey does not re-litigate lightly; how the code behind the contracts is split into modules is not among them.

Then spawn a sub-agent with a fresh context window to walk the code. Don't follow rigid heuristics; explore organically and note where you experience friction:

- Where does understanding one concept require bouncing between many small modules?
- Where are modules **shallow**, with an interface nearly as complex as the implementation?
- Where have pure functions been extracted just for testability, but the real bugs hide in how they're called (no **locality**)?
- Where do tightly-coupled modules leak across their seams?
- Which parts of the codebase are untested, or hard to test through their current interface?

Apply the **deletion test** to anything you suspect is shallow: would deleting it concentrate complexity, or just move it? A "yes, concentrates" is the signal you want.

### 2. Present candidates as an HTML report

Write a self-contained HTML file to the OS temp directory so nothing lands in the repo. Resolve the temp dir from `$TMPDIR`, falling back to `/tmp` (or `%TEMP%` on Windows), and write to `<tmpdir>/architecture-review-<timestamp>.html` so each run gets a fresh file. Open it for the user (`xdg-open <path>` on Linux, `open <path>` on macOS, `start <path>` on Windows) and tell them the absolute path.

The report uses **Tailwind via CDN** for layout and styling, and **Mermaid via CDN** for diagrams where a graph/flow/sequence reliably communicates the structure. Each candidate gets a **before/after visualisation**. Be visual.

For each candidate, render a card with:

- **Modules**: the modules involved, by their shared-module doc names where they have one, with their files
- **Problem**: why the current architecture is causing friction
- **Solution**: plain English description of what would change
- **Benefits**: explained in terms of locality and leverage, and how tests would improve
- **Before / After diagram**: side-by-side, custom-drawn, illustrating the shallowness and the deepening
- **Recommendation strength**: one of `Strong`, `Worth exploring`, `Speculative`, rendered as a badge

End the report with a **Top recommendation** section: which candidate you'd tackle first and why.

**Doc conflicts**: if a candidate contradicts a decision file or an architecture doc, only surface it when the friction is real enough to warrant reopening that decision. Mark it clearly in the card (e.g. _"contradicts [persistence](…), but worth reopening because…"_). Don't list every theoretical refactor the docs rule out.

See [HTML-REPORT.md](HTML-REPORT.md) for the full HTML scaffold, diagram patterns, and styling guidance.

Do NOT propose interfaces: the implementer designs them with the `codebase-design` skill, or `to-architecture` does when the interface is a shared module's. After the file is written, ask the user: "Which of these would you like to take on?"

### 3. Hand over

When the user picks a candidate that changes a store, an entry point or a shared module, tell them to run `/to-architecture` in this same session, naming the candidate. The report and this exploration are then in context as its starting point; its own steps (gathering, grilling, the review) still run in full. Any other candidate changes no architecture doc, so `to-tickets` cuts no ticket for it: it is implemented directly, as one pull request whose gate passes.

---

_Credit: adapted from [Matt Pocock](https://github.com/mattpocock)'s [`improve-codebase-architecture`](https://github.com/mattpocock/skills/tree/main/skills/engineering/improve-codebase-architecture) skill in [mattpocock/skills](https://github.com/mattpocock/skills) (commit `a496f55`). Instead of grilling the chosen candidate itself, it hands over to `to-architecture`; decision files and the architecture docs under `docs/architecture/` replace ADRs. `HTML-REPORT.md` is copied with those same substitutions. Used under the MIT License: see [LICENSE](./LICENSE)._
