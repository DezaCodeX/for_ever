import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatMessageTime,
  makeInviteCode,
  normalizeInviteCode,
  validateMessageText,
} from "./domain";

test("normalizes invite codes the same way as the Android repository", () => {
  assert.equal(normalizeInviteCode("  hs-4912 \n"), "HS-4912");
});

test("generates invite codes accepted by the existing Firestore rules", () => {
  const fillDeterministically = (bytes: Uint8Array) => {
    bytes.set([1, 2, 3, 4]);
    return bytes;
  };
  assert.match(makeInviteCode(fillDeterministically), /^HS-[A-Z0-9]{4}$/);
});

test("trims messages and rejects empty or oversized content", () => {
  assert.equal(validateMessageText("  hello  "), "hello");
  assert.throws(() => validateMessageText(" \n "), /Write a message/);
  assert.throws(() => validateMessageText("x".repeat(2001)), /2,000/);
});

test("formats Firestore timestamps and handles pending server timestamps", () => {
  assert.equal(formatMessageTime(null), "just now");
  assert.match(
    formatMessageTime({ toDate: () => new Date("2025-01-01T10:05:00") }),
    /\d/,
  );
});
