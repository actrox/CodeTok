import { describe, expect, it } from "vitest";
import { validateGeneratedCard } from "@/lib/ai/validate";

const BASE = {
  kind: "predict_output",
  code: "const x = 1;\nconsole.log(x);",
  question: "这段代码会输出什么？",
  options: ["1", "2", "3", "4"],
  answerIndex: 0,
  explanation: "变量 x 的值为 1，所以控制台会输出 1。这里考察基础赋值。",
  expectedOutput: "1",
  tags: ["变量", " 变量 ", ""],
  topic: "基础",
  language: "python",
  difficulty: 3,
};

const JS_CONTEXT = {
  language: "javascript" as const,
  topic: "",
  difficulty: 2 as const,
};

function validate(overrides: Record<string, unknown> = {}) {
  return validateGeneratedCard({ ...BASE, ...overrides }, JS_CONTEXT);
}

describe("validateGeneratedCard", () => {
  it("accepts a valid card and overrides language/topic/difficulty", () => {
    const result = validate();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.card.language).toBe("javascript");
    expect(result.card.difficulty).toBe(2);
    expect(result.card.topic).toBe("基础");
    expect(result.card.options).toEqual(["1", "2", "3", "4"]);
    expect(result.card.tags).toEqual(["变量"]);
    expect(result.card.expectedOutput).toBe("1");
  });

  it("uses the caller topic when one was requested", () => {
    const result = validateGeneratedCard(
      { ...BASE, topic: "模型自选" },
      { language: "javascript", topic: "闭包", difficulty: 2 },
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.card.topic).toBe("闭包");
  });

  it("rejects duplicate options", () => {
    const result = validate({ options: ["1", "1", "3", "4"] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons).toContain("options_duplicate");
  });

  it("rejects empty options", () => {
    const result = validate({ options: ["1", " ", "3", "4"] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons).toContain("options_empty");
  });

  it("rejects out-of-range answerIndex", () => {
    const result = validate({ answerIndex: 4 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons).toContain("answer_index");
  });

  it("rejects code over 25 lines or 4000 chars", () => {
    const lines = Array.from({ length: 26 }, () => "x + 1;").join("\n");
    const tooLong = validate({ code: lines });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.reasons).toContain("code_too_many_lines");

    const huge = validate({ code: `const x = "${"a".repeat(4001)}";` });
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.reasons).toContain("code_too_long");
  });

  it("rejects context-dependent questions", () => {
    for (const question of [
      "上述代码会输出什么？",
      "这段代码与上文相比输出什么？",
      "文中代码的输出是什么？",
      "该段代码会输出什么？",
      "本段代码输出什么？",
    ]) {
      const result = validate({ question });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reasons).toContain("context_reference");
    }
  });

  it("requires expectedOutput for predict_output only", () => {
    const missing = validate({ expectedOutput: undefined });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reasons).toContain("expected_output");

    const behavior = validate({ kind: "behavior", expectedOutput: undefined });
    expect(behavior.ok).toBe(true);
    if (behavior.ok) expect(behavior.card.expectedOutput).toBeUndefined();
  });

  it("rejects short or huge questions and explanations", () => {
    const shortQuestion = validate({ question: "输出？" });
    expect(shortQuestion.ok).toBe(false);
    if (!shortQuestion.ok) expect(shortQuestion.reasons).toContain("question_length");

    const shortExplanation = validate({ explanation: "太短。" });
    expect(shortExplanation.ok).toBe(false);
    if (!shortExplanation.ok)
      expect(shortExplanation.reasons).toContain("explanation_length");
  });

  it("applies the per-language code blacklist", () => {
    const js = validate({ code: 'eval("1 + 1");' });
    expect(js.ok).toBe(false);
    if (!js.ok) expect(js.reasons).toContain("unsafe_code");

    const python = validateGeneratedCard(
      { ...BASE, language: "python", code: 'open("secret.txt")\nprint("1")' },
      { language: "python", topic: "", difficulty: 1 },
    );
    expect(python.ok).toBe(false);
    if (!python.ok) expect(python.reasons).toContain("unsafe_code");
  });

  it("returns shape errors for structurally invalid cards", () => {
    const result = validate({ options: ["1", "2", "3"] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons).toEqual(["shape"]);
  });

  it("normalises code and option whitespace", () => {
    const result = validate({ code: "  const x = 1;  \n\nconsole.log(x);  " });
    expect(result.ok).toBe(true);
    if (result.ok)
      expect(result.card.code).toBe("const x = 1;  \n\nconsole.log(x);");
  });
});
