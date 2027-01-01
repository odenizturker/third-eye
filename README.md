# third-eye

My agentic harness: skills, commands and other configuration for Claude Code.

## Flow

Solid arrows are the steps you run, in order. Dotted arrows are helper skills a step loads, labelled with when it loads
them.

```mermaid
flowchart TD
    grill[grill-with-docs] --> spec[to-spec] --> arch[to-architecture] --> tickets[to-tickets] --> implement[implement]
    survey[improve-codebase-architecture] -->|candidate changes a contract| arch

    grill -.->|always| grilling([grilling])
    grill -.->|before you confirm| review(["grill-with-docs:<br/>four reviewers"])
    spec -.->|after writing| specreview(["to-spec:<br/>one reviewer per domain"])
    spec -.->|a new decision is needed| grilling
    arch -.->|always| grilling
    grilling -.->|every round| discuss([discuss])
    arch -.->|review questions| discuss
    grilling -.->|fact outside the repo| research([research])
    arch -.->|fact outside the repo| research
    arch -.->|naming rule| design([codebase-design])
    survey -.->|always| design
    arch -.->|a shared module's interface has several real shapes| twice(["codebase-design:<br/>design it twice"])
    spec -.->|after writing| check([check-docs])
    arch -.->|after writing| check
    tickets -.->|before publishing| check
    implement -.->|reading a ticket| check
    implement -.->|shaping the code| design
    implement -.->|after building and trying it| codereview(["implement:<br/>up to six reviewers,<br/>until every fix is seen"])

    classDef helper stroke-dasharray: 4 4
    class grilling,review,specreview,codereview,discuss,research,design,twice,check helper
```

## Skills

| Skill                                                                          | What it does                                                                                                                                                                                                                                                                                                             |
|--------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| [grill-with-docs](skills/grill-with-docs/SKILL.md)                             | Interviews you about a plan or design in rounds until you share one understanding, writing the agreed terms to `GLOSSARY.md`, what gets delivered when to `docs/milestones.md` and hard system-wide decisions to `docs/architecture/` as it goes. Before you confirm, four reviewers check the decisions for scope, simplicity, consistency and missing pieces.                                                                                                                          |
| [to-spec](skills/to-spec/SKILL.md)                                             | Turns the decisions from a grilling session into feature specs under `docs/specs/<domain>/`: business rules with concrete examples and user stories, no technical decisions. Creates new specs or updates existing ones in place, records which other specs each one needs, and asks only when a new decision is needed. After writing, one reviewer per spec domain checks the whole bundle for contradictions and gaps.                                                                                        |
| [to-architecture](skills/to-architecture/SKILL.md)                             | Designs the contracts of the whole system from the draft or deprecated specs, or for an architecture-only change: what each domain stores, every entry point and its contract, the shared modules that decide a rule once for several entry points, and which of them owns each rule, plus the libraries every domain uses and the guardrails file (the gate command, where each domain's code lives and how it is arranged, what only you may change) and the accounts you have to open at outside services, with a `fnox.toml` that reads their keys from the secret provider you choose, written as living target-state docs under `docs/architecture/`. It always asks you how the code should be arranged in folders and layers, and where input is checked. Everything else behind the contracts is left to the implementer. Before you confirm, six reviewers check that every rule can be tested at its owner, the stores, what is left open that implementers would build differently, failures, consistency and open guesses. |
| [to-tickets](skills/to-tickets/SKILL.md)                                       | Cuts tickets from the gap between the architecture docs and the code: vertical slices that each close whole spec rules and declare what blocks them, published as GitHub issues or as files under `docs/tickets/`. A ticket carries no implementation detail. Each account at an outside service becomes a ticket for you, and blocks the work that needs it.                                                            |
| [implement](skills/implement/SKILL.md)                                         | Builds one ticket into a pull request: test-first, one failing test per spec example. It then walks through what it built in the running program, on a simulator or in a browser. Then up to six fresh reviewers (correctness, spec and tests, security and privacy, readability and conciseness, maintainability, and design when something visible changes) look at it, and at every fix, until nothing changes, and their opinion on merging is posted on the pull request as advice, with photographs of the changed screens beside their designs. A ticket too big to read as one pull request becomes a stack of small ones. Run it again to answer your comments there: each answer starts with a tag, `[question]`, `[valid]`, `[nice-to-have]` or `[disagree]`. Work or a question it meets outside the ticket becomes a follow-up ticket. It asks you nothing: when it cannot go on without you, it stops and sends you a notification. It never merges. |
| [improve-codebase-architecture](skills/improve-codebase-architecture/SKILL.md) | Surveys the codebase for deepening opportunities and presents them as a visual HTML report. The candidate you pick goes on to an architecture-only `to-architecture` session when it changes a contract; otherwise it is implemented directly.                                                                                                                                            |

The skills above are the ones you run. The skills below are loaded by the model when a task needs them (you can run them
too):

| Skill                                              | What it does                                                                                                                                                                                                                                                             |
|----------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| [grilling](skills/grilling/SKILL.md)               | The interview itself: rounds of numbered questions, each with a recommended answer, until every branch of the design tree is resolved. Used by `grill-with-docs`, `to-spec` and `to-architecture`.                                                                       |
| [discuss](skills/discuss/SKILL.md)                 | Opens a copy of the session in the background where you talk a round of questions through. Only the answers you approve, with their reasons, come back to the main session; the copy is then removed. Used by `grilling` and `to-architecture`. |
| [codebase-design](skills/codebase-design/SKILL.md) | The deep-module vocabulary, the design rules, the naming rule for interfaces, when a comment is written and one job per function and per file, plus "design it twice": parallel sub-agents that design an interface several ways before you choose. Used by `implement` behind every contract, and by `to-architecture` for a shared module's interface.                                                                                                                        |
| [research](skills/research/SKILL.md)               | Answers a question about something outside the repo from primary sources, in a background agent, and saves the cited findings under `docs/research/`.                                                                                                                    |
| [check-docs](skills/check-docs/SKILL.md)           | A script that checks `docs/specs/`, `docs/architecture/` and ticket drafts against their formats: rule ownership, that every entry point and shared module is a place some rule is tested at, rule names, operation names, the guardrails and outside setup files, frontmatter, sections, links, indexes, and the specs' needs, from which it prints the build order. It also says which accounts still miss a key on this machine. Used by `to-spec`, `to-architecture`, `to-tickets` and `implement`. |

## Installation

Pick one route per agent: installing more than one gives you every skill twice.

### Claude Code plugin

```sh
claude plugin install third-eye --marketplace odenizturker/third-eye --scope project
```

Run it from the project's root. This adds the `third-eye` marketplace and installs the `third-eye` plugin for that
project only, recording it in `.claude/settings.json` so it can be committed with the repo. Drop `--scope project` to
install it for every project instead. Skills are namespaced by the plugin, so you run `/third-eye:grill-with-docs`.
Update with `claude plugin update third-eye`.

### skills.sh (any agent)

```sh
npx skills@latest add odenizturker/third-eye
```

Copies editable skill files into your project for Claude Code, Cursor, Codex and other agents. Update with
`npx skills@latest update`.

### Manually

Each skill is a self-contained folder under `skills/`. From a clone of this repo, symlink one into Claude Code's skills
directory so it stays in sync:

```sh
mkdir -p ~/.claude/skills
ln -s "$PWD/skills/grill-with-docs" ~/.claude/skills/grill-with-docs
```

Use `~/.claude/skills/` for every project, or `<project>/.claude/skills/` for one project. Copy the folder (`cp -R`)
instead for a fixed snapshot.

## Secrets

A project whose code needs keys of outside services reads them with [fnox](https://fnox.jdx.dev), from the provider you
choose for that project. Install `fnox`, and the provider's own command-line tool when it needs one, on every machine
that runs `implement`. The repository holds the names of the secrets, in
`fnox.toml`, and the values that are no secret, in `fnox-public.toml`.

## Discussion sessions

`discuss` needs Node and a local Claude Code session. The discussion session runs on the same computer, so keep it
awake; with Remote Control you can also open the session from its link on your phone or in a browser. Where no
discussion session can be opened (a cloud session, another agent), the questions are asked in the main session.

## Testing

`check-docs` and `discuss` have code in them. Their tests need Node and nothing else:

```sh
node --test "tests/*.test.mjs"
```

One of the `check-docs` tests runs the checker over the example files in the `FORMAT.md` docs, so a format and its
checker cannot drift apart unnoticed. When you change a format, change `skills/check-docs/check-docs.mjs` in the same
commit.

## Releasing

Bump `version` in `.claude-plugin/plugin.json` with every change you want plugin users to receive; installed copies only
update when the version changes.

## Credits and license

`grill-with-docs`, `grilling`, `codebase-design`, `research`, `improve-codebase-architecture`, `to-tickets` and
`implement` are adapted from [Matt Pocock](https://github.com/mattpocock)'s [skills](https://github.com/mattpocock/skills) (MIT).
Adapted skills credit their author at the end of their `SKILL.md` and carry the upstream license in their own folder, so
the notice travels with the skill when it is copied.

Everything else is [MIT](LICENSE) licensed.
