# Spec review

The closing review of `grill-with-docs` sees the decisions of one session. Specs written in different sessions can
still contradict each other, or leave a situation that spans domains without an outcome: a term used with two meanings,
an account state one domain forgets, two rules that decide the same case differently. A new spec can also break an
older one in a domain the session never looked at. An architect who meets one of these has to guess or stop. This
review finds them while the decisions are still fresh.

It runs after every write, over **every** domain, not only those the session touched: the point is to catch what the
new rules break elsewhere. It costs one agent per domain; correctness is worth more than the tokens here. It runs
**once** per session: the fixes it leads to are not reviewed again.

## 1. Dispatch the reviewers

Dispatch one sub-agent per spec domain, in parallel, each with a fresh context window. Split a domain whose specs are
much longer than the others (roughly over 1,000 lines) in two, naming the files each half owns; each half still checks
its files against the other half. Give each the prompt below, with the domain filled in. Leave out paths that don't
exist.

```
You are reviewing the written feature specs of a piece of software before
its architecture is designed and its code is written. You did not see the
conversations they come from. Change no files.

Read docs/milestones.md, GLOSSARY.md, docs/specs/ (every domain: you check
your own domain against all of them), docs/architecture/ and the project's
list of matters left to others (such as docs/launch-checks.md). The current
milestone is the first one without a "Delivered" line. Open the project's
design notes only to see whether they already settle a question you found.

Your domain: [DOMAIN, and the files it owns if it is split]

You have three roles.

CONSISTENCY. Do the specs of your domain contradict each other, a spec of
another domain, a glossary term or a decision file? Look especially where
two rules decide the same situation, where a rule links to another spec,
and where a term is used with two meanings. Quote both sides with their
file and rule name. The other document is not automatically right: judge
which side is newer and fits the milestone better, and propose changing
that one.

MISSING PIECES. Read as the architect and the programmer who must build
your domain without being able to ask anyone. Where would you have to guess
how the system behaves? Look for situations with no outcome, boundaries not
stated (limits, time zones, counts, what "today" means), states nothing
leads out of, failures and repeats (a request is sent twice, two devices
change the same thing), who may do it, what happens to data that already
exists, and what other domains' events (an account deleted or closed, a
block, content removed) do to your domain's data. Report a guess only if a
wrong one would matter. What does not change behaviour is left to the
architecture: don't report storage, modules or APIs.

The user wants few questions and proposals they can simply say yes to. So:

- Report only what would change what gets built, or force someone back to
  the spec during architecture or coding. Leave out style, wording and
  nice-to-haves.
- Work out the most likely answer yourself from the milestone, the
  documents and the other rules, and propose it. Don't propose what they
  show the user would refuse (see the milestone's "Left for later").
- An idea that is good but not needed for the current milestone is not a
  finding. List it under LATER in one line.
- When you are really not sure, say so and why.
- Check each finding before reporting it: search the specs for the
  situation so you don't report a gap another rule already fills.

Report, most important first:

FINDING: <the rule or subject>
Kind: <contradiction | gap | need>
Problem: <what goes wrong, in one or two sentences>
Source: <file#rule_name quotes that show it>
Proposal: <the exact rule or example, as it should read>
Settled by: <the document or rule that already answers this, or "user">
Confidence: <sure | not sure, because ...>

LATER: <idea>, because <reason>

NEEDS. Each spec lists in its frontmatter's `needs` the specs whose data or
behaviour it cannot be built or tested without (see FORMAT.md in the
to-spec skill). For each spec of your domain: is a spec missing from its
needs, one written later included? Is a listed need only a mention, which
the feature could be built without? A need comes from a rule's statement,
never from an example or a pointer alone. A wrong need reorders the whole
build. Also report a pointer (an example whose outcome is only "see [spec]")
whose linked spec does not state that outcome in a rule of its own.
Report each as a finding of kind "need", with the rule that shows it.

If there is nothing worth reporting, say "nothing important". That is a
good result, not a failure.
```

## 2. Sort the findings

Several reviewers find the same cross-domain problem from different sides: merge those first. Check the claims of every
contradiction against the files before you report it. Then sort into three piles:

- **Answered by the repo:** a document, the glossary or the designs already settle it, or only one answer makes
  sense. One line each, with the source.
- **Assumptions:** more than one answer is possible, but the most likely one is clear and small. One line each, with
  the answer you will write.
- **The user's:** it changes behaviour or scope, and more than one answer is reasonable. This includes reversing a
  confirmed rule. Group findings that share one decision (the same term or state seen from several domains) into one
  question.

Show the first two piles as lists the user can object to, and ask the third in one round, most important first (call
the Skill tool with `discuss` or `grilling`). Drop LATER ideas unless the user asks for them.

## 3. Apply

Apply only what the user approved, or did not object to:

1. Write every approved change to one list in a temporary file outside the repository, grouped by domain, each with
   its target `file#rule` and the wording. Decisions that touch several domains go first, with every file they touch.
2. Dispatch one sub-agent per domain, in parallel, each editing only its own spec files from the list, following
   `to-spec`'s FORMAT.md (rule names kept, a new rule on a story's `Rules:` line, removed rules to Retired,
   `generated`, `verified` and `pending` as an update requires; a change to `needs` alone changes nothing else).
3. Update the glossary, the milestones' left-for-later list and any design drift list yourself. This is the one place
   `to-spec` edits the glossary, and only with the user's answers.
4. Run `check-docs`'s `check` command until it prints `OK`.

Then go on with the report, listing what the review changed.
