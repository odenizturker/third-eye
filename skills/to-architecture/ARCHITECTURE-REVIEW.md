# Architecture review

`check-docs` proves that every rule has one owner, not that the owner can carry it. A design can pass it and still
leave a rule's example with no field to test it through, store the same fact twice, leave a rule that three entry
points apply to three implementers to write three times, hide a race, or contradict a decision file. A change to a
store can also break an entry point the work in scope never opened. An implementer who meets one of these has to guess
or stop. This review finds them before the design is confirmed.

It runs once per session, after `check-docs` prints `OK`: the fixes it leads to are not reviewed again. Each reviewer
takes one point of view rather than one domain, because the stores and entry points of one domain are read and written
by others, and each reads the whole architecture bundle. Correctness is worth more than the tokens here.

## 1. Dispatch the reviewers

Dispatch one sub-agent per point of view below, six in all, in parallel, each with a fresh context window. Give each
the prompt below, with the in-scope spec and architecture doc paths and the point of view filled in. Leave out paths
that don't exist. For a change to an existing architecture, an architecture-only change among them, fill in
[DIFF COMMAND] with the command that shows the change, such as `git diff <base>` from the commit the run started
from; for a new architecture, leave out the sentence that names it.

```
You are reviewing the architecture of a piece of software before tickets
are cut from it and its code is written. The architecture fixes only the
contracts: what each domain stores, every entry point and its contract,
the shared modules that decide a rule once for several entry points, and
which of them owns each spec rule. Everything behind them is left to the
implementers, who work on separate tickets and cannot talk to each other.
You did not see the conversation it comes from. Change no files.

Read the specs in scope: [SPEC PATHS]
and the architecture docs written or changed for them: [DOC PATHS].
The work in scope is the change that [DIFF COMMAND] shows: review it,
and read the rest of these docs as the context you check it against.
Also read all of docs/architecture/ (every data, entry points, shared
module and decision file, and docs/architecture/guardrails.md: you check
the work in scope against all of them), GLOSSARY.md (or GLOSSARY-MAP.md
and the glossaries it lists), docs/milestones.md and the format of the
docs in the to-architecture skill's FORMAT.md. Open any other spec whose
rules the docs in scope store or carry. You may read the code. The
current milestone is the first one without a "Delivered" line.

Your point of view: [POINT OF VIEW]

Report only what a wrong guess would make expensive: a rule that cannot be
tested as owned, a store or contract that will have to change, a fact
stored twice, a rule two implementers would build differently, a failure
nobody handles. Leave out style and wording, and the inside of an entry
point or shared module, which is the implementers'. Work out the most
likely fix yourself from the specs, the decisions and the milestone, and
propose it. Don't propose what the milestone's "Left for later" shows the
user would refuse. Check each finding against the docs before reporting
it, so you don't report what another doc already settles. When you are
really not sure, say so and why.

Report, most important first:

FINDING: <the store, entry point, shared module or rule>
Kind: <rule not carried | store | left open | failure | inconsistency | guess>
Problem: <what goes wrong, in one or two sentences>
Source: <file and section, or file#rule_name, quotes that show it>
Proposal: <the exact change to the doc, as it should read>
Settled by: <the document that already answers this, or "user">
Origin: <in scope: the work in scope causes it (it wrote or changed what
        the finding is about) or exposes it (it relies on it) | older: it
        was there before, and the work in scope neither causes nor exposes it>
Confidence: <sure | not sure, because ...>

If there is nothing worth reporting, say "nothing important". That is a
good result, not a failure.
```

The six points of view, each filled in as written:

1. **Rules through the contract.** For every rule in scope, take each of its examples and write, in your head, the test
   at the place its Rules owned row names for it: an entry point or a shared module operation of the owner's file, or
   one of another file that the row links to. Can the test be written with the types, parameters and results the
   contract declares, and with what the stores hold? Do the same for the rules of specs outside the scope whose
   owner, or whose stores, the work in scope changed. Report every example that needs a field, a parameter, a result
   or an entry point that is not there, and every example that falls on an entry point or operation the row neither
   names nor links to.
2. **Stores.** Does every fact a rule needs have exactly one home? Report a fact stored twice that can drift, a
   constraint a rule depends on that the store does not declare (a value that must be unique, a reference that must
   exist), a deletion a spec describes that leaves rows behind or takes too much, and a value shown in several places
   that each reader would compute differently.
3. **Left open.** Look for what the design leaves to implementers that two of them, on separate tickets, would build
   differently, where the difference would be a bug: a rule that several entry points apply with no shared module, a
   screen a link or notification opens that no entry points file declares, a payload or parameter two entry points
   must agree on that neither contract states, a flow whose order matters and is not drawn, a screen whose `Calls:`
   line misses an endpoint it needs, a notification no entry point sends, an outside service a contract or flow calls
   whose account, or a key it needs, `docs/architecture/outside-setup.md` does not list, a Layout that stops at the domain's folder, and a way in for input (a request, a form, a link, an
   environment variable, a file, an outside service's answer) for which `contract-conventions.md` does not say where it
   is checked and what happens when it is wrong. Also the opposite: a
   shared module only one entry point calls, or a contract that names an internal service. Compare with the shared
   modules that exist: does the work in scope duplicate one of them?
4. **Failures.** For each entry point: what happens when an outside service or a shared module fails or does not
   answer, when the same request arrives twice, when two devices or two requests change the same thing at once, and
   when the data it expects has been deleted; for a job, what happens when two runs overlap or a run is missed. Where do secrets, tokens and personal data go, and does every service
   that receives personal data follow the decision files? Report each case whose outcome no doc gives and a wrong
   guess would matter.
5. **Consistency.** Does the work in scope contradict a decision file, `contract-conventions.md`, the guardrails file
   or another architecture doc? Does a decision file name an internal module, or say where in the code a rule lives? Does every operation of a shared module follow the naming rule of the `codebase-design` skill, a verb and its
   object? Apart from the findings, list every name and term in the docs, table and column names included, that goes
   against the glossary: a word it lists under _Avoid_ used for that concept, or another word for a concept it has a
   term for. Quote the line and name the glossary's term, or say "no glossary conflicts".
6. **Implementer.** You will cut tickets from these documents and then implement one of them, without being able to
   talk to their author or to the implementers of the other tickets. Which questions would you still have to guess
   at: places where a wrong guess about a store, a contract, a shared module or who owns a rule would matter? Ignore
   what you could reasonably decide yourself behind an entry point. Report each as a finding of kind "guess".

When the project has no glossary, leave the glossary out of the prompt and of the fifth point of view.

## 2. Sort the findings

Several reviewers find the same problem from different sides: merge those first. Check the claims of every finding
against the files before you report it. A glossary conflict is not a question: replace the word with the glossary's
term, in the docs and in every name built from it; when the name was one the user had already agreed to, say what it
became and why, and when the glossary has no term that fits, the missing term is the user's to decide.

Then set aside the older findings. They are not part of this design's confirmation: show them to the user as a
separate list, for a later pass, or for this one if the user chooses.

Sort the rest into three piles:

- **Answered** by the conversation, the specs, a decision file or the code: one line each, with the source.
- **Minor:** a sensible implementer could settle it behind an entry point, and two implementers settling it
  differently would do no harm. It is left out of the docs; one line each.
- **The user's:** it changes a store, a contract, a shared module or who owns a rule, and more than one answer is
  reasonable. A finding that would reverse or change a decision the user approved, in this run or before it, always
  lands here, however small its fix: it is never applied as a slip. Group findings that share one decision into one
  question.

Show the first two piles as lists the user can object to, and ask the third in one round, most important first (call
the Skill tool with `discuss` or `grilling`).

When the user cannot be asked, apply the answered pile and the glossary replacements as section 3 says, commit, and
return the user's pile, each question with its recommended answer, and the older findings as open questions.

## 3. Apply

Apply what the user approved, or did not object to, and the older findings the user chose for this pass, to the
architecture docs, following FORMAT.md. A finding that changes a rule's statement or examples follows step 5 of
SKILL.md. A finding that changes a doc outside the work in scope is applied too, as its own change, and listed in the
report. Run `check-docs`'s `check` command, passing each in-scope spec with `--in-scope`, until it prints `OK`.
