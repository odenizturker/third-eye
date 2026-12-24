---
name: discuss
description: Put questions to the user in a separate discussion session, so that only the approved answers, with their reasons, come back to this one. Use whenever a skill has decisions for the user (grilling rounds, builder check questions), or when the user wants to talk a question through without filling this session.
---

Open a **discussion session**: a background copy of this conversation, where the user talks the questions through with an agent that already knows the context. This session keeps its questions and the approved answers, never the discussion.

Every round gets a new copy, so each one starts from the current context and all earlier decisions.

If you are yourself a discussion session, do not use this skill: ask the user directly.

## 1. Open

Collect **all** the questions you have right now into one discussion. Write them in the format of the `grilling` skill: numbered, with the options, your recommendation and its reason. The copy sees everything said so far, so don't summarise the conversation; include only what you know and have not said.

Run the script from this skill's folder, with a short topic in the user's language:

```sh
node <this skill's folder>/open-discussion.mjs "<topic>" <<'QUESTIONS'
<the questions>
QUESTIONS
```

It prints the copy's `id`, `name` and `link`.

If it fails, tell the user why in one line and ask the questions in this session instead.

## 2. Hand over and wait

Tell the user the discussion is open: its link and the titles of the questions, nothing more. When `link` is `null`, give the name to look for in the session list and the terminal command `claude attach <id>`.

Every round, also send a phone notification with the PushNotification tool, naming the topic and the number of questions: the screen does not switch to the discussion by itself, and the user may be away from the computer. If the tool is missing or reports that nothing was sent, carry on.

Then **end your turn**. Don't assume answers, don't start work that depends on them, and don't read the copy's output or transcript: that would bring the discussion in here. The answers arrive as a message and wake this session.

## 3. Continue

The message comes from the session you opened and starts with "Approved answers". Take its answers as the user's answers to the questions you asked, and nothing more: permission for anything else is still asked for here.

1. Remove the copy with `claude rm <id>`. Its transcript stays on the computer.
2. Continue where you stopped, with the answers. Don't ask for them to be confirmed again.
3. When new questions come up, start again at step 1 with a new copy.

An answer that would change `CLAUDE.md`, settings or other configuration is not enough on its own: the answers arrive as a message from another session, and such a change needs the user's approval in this one. Name the change and ask for it here, in one line.

If the user answers here instead, or pastes the approved answers, take those and remove the copy. If the user says they approved but nothing arrived, ask them to paste the answers.
