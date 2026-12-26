# Architecture review

`check-docs` proves that every rule has one owner, not that the owner can carry it. A design can pass it and still
leave a rule's example with no operation to test it through, break the next feature that builds on it, hide a race, or
contradict a decision file. A new module can also break what an older module doc assumes. An implementer who meets one
of these has to guess or stop. This review finds them before the design is confirmed.

It runs once per session, after `check-docs` prints `OK`: the fixes it leads to are not reviewed again. Each reviewer
takes one point of view rather than one domain, because the work in scope is one feature and its neighbours, and each
reads the whole architecture bundle, because a new module can break an old one anywhere. Correctness is worth more than
the tokens here.

## 1. Dispatch the reviewers

Dispatch one sub-agent per point of view below, six in all, in parallel, each with a fresh context window. Give each
the prompt below, with the in-scope spec and module paths and the point of view filled in. Leave out paths that don't
exist.

```
You are reviewing the architecture of a piece of software before tickets
are cut from it and its code is written. You did not see the conversation
it comes from. Change no files.

Read the specs in scope: [SPEC PATHS]
and the module docs written or changed for them: [MODULE DOC PATHS].
Also read all of docs/architecture/ (every module, decision and
docs/architecture/guardrails.md: you check the work in scope against all
of them), GLOSSARY.md (or GLOSSARY-MAP.md and the glossaries it lists),
docs/milestones.md and the format of the docs in the to-architecture
skill's FORMAT.md. Run check-docs's `order` command to see which specs
need the ones in scope and which they need, and read those specs too. You
may read the code. The current milestone is the first one without a
"Delivered" line.

Your point of view: [POINT OF VIEW]

Report only what a wrong guess would make expensive: a rule that cannot be
tested as owned, an interface that will have to change, data owned twice,
a failure nobody handles. Leave out style and wording, and anything a
module doc explicitly leaves to implementation. Work out the most likely
fix yourself from the specs, the decisions and the milestone, and propose
it. Don't propose what the milestone's "Left for later" shows the user
would refuse. Check each finding against the docs before reporting it, so
you don't report what another doc already settles. When you are really
not sure, say so and why.

Report, most important first:

FINDING: <the module, operation or rule>
Kind: <rule not carried | breaks a neighbour | shape | failure | inconsistency | guess>
Problem: <what goes wrong, in one or two sentences>
Source: <file and section, or file#rule_name, quotes that show it>
Proposal: <the exact change to the doc, as it should read>
Settled by: <the document that already answers this, or "user">
Confidence: <sure | not sure, because ...>

If there is nothing worth reporting, say "nothing important". That is a
good result, not a failure.
```

The six points of view, each filled in as written:

1. **Rules through the interface.** For every rule the in-scope modules own, take each of its examples and write, in
   your head, the test at the seam its Rules owned row names. Can the test be written with the operations, types and
   errors the Interface declares, and with the test adapters the dependency table names? Report every example that
   needs an operation, a field, an error or an adapter that is not there.
2. **Neighbours.** Take the specs that need the in-scope specs, and those they need, from the `order` command. For each
   spec that needs the work in scope: can its rules be built on these interfaces as they are, or will an operation's
   signature, a type or data ownership have to change when it is designed? For each spec the work in scope needs: are
   its modules reached through their interfaces, and only through the modules the dependency tables link?
3. **Shape.** Judge each in-scope module by the deep-module rules of the `codebase-design` skill: the deletion test,
   an interface nearly as complex as its implementation, an internal seam exposed through the interface, a seam with
   one adapter, modules that should merge or a missing abstraction. Compare with the modules that exist: does the work
   in scope duplicate one of them?
4. **Failures.** For each operation: what happens when a dependency fails or does not answer, when the same request
   arrives twice, when two devices or two requests change the same thing at once, and when the data it expects has
   been deleted. Where do secrets, tokens and personal data go, and does every service that receives personal data
   follow the decision files? Report each case whose outcome no doc gives and a wrong guess would matter.
5. **Consistency.** Does the work in scope contradict a decision file, the guardrails file or an older module doc? Does
   every operation follow the naming rule of the `codebase-design` skill, a verb and its object? Apart from the
   findings, list every name and term in the module docs that goes against the glossary: a word it lists under
   _Avoid_ used for that concept, or another word for a concept it has a term for. Quote the line and name the
   glossary's term, or say "no glossary conflicts".
6. **Implementer.** You will cut tickets from these documents and then implement them, without being able to talk to
   their author. Which questions would you still have to guess at: places where a wrong guess about a module, an
   interface, a seam, a dependency or data ownership would matter? Ignore what you could reasonably decide yourself
   behind an interface. Report each as a finding of kind "guess".

When the project has no glossary, leave the glossary out of the prompt and of the fifth point of view.

## 2. Sort the findings

Several reviewers find the same problem from different sides: merge those first. Check the claims of every finding
against the files before you report it. A glossary conflict is not a question: replace the word with the glossary's
term, in the docs and in every name built from it; when the name was one the user had already agreed to, say what it
became and why, and when the glossary has no term that fits, the missing term is the user's to decide.

Then sort into three piles:

- **Answered** by the conversation, the specs, a decision file or the code: one line each, with the source.
- **Minor:** a sensible implementer could settle it behind an interface. It goes into the module's Left to
  implementation section; one line each.
- **The user's:** it changes a module, an interface, a seam or data ownership, and more than one answer is reasonable.
  Group findings that share one decision into one question.

Show the first two piles as lists the user can object to, and ask the third in one round, most important first (call
the Skill tool with `discuss` or `grilling`).

## 3. Apply

Apply what the user approved, or did not object to, to the module docs, decision files and guardrails file, following
FORMAT.md. A finding that changes a module outside the work in scope is applied too, as its own change, and listed in
the report. Run `check-docs`'s `check` command, passing each in-scope spec with `--in-scope`, until it prints `OK`.
