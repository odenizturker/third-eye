# Review

You wrote the code, so you are the worst judge of it. Reviewers who did not see you work each look at it from one point of view, because one reviewer asked for everything finds the loudest problem and stops. Their colours at the end become the opinion on the pull request.

**No fix goes to the user without a reviewer having seen it.** So the rounds go on until one of them leads to no change, as section 3 says. Each looks only at what changed since the one before, so they get shorter by themselves.

A clean merge of the main branch is no change to review, and neither is the pull request's own text or its pictures.

**In a stack, every pull request is reviewed on its own,** as if it were the only one: its own reviewers with fresh contexts, its own rounds, its own opinion. A reviewer of one part never goes on to the next, and no part is skipped because it is small or closes no rule. In the prompt below:

- `[DIFF COMMAND]` compares the part with the branch it stands on, not with the main branch.
- `[RULES]` are the rules this part closes, or what it prepares when it closes none.
- What a later part builds goes under "Empty on purpose", so that nobody reports it as missing.

A fix brought up from a part below changes the parts above it. Where it needed more than a clean merge there, such as a conflict settled by hand, those parts get one more round too.

## 1. First round

Dispatch one sub-agent per point of view below, in parallel, each with a fresh context window and the prompt that follows. **Design** is dispatched only when the diff changes something a person sees.

Fill in the prompt and nothing more: a reviewer who is told your reasons and doubts sees the code through your eyes.

```
You are reviewing the code of one ticket before its pull request is opened.
You did not write it.

Leave the repository as it is: the author may be working in it. Only read
there. Run nothing in it that writes: no checkout, stash or fetch, no
install, build or test, no new file. To run or try something, clone it into
a new temporary folder and begin every such command with `cd <that folder> &&`,
because a shell can start in the repository again.

The change: run `[DIFF COMMAND]`. Read the files around it as you need.
The ticket: [TICKET]. It closes these rules: [RULES, or the kind and subject].
Empty on purpose, or waiting for work outside the code: [EACH STAND-IN AND
MANUAL STEP, or none]. Report one only when it does harm as it is.
Read each rule and its examples in docs/specs/, the entry points file or
shared module that owns it, the data file of its domain,
docs/architecture/contract-conventions.md, docs/architecture/guardrails.md
(its Review only section is for you), GLOSSARY.md, and the project's
instructions (CLAUDE.md, AGENTS.md). Read docs/architecture/libraries.md too,
and every other decision file that docs/architecture/index.md lists and the
change touches.

Your point of view, and the only one you report on: [POINT OF VIEW]

- The contract in docs/architecture/ is settled. If the code follows it and
  it is wrong, report that with Kind: contract.
- Leave out what the gate already checks, what the ticket did not touch, and
  matters of taste.
- Check each finding against the code before you report it. When a finding
  says that something goes wrong when the code runs, give the situation that
  shows it, with real values and the outcome you expect, so the author can
  write the test. Say whether you ran it.
- Report the problem and leave the solution to the author, who knows why the
  code is the way it is. Write no code for them. You may add a suggestion in
  words, as an idea they are free to drop: another name for a badly named
  variable, or "the project already has a helper for this".

Report, most important first:

FINDING: <what is wrong, in one sentence>
Weight: <important: a person would be right to stop the merge for it |
        minor: better, but the merge need not wait>
Kind: <code | contract>
Where: <file:line>
Why: <what goes wrong, for whom, in a concrete situation>
Shown by: <the situation and its expected outcome, or the line, rule or doc
          that settles it>
Suggestion: <optional: an idea in one sentence, no code>

Then your opinion on merging, from your point of view alone:

OPINION: <green | yellow | red>
Because: <one sentence>
Look at: <file:line and the question a person should answer there; only for
         yellow>

- green: nothing here needs a person. Minor findings don't change that.
- yellow: no known important problem, but you can name one place a person
  has to look at, and why you could not settle it yourself.
  "Deleting an order deletes its invoices for good: is that meant?" is
  yellow. A general feeling of risk is green.
- red: an important finding is open.

"No findings, green" is a good result, not a failure.
```

## The points of view

1. **Correctness.** Does the code do the right thing in every situation, not only in the examples? Follow the data through: empty and missing values, the boundaries, two requests at once, the same request twice, an outside service that fails or is slow, a transaction that stops halfway, time zones. For a change that cannot be undone once it runs (a migration that drops data, a deletion, a message sent to people), say so in the opinion.
2. **Spec and tests.** Is each rule built whole, exactly as its statement and examples say, and nothing beyond the ticket? Does the code match the contract's types, results and constraints? For each example, find its test: is it at the place Rules owned names, does it take its expected value from the example, and would it fail if you broke the behaviour? Does each test pass alone and in any order, and would anybody miss it? Look for behaviour no rule asks for.
3. **Security and privacy.** Take the caller who should not get through: signed out, someone else's id, a changed request. Does every way in check who is asking, and does it reveal that something hidden exists? Is input checked where it arrives? Where do personal data, tokens and secrets go: logs, errors, results with a field too many, a service that may not have them?
4. **Readability and conciseness.** Can someone who has never seen this code follow it from top to bottom once? Names that say what they hold, by the naming rule of the `codebase-design` skill and the glossary's words; one job per function and per file; no code, parameter or case that could be deleted without losing anything; only comments the Comments section of that skill allows, and a better name in place of the others; the plain way of writing it over the clever one.
5. **Maintainability.** What will the next change cost? Judge the modules with the `codebase-design` skill: is there a lot behind each small interface, or does it only pass calls on? Look for the same knowledge in two places, a helper the project already has, one decision spread over many files, a layer or option nothing needs yet, code or a test that reads a file under `docs/`, code outside the Layout, and code that goes against a decision file (a raw query where `libraries.md` asks for the query builder) or the project's own rules in its instructions.
6. **Design.** Does the screen look like its design? The project's instructions say where the designs are, how to photograph a design state and the running screen, and which differences are known.
   Pick the design states that the ticket's rules describe, open the screen in the same state with the same example data, photograph both and compare them side by side: what is missing or extra, order, alignment, spacing, size, colour, text, and what is cut off. Small differences in fonts, maps and the system's own bars are no findings. Save the photographs outside the repository, name the states you compared in `Because`, and list each photograph's path under your opinion, for the pull request. When the project does not say how to photograph its screens, or the tools for it don't work here, the opinion is `not checked` with the reason, in place of a colour.

## 2. Settle the findings

Merge findings that several reviewers share. A finding is a claim to check, not an order, and how to fix it is yours to decide: a suggestion is only an idea. For each one:

- **It says something goes wrong at run time:** write a test for the situation `Shown by` gives. When it fails as the reviewer said, keep the test and fix the code. When it passes, reject the finding with that output.
- **It is right:** fix it. A minor one too, unless the fix is larger than the problem.
- **It is wrong, or would make the code worse:** reject it, with the reason in one sentence. Two reviewers asking for opposite things is settled by the spec first, then by the simpler code.
- **It is about the contract:** the contract is not yours. An important one stops the ticket as step 1 of [SKILL.md](SKILL.md) says; a minor one goes into the pull request, or into a follow-up when it needs an answer after the merge.

Commit the fixes and run the gate.

## 3. The next rounds

The review is over when a round led to no change and you rejected no important finding in it, or when a reviewer repeated an important finding that you had already rejected and nothing else changed.

Otherwise go back to **every** reviewer, the ones with no findings too, because their opinion was about code that has changed since. Continue the same sub-agent where the harness can; otherwise start a fresh one with the prompt above and its first report. Give each:

```
The author has answered your findings:

[EACH FINDING OF THIS REVIEWER: fixed in <commit>, or rejected because ...]

The changes since you looked: run `[DIFF COMMAND]`, from the commit you
reviewed to the latest one. They also hold fixes for other reviewers.

Check that your findings are settled, and look at the new changes from your
point of view. Report a new finding only when these changes caused it.

The author can be wrong about a rejected finding, and so can you. Check the
reason against the code: withdraw the finding when the reason holds, and
report it again, answering the reason, when it does not.

Report in the same format and end with your opinion on the code as it is now.
```

Settle this round's findings the same way, and give the fixes to the reviewers again.

From the third round on, fix important findings only: late small fixes often undo earlier ones. A minor finding of such a round stays open and is listed in the opinion.

Five rounds are the limit, counted anew after the user's comments. When the fifth still has an important finding, leave it open and stop.

## 4. The opinion

The reviewers' last opinions are about the code as it is now, so they stand as they are, with two exceptions:

- An important finding that you rejected and its reviewer repeated: **yellow**, with both views in a sentence each.
- An important finding still open: **red**.

Code that changes after that, such as a fix for CI, gets one more round before its opinion is posted.
