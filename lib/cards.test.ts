import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { updateCardContent, type CardEditInput } from "@/lib/cards";
import { contentHash } from "@/lib/hash";
import type { CodeTokDB } from "@/lib/db";
import { createTestDb, destroyTestDb, makeCard } from "@/tests/helpers";

let database: CodeTokDB;

const EDIT: CardEditInput = {
  language: "javascript",
  topic: "变量",
  kind: "predict_output",
  difficulty: 2,
  code: "const answer = 42;\nconsole.log(answer);",
  question: "这段代码会输出什么？",
  options: ["42", "0", "undefined", "报错"],
  answerIndex: 0,
  explanation: "answer 的值为 42，console.log 会输出 42。",
  expectedOutput: "42",
  tags: ["变量", "输出"],
};

beforeEach(() => {
  database = createTestDb();
});

afterEach(async () => {
  await destroyTestDb(database);
});

describe("updateCardContent", () => {
  it("validates, recomputes contentHash and preserves scheduling/source", async () => {
    const original = makeCard({
      id: "editable",
      source: "ai",
      model: "mock-model",
      starred: true,
      srs: {
        stability: 3,
        difficulty: 5,
        elapsedDays: 2,
        scheduledDays: 4,
        reps: 3,
        lapses: 1,
        state: 2,
        lastReview: 1_699_000_000_000,
        learningSteps: 0,
      },
      due: 1_800_000_000_000,
    });
    await database.cards.add(original);

    const result = await updateCardContent(database, "editable", EDIT, 1_777_000_000_000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.card.code).toBe(EDIT.code);
    expect(result.card.question).toBe(EDIT.question);
    expect(result.card.options).toEqual(EDIT.options);
    expect(result.card.contentHash).toBe(await contentHash(EDIT));
    expect(result.card.contentHash).not.toBe(original.contentHash);
    expect(result.card.source).toBe("ai");
    expect(result.card.model).toBe("mock-model");
    expect(result.card.starred).toBe(true);
    expect(result.card.srs).toEqual(original.srs);
    expect(result.card.due).toBe(original.due);
    expect(result.card.editedAt).toBe(1_777_000_000_000);

    const stored = await database.cards.get("editable");
    expect(stored).toEqual(result.card);
  });

  it("rejects invalid content and leaves the card untouched", async () => {
    const original = makeCard({ id: "editable" });
    await database.cards.add(original);
    const result = await updateCardContent(database, "editable", {
      ...EDIT,
      code: 'eval("1 + 1");',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("安全黑名单");
    expect(await database.cards.get("editable")).toEqual(original);
  });

  it("rejects a duplicate contentHash", async () => {
    const original = makeCard({ id: "editable" });
    await database.cards.add(original);
    await database.cards.add(
      makeCard({
        id: "other",
        code: EDIT.code,
        question: EDIT.question,
        options: EDIT.options,
        explanation: EDIT.explanation,
        contentHash: await contentHash(EDIT),
      }),
    );
    const result = await updateCardContent(database, "editable", EDIT);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("contentHash");
  });

  it("rejects the same language + question as another card", async () => {
    const original = makeCard({ id: "editable" });
    await database.cards.add(original);
    await database.cards.add(
      makeCard({
        id: "other",
        code: "let other = 1;",
        question: EDIT.question,
        explanation: EDIT.explanation,
        contentHash: await contentHash({
          language: "javascript",
          code: "let other = 1;",
          question: EDIT.question,
        }),
      }),
    );
    const result = await updateCardContent(database, "editable", EDIT);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("相同题干");
  });

  it("removes expectedOutput when the kind changes away from predict_output", async () => {
    const original = makeCard({ id: "editable", expectedOutput: "1" });
    await database.cards.add(original);
    const result = await updateCardContent(database, "editable", {
      ...EDIT,
      kind: "behavior",
      expectedOutput: undefined,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.card.kind).toBe("behavior");
    expect(result.card.expectedOutput).toBeUndefined();
  });

  it("returns a readable error when the card was deleted", async () => {
    const result = await updateCardContent(database, "missing", EDIT);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("不存在");
  });
});
