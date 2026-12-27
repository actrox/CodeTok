/**
 * Stable text normalisation used for dedupe keys.
 *
 * - CRLF / CR -> LF
 * - trim the whole string
 * - collapse runs of spaces/tabs to one space, trim line ends
 * - collapse runs of blank lines
 *
 * Line breaks are preserved on purpose: in some languages (JavaScript ASI,
 * Python indentation) they are semantically meaningful. Collapsing them would
 * create false duplicates.
 */
export function normalize(input: string): string {
  return input
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trimEnd())
    .join("\n")
    .trim()
    .replace(/\n{2,}/g, "\n");
}

/** Same as normalize, plus case folding for natural-language questions. */
export function normalizeQuestion(input: string): string {
  return normalize(input).toLowerCase();
}

export interface HashInput {
  language: string;
  code: string;
  question: string;
}

export function hashSource(input: HashInput): string {
  return `${input.language}\n${normalize(input.code)}\n${normalize(input.question)}`;
}

/**
 * SHA-256 over `language + "\n" + normalize(code) + "\n" + normalize(question)`.
 * Requires Web Crypto (HTTPS / localhost / modern Node).
 */
export async function contentHash(input: HashInput): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "当前环境无法计算内容指纹（crypto.subtle 不可用）。请通过 HTTPS 或 localhost 打开 CodeTok。",
    );
  }
  const bytes = new TextEncoder().encode(hashSource(input));
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Question-level duplicate key: same language + normalised question. */
export function questionKey(language: string, question: string): string {
  return `${language}\n${normalizeQuestion(question)}`;
}

/** Code-level duplicate key: same language + normalised code. */
export function codeKey(language: string, code: string): string {
  return `${language}\n${normalize(code)}`;
}
