# Pull request

Everything here is read on a phone by someone who did not see the work. Short lines, links to the place, no story of how it was built.

## Description

The title is the ticket's title. The body holds these sections, leaving out the ones with nothing to say:

```markdown
Closes #41

## Merging confirms

- An order keeps the payment provider's id of each refund: [`orders/data.md`](https://github.com/acme/shop/blob/3f2c1ab/docs/architecture/orders/data.md)

## Before you merge

- [ ] Before the launch: put the lawyer's text in place of the placeholder in `refund-terms.en.json`.

## What works now

A customer can refund some of the items of a delivered order.

- `orders.refund_window`: 3 tests in `refunds.test.ts`
- `orders.partial_refund_allowed`: 2 tests in `refunds.test.ts`

## Tried in the running program

On an iPhone 17 simulator:

- ✅ Refund one of three items, close the app, open it again: the order shows the refund
- ⚪ Pay by card: needs a person at the bank's page

## Empty for now

- The refund receipt screen is blank: its rules are closed by #47.

## Follow-ups

- #52 waits for your answer: how long is an export file kept?
- #53 sorts order numbers as numbers in the export.

## Worth knowing

- Refunds are locked per order, so two requests at once cannot refund the same item.
```

- **Merging confirms:** when the pull request changes a file in `docs/specs/` or `docs/architecture/`, what each change decides, one line each, with a link to the file. The user confirms a doc by merging it, so nothing that is decided there may be missing from this list. A change of wording that decides nothing is left out. It comes first.
- **Before you merge:** manual work outside the code, one checkbox each: a placeholder to fill, a try on a real device, an account the design missed, with its setup ticket. Say when it can wait for the launch. It comes this early because nothing else in the pull request reminds the user of it.
- **What works now:** what a person can do now, then each closed rule with its tests. For a ticket that closes no rule, what the subject doc asked for.
- **Tried in the running program:** where it ran, then one line per walk with what was seen: ✅ it worked, ❌ it does not work yet, with the reason, ⚪ not tried, with the reason. Only what you really walked through gets a ✅; a passing test is not a walk.
- **Empty for now:** the stand-ins, each with the ticket that fills it when there is one, and the parts of a later ticket you had to build.
- **Follow-ups:** each follow-up ticket opened, and each open ticket that got a comment, in one line; the ones that wait for the user's answer first.
- **Worth knowing:** a column added to a data file, a contract remark from the review, a choice behind the contract that a later ticket will meet. Three lines at most.
- **Screens:** when the pull request changes something a person sees, the design and the running screen side by side, one row per state the design reviewer compared. They come right after What works now. See [Screens](#screens).

A local ticket has no `Closes` line: its file is deleted in the pull request. When the project has no remote at all, the branch is the result, and the description and the opinion go into the report.

## Screens

The design reviewer's photographs go on the pull request, so the user can judge the look without starting the app.

- Take a screen again when a later fix changed how it looks. When that is not possible, say so above the table.
- Say what the photographs come from when it is not what people will use: "from the browser build, not a phone".
- They show example data only, never a real person's.
- Where they are kept is the project's to say. When it says nothing, put them on a branch of their own, `screenshots/pr-<number>`, with no history and nothing else on it, and link each as `https://github.com/<owner>/<repo>/blob/screenshots/pr-<number>/<state>.png?raw=true`. The main branch then never carries them, and whoever can read the repository can see them.
- When there are none, because the opinion on the design is `not checked`, leave the section out: the opinion gives the reason.

## A stack

A ticket built as a stack ([SKILL.md](SKILL.md#a-ticket-too-big-for-one-pull-request)) has one pull request per part. Each has its own description and its own opinion, about its own part only.

- Its base is the branch of the part before it, and the main branch for the first one. The diff then shows only its own part.
- Its title is the ticket's title and what this part builds, with no number: "Refund part of a delivered order: the endpoint".
- Its first line is `Part of #41. Merge after #58.` Only the last part says `Closes #41`, and only there is a local ticket's file deleted.
- What works now names the rules this part closes. A part that closes none says what the next one builds on it.
- A comment is answered in the part it was made on, and fixed in every open part that has the same problem. Each part that a fix changed goes back to its own reviewers and gets a new opinion. Bring each fix into the parts above it, in order, and run the gate in each.
- When a part is merged, bring the main branch into the next one and make the main branch its base, unless the tracker already did.

## Opinion

Once CI has finished, post one comment. Post one only after a review: when no reviewer has looked at anything new, the last opinion still stands, and a second comment that says the same is noise. An answered question, a new picture or a changed description brings no new opinion. You assemble it and add no judgement: the colours and reasons are the reviewers', word for word, except where "The opinion" in [REVIEW.md](REVIEW.md) changes them.

```markdown
### 🟡 Human review recommended

| Point of view | Opinion | Because |
|---|---|---|
| Correctness | 🟢 | Every example holds, also with two requests at once |
| Spec and tests | 🟢 | Both rules are built whole and tested |
| Security and privacy | 🟡 | A refund's amount is logged with the customer's id: is that allowed? Look at `refunds.ts:41` |
| Readability and conciseness | 🟢 | No findings |
| Maintainability | 🟢 | One minor finding, fixed |
| Design | ⚪ | Not checked: the emulator does not start on this machine |

**Findings:** 6 found, 4 fixed, 2 rejected, 0 open
**Rejected:** "Cache the order" (nothing reads it twice); "Split `requestRefund`" (it does one job)

<sub>For commit `a1b2c3d`. Advice only: the decision is yours.</sub>
```

The heading is the worst colour in the table, by rule:

| Heading | When |
|---|---|
| `### 🟢 Approval recommended` | every opinion is green |
| `### 🟡 Human review recommended` | at least one is yellow, none is red |
| `### 🔴 Not ready to merge` | one is red, or CI is not green |

⚪ `Not checked` changes no colour. Use these headings exactly: they are how the opinions are found and compared with what the user did.

## Answering comments

Work in the ticket's worktree, as step 1 of [SKILL.md](SKILL.md) says. When it is gone, make it again from the pull request's branch.

The user's comments are read as a colleague's: worth taking seriously, and not always a request. Some only ask, some are ideas, and some are wrong. Check each one against the code, the spec and the contract before you decide, and start your answer with the **tag** that says how you took it:

| Tag | The comment is | What you do |
|---|---|---|
| `[question]` | asked to understand | Answer it. Change no code |
| `[valid]` | a real problem | Fix it, with a failing test first when it is a bug. Say what was wrong and the commit that fixes it |
| `[nice-to-have]` | an improvement the ticket does not need | Say whether you would do it and what it costs. Change nothing until the user decides |
| `[disagree]` | a request you think is wrong | Say why, with the line, rule or doc that shows it. Change nothing until the user decides |

- When you cannot tell a question from a request ("why is this a separate function?"), it is a `[question]`: answer it, and offer the change in the same answer.
- A comment that makes two points gets one tagged paragraph for each.
- **A comment is about every place like it,** not only the line it was made on. Before you fix a `[valid]` one, search the whole pull request, the other parts of its stack included, for the same pattern, fix it everywhere, and name the other places in the answer: "Also in `exports.ts` and `invoices.ts`." The same pattern in code the ticket did not touch is a follow-up.
- Answer in the comment's own thread. A comment without one, in the general conversation or a review's summary, gets a new comment: the tag, then a link to the comment it answers. When the user's reply changes how you take it, start the next answer with the new tag: the last tag in a thread is the one that counts.
- A comment by anyone but the user is answered the same way, but its change waits for the user.
- When the user decides on a `[nice-to-have]` or a `[disagree]`, do what they decided. When that is "yes, but not in this pull request", open a follow-up for it and link it in the answer.

A `[valid]` answer ends with where the problem got through, so the skills and docs can be improved later:

```markdown
[valid] A refund on the 30th day was refused, because the days were counted in UTC. Fixed in `d4e5f6a`.
Gap: implementer, the contract names the customer's time zone. Missed by: correctness.
```

- **Gap** is the earliest step that could have prevented it: `spec`, `architecture`, `ticket` or `implementer`, with the reason in a few words.
- **Missed by** is the reviewer whose point of view covers it, or `none` when no point of view does.
- When the contract has to change, do as step 1 of [SKILL.md](SKILL.md) says. When the spec has to change, leave the rule as it is and say that `to-spec` has to change it. Either way the problem stays open: say in the answer that the pull request is not ready to merge. The opinion after the next review is red and names it.

The tag also marks the comment as an agent's, since an agent often writes from the user's own account. A comment that starts with neither a tag nor an opinion heading is the user's.

After changing code, run the gate and push. Then every reviewer that has a colour in the last opinion looks at the changes, with the prompt of "The next rounds" in [REVIEW.md](REVIEW.md), the user's comments in place of the findings. The rounds go on as that section says, so every fix is seen, the ones the reviewers led to as well. In a new session, where the first reports are gone, start each reviewer fresh with the first-round prompt and its row of the last opinion.

When the reviewers are done, post a new opinion comment. The older one stays, so the two can be compared. When no code changed, there is nothing to review and no new opinion.
