import { describe, expect, it } from "vitest";
import {
  CORRECTION_PROMPT,
  SYSTEM_PROMPT,
  buildUserPrompt,
} from "@/lib/ai/prompt";

describe("generation prompt", () => {
  it("demands distinct cards instead of accepting duplicates", () => {
    expect(SYSTEM_PROMPT).toContain("cards 数量必须达到用户要求的数量");
    expect(SYSTEM_PROMPT).toContain("必须互不相同");
    expect(SYSTEM_PROMPT).toContain("禁止用同一段代码换题干");
    expect(SYSTEM_PROMPT).toContain("必须自检重复项");
    expect(CORRECTION_PROMPT).toContain("不重复要求");
  });

  it("asks for extra candidates on the first round", () => {
    const prompt = buildUserPrompt({
      language: "javascript",
      topic: "闭包",
      difficulty: 2,
      count: 10,
      kind: "mixed",
      recentQuestions: ["之前出过的题"],
      candidateCount: 12,
      avoidCards: [{ question: "旧题", code: "console.log(1);" }],
    });
    expect(prompt).toContain("数量：10");
    expect(prompt).toContain("候选数量");
    expect(prompt).toContain("至少 12 张互不重复的候选");
    expect(prompt).toContain("之前出过的题");
    expect(prompt).toContain("已生成 / 已入库的题目与代码");
    expect(prompt).toContain("旧题");
    expect(prompt).toContain("console.log(1);");
  });

  it("describes a top-up round with the missing count", () => {
    const prompt = buildUserPrompt({
      language: "python",
      topic: "切片",
      difficulty: 1,
      count: 10,
      kind: "predict_output",
      recentQuestions: [],
      candidateCount: 8,
      missing: 5,
      round: 2,
      avoidCards: [{ question: "已生成的题", code: "print([1,2,3][::2])" }],
    });
    expect(prompt).toContain("数量：10");
    expect(prompt).toContain("补足请求（第 2 轮）：还差 5 张");
    expect(prompt).toContain("至少 8 张全新的、互不重复的候选");
    expect(prompt).toContain("已生成的题");
  });

  it("allows an empty topic to be chosen by the model", () => {
    const prompt = buildUserPrompt({
      language: "javascript",
      topic: "",
      difficulty: 3,
      count: 3,
      kind: "behavior",
      recentQuestions: [],
    });
    expect(prompt).toContain("主题：由你自选");
    expect(prompt).toContain("请在每张卡里补充简洁的 topic 字段");
    expect(prompt).not.toContain("候选数量");
  });
});
