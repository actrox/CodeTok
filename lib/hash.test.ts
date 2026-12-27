import { describe, expect, it } from "vitest";
import {
  contentHash,
  hashSource,
  normalize,
  normalizeQuestion,
  questionKey,
} from "@/lib/hash";

describe("normalize", () => {
  it("normalises line endings, outer whitespace, blank lines and inline runs", () => {
    expect(normalize("  a  \r\n\r\n  b\t\tc  ")).toBe("a\n b c");
    expect(normalize("\n\n\tconst  x = 1;\t\n\n")).toBe("const x = 1;");
  });

  it("preserves line breaks because they can be semantic", () => {
    expect(normalize("a\nb")).toBe("a\nb");
    expect(normalize("a\nb")).not.toBe(normalize("a b"));
  });

  it("folds case only for natural-language questions", () => {
    expect(normalizeQuestion("  What   does THIS print? ")).toBe(
      "what does this print?",
    );
    expect(questionKey("javascript", " 输出 什么？ ")).toBe(
      "javascript\n输出 什么？",
    );
  });
});

describe("contentHash", () => {
  it("is a stable SHA-256 hex digest", async () => {
    const a = await contentHash({
      language: "javascript",
      code: "const x = 1;",
      question: "输出什么？",
    });
    const b = await contentHash({
      language: "javascript",
      code: "  const   x = 1;  \n",
      question: " 输出什么？ ",
    });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
  });

  it("changes when language, code or question changes", async () => {
    const base = await contentHash({
      language: "javascript",
      code: "const x = 1;",
      question: "输出什么？",
    });
    const language = await contentHash({
      language: "typescript",
      code: "const x = 1;",
      question: "输出什么？",
    });
    const code = await contentHash({
      language: "javascript",
      code: "const x = 2;",
      question: "输出什么？",
    });
    const question = await contentHash({
      language: "javascript",
      code: "const x = 1;",
      question: "会报错吗？",
    });
    expect(new Set([base, language, code, question]).size).toBe(4);
  });

  it("hashes a fixed source shape", () => {
    expect(
      hashSource({
        language: "python",
        code: "print(1)\nprint(2)",
        question: "输出什么？",
      }),
    ).toBe("python\nprint(1)\nprint(2)\n输出什么？");
  });
});
