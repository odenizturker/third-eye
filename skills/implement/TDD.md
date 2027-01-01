# Test-first

Every example in a spec is a test waiting to be written. Write that test first, see it fail, then write the code: a test that was never red proves nothing.

## The loop

For each rule the ticket closes, in the order that lets the work grow from the simplest case, take its examples one by one:

1. **Red.** Write one test for one example, at the place the rule's Rules owned row names for it, titled `[<domain>.<rule_name>] ...`. Run it. It must fail because the behaviour is missing: a test that fails on a missing import or a typo is not red yet, and one that passes at once is testing something else or something already there. When it is already there ("no password is asked for"), break the code to see the test fail, then put it back.
2. **Green.** Write the least code that makes it pass. Run that file's tests.
3. **Next example.** What the last one taught you shapes the next.

- **One at a time.** Writing all the tests first tests the behaviour you imagined, not the one you are building.
- **Clean up after green, not during it.** When an example passes and the code has become hard to follow, reshape it with the tests green, before the next one. A comment that explains what the code does is a sign of it: the `codebase-design` skill says which comments stay. The review looks at the whole.
- **A changed rule** starts by changing its test to the new outcome. **A retired rule** starts by deleting its tests, then the behaviour.
- **A bug you find on the way,** or that a reviewer reports, gets a failing test before its fix.

## Where a test goes

The architecture has decided it, so there is nothing to ask: the entry points and operations in the rule's Rules owned row, tested as a caller would use them. An endpoint over HTTP against a real database, a screen opened at its route with the network faked at its edge, a shared module through its Interface, a job by running it. Only outside services are faked.

Add a test at a seam of your own only when a module behind the contract has cases no example reaches.

## A test worth keeping

Judge each test by two edits you could make to the code:

- **Break the behaviour** (return the wrong amount, skip the check). The test must fail.
- **Rewrite the inside** and keep the behaviour. The test must still pass.

```ts
// The expected value comes from the spec's example, and the outcome is read the way a caller reads it.
test("[orders.partial_refund_allowed] refunds 2 of 3 items and leaves the order delivered", async () => {
  const order = await placeDeliveredOrder({ itemPricesInCents: [1000, 500, 700] });
  const refund = await requestRefund(order.id, [order.items[0].id, order.items[1].id]);
  expect(refund).toEqual({ kind: "accepted", amount: { amountCents: 1500, currency: "EUR" } });
  expect((await getOrder(order.id)).order.state).toBe("delivered");
});
```

Six ways a test stops being worth it:

- **It repeats the code.** `expect(refund.amount).toBe(sumPrices(items))` agrees with any bug in `sumPrices`. Write the number from the example.
- **It looks inside.** It counts calls to an internal function, or reads the table when an endpoint shows the same fact.
- **Its fake is invented.** A fake payment provider that answers what the real one never would. Take the answer from the provider's docs or a recorded response.
- **It was loosened to pass.** An assertion changes only when the spec changed.
- **It needs another test.** It reads an order that an earlier test placed, or counts every row of a table that others write to. Each test sets up what it needs and passes alone, in any order and beside every other test file: run the new tests alone and in a shuffled order once to see it.
- **It guards against something nobody built.** `expect(screen).not.toShow("Pay with a gift card")`, where no gift card was ever planned, passes for ever and tells nobody anything. Test that something is absent only when an example says so ("an order past its refund window → no refund button"), and break the code once to see that test fail.
