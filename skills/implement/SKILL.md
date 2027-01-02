---
name: implement
description: "Build one ticket into a reviewed pull request: test-first from the spec's examples, reviewed by fresh sub-agents from up to six points of view until every fix has been seen, with the reviewers' opinion on merging posted on the pull request. A big ticket becomes a stack of small pull requests. Also answers the user's comments on that pull request."
argument-hint: "<ticket: an issue number or a file under docs/tickets/>"
disable-model-invocation: true
---

# Implement

Turn one **ticket** into one pull request the user can decide on, or into a stack of them when one would be too long to read. The spec says what to build, the architecture docs fix the contract, and everything behind the contract is yours to decide.

**The work runs unattended, so never ask the user anything**, not in the middle and not in the report. The project's instructions on how to put a question to the user are for sessions the user takes part in. Whatever comes up goes one of three ways:

- **It is behind the contract:** decide it. When a later ticket or the user will meet your choice, say it under Worth knowing in the pull request.
- **It needs the user, and this ticket can be finished without the answer:** put it on a ticket, with the answer you recommend, and carry on: [Follow-up tickets](#follow-up-tickets).
- **This ticket cannot be finished without the user:** stop, as below.

### Stopping

You stop in four cases only: a ticket that blocks this one is not done, or its status says it is taken or waiting; an account it needs is not set up; the contract cannot carry a rule (all three in step 1); or the gate cannot run on this machine because a tool is missing that you cannot install. A missing `fnox`, or its provider's own tool, counts as an account that is not set up. Never make the gate do less instead.

Write on the ticket what is missing and what you recommend, then notify the user in one line, with the ticket's number and what they have to do: "#41 waits for you: `PAYMENT_WEBHOOK_SECRET` is missing". Use the tool this session has for reaching the user when they are away (in Claude Code, `PushNotification`); with none, the report has to do. Notify only when you stop for something the user has to do: not for a ticket blocked by, or taken by, other work, not for a finished pull request, and not for a follow-up. The first case needs no note on the ticket either.

When the user commented on a pull request this skill opened, go straight to [Answering comments](PULL-REQUEST.md#answering-comments).

## 1. Take the ticket

1. Read the ticket and its comments. Stop, naming the reason, when a ticket in its Blocked by line is not done, or when its status is already `in-progress`, `needs-architecture` or `needs-decision`. A `setup` ticket is the user's to do, not yours: stop there too.
2. Read what the ticket stands for, as "Reading a ticket" in the `to-tickets` skill's [FORMAT.md](../to-tickets/FORMAT.md) lists it: the rules it closes, the contract that owns them, `docs/architecture/contract-conventions.md`, `docs/architecture/libraries.md` and every other decision file the ticket touches, and Gate, Layout, Protected and Banned markers in `docs/architecture/guardrails.md`. Call the Skill tool with `check-docs` for the `coverage` table, and with `codebase-design` for how to shape the code. For a ticket that closes no rule, read its subject doc; for a follow-up, its Why says what to do.
3. When the ticket shows something to a person and the project has designs, look at the design states its rules describe. The project's own instructions (`CLAUDE.md`, `AGENTS.md`) say where the designs are and which source wins where they differ.
4. When `docs/architecture/outside-setup.md` exists, find the accounts whose `Needed by:` line names an entry point this ticket builds, and run `check-docs`'s `setup` command with their names, under fnox as its SKILL.md shows. When a value is missing, stop before writing any code: reopen the account's setup ticket, or open it when there is none, add it to this ticket's Blocked by, and name the missing variables on it.
5. Work on a branch of its own, cut from the latest main branch, named `ticket/<number>-<slug>`, and always in a worktree of its own, never in the user's checkout, the first one `git worktree list` names. When the session already runs in a fresh worktree, use that one. Otherwise make one beside the checkout, in a folder no other has the name of, such as `../<project>-<number>`, and install the project's packages there. Run every command in it, the reviewers' too. It stays after the pull request is open, for the user's comments.
6. Set the ticket's status to `in-progress`: the label on GitHub, created when the repo does not have it, or the `status` of a local ticket file.

**The contract is read-only.** When it cannot carry a rule, contradicts itself, or the ticket needs a protected file that is not its subject to change, stop. Set the ticket to `needs-architecture`, write the reason and the change you recommend (a comment on the issue, `reason` in a local file), and notify the user. Two changes are yours to make, in the same pull request: a column only the domain's own code reads, added to the data file, and an account the design missed, added to the outside setup file and `fnox.toml`.

### A ticket too big for one pull request

The user reads every pull request, and one above about 1000 lines is read badly. Such a ticket is built as a **stack**: two or more parts, each a pull request on top of the one before. Nobody can tell the number of lines before the code is there, so don't estimate it: list the pieces first, then measure while you build.

1. **List the pieces** before you write code, in the order they stand on each other: what the ticket sets up (the start-up, a table), each entry point, each screen. The contract names them. The end of a piece is where the work can be cut.
2. **Measure after every commit,** and commit each time an example passes. Count the lines added and removed since the branch this part stands on, the tests included, lock files and generated files left out: `git diff --shortstat <that branch>... -- . ':!<lock file>'`.
3. **Cut above about 700 lines:** start no new piece. Finish the one you are in, and make what is there a part. The rest goes into the next one. A ticket that never gets there stays one pull request.

How to cut:

- A rule is closed whole in one part, and an example that falls on a later part's entry point moves the rule to that part.
- Each part makes sense without the next one, has tests for what it adds, and passes the gate alone.
- The first part keeps the ticket's branch. The next ones are `ticket/<number>-<slug>-2`, `-3` and so on, each cut from the one before.
- **Treat each part as a job of its own.** Take steps 2 to 4 of this skill whole for one part before you start the next: build it, run the gate, have it reviewed by every point of view its diff calls for, open its pull request and post its opinion. Never build the whole stack first and have it reviewed at once: that is the long diff again, which the stack is there to avoid. Don't wait for the user to merge a part before you start the next.
- When one piece alone passes 1000 lines, cut between two of its rules, at the commit where the earlier one is whole.

A change that cannot be cut, such as a name changed in every file, stays one pull request, however long. Say why in its first line. The ticket stays one ticket: it is done when the last part is merged.

## 2. Build it test-first

Follow [TDD.md](TDD.md). Go through the rules' examples one at a time: one example, one failing test at the place its Rules owned row names, the code that makes it pass, a commit.

- **Needed, but built by a later ticket** (a screen a button opens, a function another domain will fill): create it empty, a blank screen or a function that does nothing. When its contract returns something, return the most harmless answer the contract allows: `{ isMarketingAllowed: false }`, not `true`. List it in the pull request.
- **An example of this ticket needs it to pass** (a date's month name comes from a translation module a later ticket closes the rules of): build the part the example needs, for real, by its contract, and list it in the pull request.
- **Needed, but an account the design missed:** add it to `docs/architecture/outside-setup.md` as its section in the `to-architecture` skill's [FORMAT.md](../to-architecture/FORMAT.md) describes, its variables to `fnox.toml`, open its setup ticket, build everything around it with the service faked at its edge, and list it in the pull request as manual work.
- **Needed, but only for the launch** (a legal text, a DNS record): put a marked placeholder in its place and list it in the pull request as manual work. When the project keeps a list of what a launch waits for, add it there too.
- Everything else the ticket does not close stays out: another ticket has it, or a follow-up gets it.

A `gate` ticket has no examples. It builds what the guardrails file describes: the gate command, CI running it, every protected file complete, and the smallest package each of them needs to run, so that later tickets need not touch a protected file. Show that each check works by making it fail once on a deliberate mistake.

It also lets the user run the program on their own machine, as `libraries.md` says: one command starts every service the program needs beside it and keeps their data until the user deletes it. They read their address, name and password from the same environment variables as the program, through fnox where the project has it, so that nothing is written down twice. A password that only opens a database on that machine is no secret. `README.md` shows the way from a fresh clone to the running program. See it work once: write something, stop everything, start it again and find it there. When worktrees do not share the services, each worktree has its own data and its own port, which the service and the program read from the same variable. Docker Compose keeps the data of two folders apart, but not their ports: with one port for all, only one worktree can run its services, and a command run in another changes that one's data and reports success. See that work once too, with the services of two worktrees up at the same time: what is written in one is not in the other. A later ticket that needs one more such service adds it to the same command and to the README.

Then run the gate command. It must exit 0, and "Done" in the `to-tickets` skill's FORMAT.md must hold, before anyone reviews.

### Try it as a person would

Tests show that the parts work; only the running program shows that they work together. When the ticket changes something a person uses, go through it once in the running program before anyone reviews: on a simulator or an emulator for a phone app, in a browser for a web page. The project's `README.md` says how to start it, and with which tool to press and type.

- Take the ticket's examples that a person can walk through, and what they do right after: leave the screen, come back, close the program and open it again.
- Keep each walk as a scenario file where the project has a place for them, so the next ticket can run it again. It is not part of the gate unless the guardrails say so. See each one fail once, by leaving out the step it is about: a check that also matches the screen before it passes for nothing.
- What goes wrong is a bug the tests missed: write the failing test first, as for any other, then fix it, and walk through it again.
- A step that needs a person (a password, a fingerprint, a paid membership) is not worked around. Go as far as it, and put the rest under Before you merge in the pull request. Never sign in with an account you find on the machine, and keep its name and address out of every picture: use the test account the project gives you, or stop there.
- Where a walk ends on a screen that is still empty, give the screen its name in a throwaway copy, to see that the right one opened, and say so in the pull request.
- **Never stop what you did not start.** A port that is taken, or a simulator in use, means that another worktree's agent or the user is at work. Stop only your own: a process by the id you got when you started it, a container through your own worktree's Compose project, never by a name or a port. Stop all of it as soon as the walk is over, also what runs on in the background, such as a database: others wait for it.
- **The local database of the user's checkout is the user's**, and so is every other service and its data there. It can hold what took hours to import. Never start, stop, change or delete it, and run no migration or import against it: your worktree has its own. Before a command that deletes data, see that what it names is your worktree's.
- **See that the program that answers is yours** before you walk through it. Where the port was taken, your own did not start, and the address still answers, with another worktree's code.
- When what you need is taken, wait, and try again from time to time. When it is still taken after 30 minutes, go on with the ticket, and say in the pull request that the walk was not tried and why.
- When the program cannot run on this machine, or the project does not say how to start it, say so in the pull request. It does not stop the ticket.
- Walk through it again when a later fix changes what a person does or sees.

When the ticket's accounts are set up, also try the real service once by hand, with the test account's values and never in the gate, as far as it goes without a person at a screen. Start the program with `fnox exec -- <command>`, which gives it the values and hides them in its output. Never read a value yourself (`fnox get`, `fnox export`, printing the environment), and never write one into the repository, a ticket, a pull request or a prompt. Say in the pull request what was tried and what was not.

### Follow-up tickets

What you meet outside the ticket is not built here, and it is not lost either. It is work the ticket does not cover (a bug in code it only calls, a check worth adding), or a question for the user that this ticket can be finished without (how long is an export file kept?). Look for an open ticket that already covers it:

- **There is one:** add a comment to that ticket, or to `why` when it is a local follow-up. The ticket that writes the first database query is where "the server's error log prints the values of a failed query" belongs.
- **There is none:** open a `follow-up`, as "Tickets that close no rule" in the `to-tickets` skill's FORMAT.md describes it: `open` when the work is clear, `needs-decision`, with the answer you recommend, when the user has to answer first. On GitHub it gets the labels `ticket` and, for a question, `needs-decision`, created when the repo does not have them.

Either way, a question comes with your recommended answer. When another open ticket cannot be built without the answer, add the follow-up to that ticket's Blocked by.

A follow-up is worth a session of its own or an answer from the user. Something smaller is fixed when it is in code this ticket writes, and otherwise is one line under Worth knowing in the pull request. What the user must do before this merge stays in the pull request, under Before you merge. Never start on a follow-up in the same pull request.

## 3. Review

Follow [REVIEW.md](REVIEW.md): reviewers with fresh contexts each take one point of view, you fix or reject what they find, and they look at the fixes, until a round leads to no change. No fix reaches the user unreviewed.

Run the gate again after the last change.

## 4. Open the pull request

Follow [PULL-REQUEST.md](PULL-REQUEST.md): push the branch, open the pull request, wait for CI, then post the reviewers' opinion on merging as a comment.

When CI fails, fix the cause and push again; [REVIEW.md](REVIEW.md) says that such a fix is reviewed too. A failure you cannot fix after three attempts is reported in the opinion, which is then red.

Never merge the pull request, never approve it, and never change a doc's `lifecycle`.

## 5. Report

In a few lines: the pull request's link, or the stack's links in the order to merge them, its overall colour with the reason, the manual work waiting for the user, the empty stand-ins, and the follow-ups you opened, the ones that wait for an answer first. When you stopped instead, the reason and what would unblock the ticket. The report asks nothing: a question that is not on a ticket goes onto one first.

---

_Credit: the shape (test-first, then a review by sub-agents) and [TDD.md](TDD.md) are adapted from [Matt Pocock](https://github.com/mattpocock)'s [`implement`](https://github.com/mattpocock/skills/tree/main/skills/engineering/implement), [`tdd`](https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd) and [`code-review`](https://github.com/mattpocock/skills/tree/main/skills/engineering/code-review) skills in [mattpocock/skills](https://github.com/mattpocock/skills) (commit `558baad`). Here the places to test come from the architecture docs instead of a question to the user, the review has up to six points of view and goes on until every fix has been seen, and it ends in an opinion on merging. Used under the MIT License: see [LICENSE](./LICENSE)._
