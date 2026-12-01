const assert = require("node:assert/strict");
const test = require("node:test");
const { isSecureWebSocketUrl, isValidCallRoomId } = require("./roomValidation");

test("accepts secure LiveKit WebSocket URLs", () => {
  assert.equal(isSecureWebSocketUrl("wss://heartsync-aayc6536.livekit.cloud"), true);
});

test("rejects insecure or malformed LiveKit URLs", () => {
  assert.equal(isSecureWebSocketUrl("https://example.com"), false);
  assert.equal(isSecureWebSocketUrl("wss:relative"), false);
  assert.equal(isSecureWebSocketUrl(null), false);
});

test("accepts generated call room IDs", () => {
  assert.equal(isValidCallRoomId("call_0123456789abcdef"), true);
});

test("rejects malformed or oversized room IDs", () => {
  assert.equal(isValidCallRoomId("room-private"), false);
  assert.equal(isValidCallRoomId("call_"), false);
  assert.equal(isValidCallRoomId(`call_${"a".repeat(81)}`), false);
  assert.equal(isValidCallRoomId(null), false);
});
