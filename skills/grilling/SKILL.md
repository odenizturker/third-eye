---
name: grilling
description: Grill the user relentlessly about a plan, decision or design, in rounds of numbered questions with recommended answers. Use when the user wants their thinking stress-tested, says "grill", or another skill needs decisions put to the user.
---

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round: number each question and give your recommended answer. Put the round to the user with the Skill tool and `discuss`, which opens a separate session to talk it through and brings back only the approved answers. Then wait for the user's answers before the next round.

Format each question like so, with `---` between questions:

```
❓ **Q1** - **<title>**: <what is undecided and why it matters, 1–2 lines> (<source>)
- <option> → <consequence>
- <option> → <consequence>

➡️ <recommendation>, because <reason>. Cost: <cost>.

---

❓ **Q2** - **<title>**: <what is undecided and why it matters, 1–2 lines>

➡️ <recommendation>, because <reason>.
```

Q2 shows the parts that are optional:

- `<source>` is where the question comes from: a file, a spec rule, something the user said, a research finding. Leave it out when there is none; never invent one.
- List options only when there are real alternatives. A plain yes/no decision has none.
- Leave `Cost` out when the recommendation has none.

Keep each question short. The user can ask "why?" about any question: say so once, in the first round. A "why?" settles nothing, so answer it and put the question again.

If your recommendation adds a decision the question didn't ask, make it its own question: in this round if it stands alone, in a later round if it depends on this one's answer.

Take "yes" to a question's number as accepting its recommendation.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

## Ask little

The user should be able to answer most questions with "yes". Aim for the fewest questions that still leave nothing to guess:

- Work out the likely answer first, from `docs/milestones.md` if it exists, the project's documents and the earlier answers. Recommend that. Never recommend something they show the user would refuse.
- A decision they already settle is not a question. Settle it, and list it when you close.
- Something the current milestone doesn't need is not a question either. Put it on a **left for later** list and show that list once, when you close. The exception is something the user explicitly asked for: postponing that is their decision, so ask.
- When you are really not sure what to recommend, say so and why. Don't hide it behind a confident recommendation: the doubt comes back later as a bigger problem.

## Facts are yours, decisions are the user's

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), dispatch a sub-agent with a fresh context window to find it; don't ask the user for anything you could look up yourself. When the fact lives outside the working directory (third-party documentation, an API's limits, what a library or service supports), call the Skill tool with `research` instead. Don't block on either: a running lookup is an unsettled prerequisite, so only the questions downstream of it wait for the report; ask the rest of the frontier now.

The _decisions_ are the user's: put each to them and wait.

## Done

The session is done when the frontier is empty: every branch of the design tree visited, nothing left silently assumed. Show what you settled without asking, one line each with its reason, and the left for later list. Do not act on it until the user confirms you have reached a shared understanding.

---

_Credit: adapted from [Matt Pocock](https://github.com/mattpocock)'s [`grilling`](https://github.com/mattpocock/skills/tree/main/skills/productivity/grilling) skill in [mattpocock/skills](https://github.com/mattpocock/skills) (commit `a496f55`). The round format here is shorter (options with their consequences, a reasoned recommendation and its cost), and the routes to `research` and `discuss` and the "Ask little" section are added. Used under the MIT License: see [LICENSE](./LICENSE)._
