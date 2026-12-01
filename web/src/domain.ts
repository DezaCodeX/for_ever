export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

export function validateMessageText(value: string): string {
  const text = value.trim();
  if (!text) {
    throw new Error("Write a message before sending.");
  }
  if (text.length > 2000) {
    throw new Error("Messages can be up to 2,000 characters.");
  }
  return text;
}

export function makeInviteCode(
  fillRandomValues: (bytes: Uint8Array) => Uint8Array = (bytes) =>
    globalThis.crypto.getRandomValues(bytes),
): string {
  const bytes = fillRandomValues(new Uint8Array(4));
  const suffix = Array.from(bytes, (byte) => (byte % 36).toString(36))
    .join("")
    .toUpperCase();
  return `HS-${suffix}`;
}

export function formatMessageTime(value: unknown): string {
  if (
    !value ||
    typeof value !== "object" ||
    !("toDate" in value) ||
    typeof value.toDate !== "function"
  ) {
    return "just now";
  }
  const date = value.toDate();
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
