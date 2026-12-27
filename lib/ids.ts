/** RFC 4122 UUID when available, with a graceful fallback for old WebViews. */
export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const random = Math.random().toString(16).slice(2);
  return `${Date.now().toString(16)}-${random}`;
}
