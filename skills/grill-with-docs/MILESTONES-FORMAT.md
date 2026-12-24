# Milestones format

`docs/milestones.md` says what gets delivered when. It is the measure for "is this needed now?": the interview filters its questions by it, and the reviewers judge scope by it. It is a living document that always holds the latest plan.

```md
# Milestones

## 1. First paying customers

**Goal:** a customer can order and pay without talking to us.

**Delivered:** 2026-11-30

**Delivers:**

- Placing an order
- Paying by card

**Left for later:**

- Gift cards: nobody has asked for them yet

## 2. Self-service refunds

**Goal:** support no longer handles ordinary refunds by hand.

**Delivers:**

- Refunding a delivered order, in full or in part

**Left for later:**

None.
```

- Milestones are in order. The **current** milestone is the first one without a `Delivered` line. Add that line, with the date, only when the user says the milestone is delivered.
- **Goal** is one sentence: what is true for the user of the product once it is delivered.
- **Delivers** lists features in the project's own language, one line each. No rules, no technical content: those belong in the specs and the architecture docs.
- **Left for later** lists what was deliberately kept out of this milestone, each with a short reason. When an item gets a milestone, move it to that milestone's Delivers. Never list it in two places.
- In a project that already has code, start from today: write the milestones that are still ahead, not the ones behind.
- Plan only as far ahead as the user has actually decided. One milestone is enough.
