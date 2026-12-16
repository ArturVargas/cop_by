import assert from "node:assert/strict";
import test from "node:test";
import { displayUsdcInput, normalizeUsdcInput, parseUsdcPaste } from "./format-usdc";

test("wallet amounts group digits without changing the exact amount", () => {
  assert.equal(displayUsdcInput("1000"), "1\u202f000");
  assert.equal(displayUsdcInput("1234567.50"), "1\u202f234\u202f567,50");
  for (const amount of ["", "0.", "1000", "0.0000001", "123456789012.3456789"]) {
    assert.equal(normalizeUsdcInput(displayUsdcInput(amount)), amount);
  }
  assert.equal(normalizeUsdcInput("1,5"), "1.5");
  assert.equal(normalizeUsdcInput("0,25"), "0.25");
  assert.equal(normalizeUsdcInput("12.34"), "12.34");
  assert.equal(normalizeUsdcInput(",5"), "0.5");
});

test("pasting accepts explicit grouping and never guesses ambiguous amounts", () => {
  for (const value of ["1,000.50", "1.000,50", "1 000,50", "1000,50", "1\u202f000,50"]) {
    assert.equal(parseUsdcPaste(value), "1000.50");
  }
  assert.equal(parseUsdcPaste(" 7 USDC"), "7");
  assert.equal(parseUsdcPaste("0,123"), "0.123");
  assert.equal(parseUsdcPaste("1.234.567"), "1234567");
  for (const value of ["1,000", "1.000", "1,234", "12.34,56", "-10", "1 2", "1,2,3"]) {
    assert.equal(parseUsdcPaste(value), null);
  }
});
