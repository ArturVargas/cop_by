import assert from "node:assert/strict";
import test from "node:test";
import { paymentBalance } from "../../payment-balance";

test("new bank payments need a known, positive balance", () => {
  for (const value of [null, "0", "0.0000000", "invalid", "-1"]) {
    assert.equal(paymentBalance(value).blocked, true);
  }
  assert.equal(paymentBalance("0.0000001").blocked, false);
});

test("the full quoted debit including fees must fit at ledger precision", () => {
  assert.deepEqual(paymentBalance("5.0249999", "5.025"), { blocked: true, missing: "0.0000001" });
  assert.equal(paymentBalance("5.0250000", "5.025").blocked, false);
  assert.equal(paymentBalance("5", "5.025").missing, "0.025");
  assert.equal(paymentBalance("5", "invalid").blocked, true);
});
