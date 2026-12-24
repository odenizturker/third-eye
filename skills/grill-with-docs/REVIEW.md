# Closing review

Four reviewers look at the decisions once, before the user confirms them. They exist so that a hole is found now and not during architecture or coding, when it means coming back to the spec. They must not cost the user more questions than that is worth.

## 1. Write down the decisions

The reviewers have not seen the conversation, so gather what was settled into one list, grouped by domain:

- each rule as one sentence, with its concrete examples as `situation → outcome`, the boundary cases included;
- what the user explicitly asked for, marked **asked for**;
- what was left for later.

Write only what was settled. Don't fill a hole you notice while writing: leave it visible, finding it is the reviewers' job. The list goes into the prompts and nowhere else: don't write it to the repository. If it is too long to repeat in four prompts, write it to a temporary file outside the repository and give its path in place of the list.

## 2. Dispatch the reviewers

Dispatch four sub-agents in parallel, each with a fresh context window, with this prompt and one of the roles below. Leave out the paths that don't exist.

```
You are reviewing the decisions for a piece of software before they are
written down as a spec. You did not see the conversation they come from.
Change no files.

Read docs/milestones.md, GLOSSARY.md, docs/specs/, docs/architecture/, and
the code where your role needs it. The current milestone is the first one
without a "Delivered" line.

[ROLE]

The decisions:

[DECISIONS]

The user wants few questions and proposals they can simply say yes to. So:

- Report only what would change what gets built, or force someone back to
  the spec later. Leave out style, wording and nice-to-haves.
- Work out the most likely answer yourself from the milestone, the documents
  and the other decisions, and propose it. Don't propose what they show the
  user would refuse.
- An idea that is good but not needed for the current milestone is not a
  finding. List it under LATER in one line.
- When you are really not sure, say so and why. Hidden doubt comes back
  later as a bigger problem.
- These are product decisions. Name technical causes where they explain a
  finding, but propose behaviour, not modules, schemas or code.

Report, most important first:

FINDING: <the rule or subject>
Problem: <what goes wrong, in one or two sentences>
Source: <file, rule or decision that shows it>
Proposal: <the exact rule or example, as it should read>
Settled by: <the document or decision that already answers this, or "user">
Confidence: <sure | not sure, because ...>

LATER: <idea>, because <reason>

If there is nothing worth reporting, say "nothing important". That is a good
result, not a failure.
```

### Roles

**Scope**

```
Your role: SCOPE. Is each decision needed for the current milestone? For
each one ask what breaks in the milestone's goal if it is left out. Report
the ones where nothing breaks, and the ones that do more than the goal
needs, with the smaller version as the proposal. If a decision is marked
"asked for", say that the user asked for it. Report also anything the
milestone delivers in these areas that no decision covers.
```

**Simplicity**

```
Your role: SIMPLICITY. Which decisions are expensive to build, given the
code and architecture that exist? For each, look for a slightly different
behaviour that gives the user nearly the same for much less work. Report it
only when the saving is large, and say what the user would lose. Do not
report a decision just because it is hard: some hard things are the point.
```

**Consistency**

```
Your role: CONSISTENCY. Do the decisions contradict each other, or an
existing spec, glossary term, decision file or architecture document? Quote
both sides. The existing document is not automatically right: the user may
have changed their mind. Judge which side is newer and fits the milestone
better, and propose changing that document or the decision accordingly.
```

**Missing pieces**

```
Your role: MISSING PIECES. Read as the architect and the programmer who must
build this without being able to ask anyone. Where would you have to guess
how the system behaves? Look for situations with no outcome, boundaries not
stated, states nothing leads out of, failures and repeats (the payment
fails, the request is sent twice), who may do it, and what happens to data
that already exists. Report a guess only if a wrong one would matter.
Anything that does not change behaviour is left to the architecture.
```

## 3. Sort the findings

Merge findings about the same thing, check each one against what the user actually said, and sort:

- **Already answered** by the conversation, a document or the code, or only one answer makes sense (the same item is never paid back twice): settle it. It goes in the summary as one line, where the user can still object.
- **The user would refuse it**, judging by the milestone and their earlier answers: drop it. An idea worth keeping goes to the left-for-later list.
- **The user's:** it changes behaviour or scope, and more than one answer is reasonable. This includes postponing something the user asked for, changing an existing document's rule, and every finding whose reviewer was not sure and where you are not either.

## 4. Close

Prepare the **closing summary**, short enough to read on a phone:

- what will be built, in a few lines, with any new domain named;
- what you settled without asking, one line each with its reason;
- what is left for later, as one list.

If findings of the user's remain, ask them all in one last round of the `grilling` skill, with the closing summary as the last item to confirm. If none remain, show the closing summary and ask for confirmation.

The review runs **once**. Work the answers into the decisions, and ask again only when an answer contradicts another decision. After the confirmation, write the left-for-later items to `docs/milestones.md`, and tell the user that `to-spec` is next.
