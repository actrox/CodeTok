import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BackupError,
  exportBackup,
  importBackup,
} from "@/lib/data/backup";
import { contentHash } from "@/lib/hash";
import type { CodeTokDB } from "@/lib/db";
import type { CodeCard } from "@/lib/schema";
import {
  createTestDb,
  destroyTestDb,
  makeAttempt,
  makeCard,
  makeGeneration,
} from "@/tests/helpers";

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

let source: CodeTokDB;
let target: CodeTokDB;

beforeEach(() => {
  source = createTestDb();
  target = createTestDb();
});

afterEach(async () => {
  await destroyTestDb(source);
  await destroyTestDb(target);
});

describe("exportBackup", () => {
  it("exports cards, attempts and generations without unknown/secret fields", async () => {
    const card = makeCard({ id: "card-1", starred: true, flagged: true });
    const withExtra = { ...card, apiKey: "sk-should-not-export" } as unknown as CodeCard;
    await source.cards.add(withExtra);
    await source.attempts.add(makeAttempt({ id: "attempt-1", cardId: "card-1" }));
    await source.generations.add(
      makeGeneration({ id: "generation-1", cardIds: ["card-1"] }),
    );

    const backup = await exportBackup(source, NOW);
    expect(backup.app).toBe("CodeTok");
    expect(backup.schemaVersion).toBe(1);
    expect(backup.exportedAt).toBe(new Date(NOW).toISOString());
    expect(backup.cards).toHaveLength(1);
    expect(backup.attempts).toHaveLength(1);
    expect(backup.generations).toHaveLength(1);
    expect(backup.cards[0].starred).toBe(true);
    expect(backup.cards[0].flagged).toBe(true);
    const text = JSON.stringify(backup);
    expect(text).not.toContain("sk-should-not-export");
    expect(text).not.toContain("apiKey");
  });
});

describe("importBackup", () => {
  it("merges a backup into an empty database", async () => {
    const card = makeCard({ id: "card-1" });
    await source.cards.add(card);
    await source.attempts.add(makeAttempt({ id: "attempt-1", cardId: "card-1" }));
    await source.generations.add(
      makeGeneration({ id: "generation-1", cardIds: ["card-1"] }),
    );
    const backup = await exportBackup(source, NOW);

    const result = await importBackup(backup, target);
    expect(result).toMatchObject({
      cardsAdded: 1,
      cardsSkipped: 0,
      invalidCards: 0,
      attemptsAdded: 1,
      attemptsSkipped: 0,
      invalidAttempts: 0,
      generationsAdded: 1,
      generationsSkipped: 0,
      invalidGenerations: 0,
    });
    expect(await target.cards.count()).toBe(1);
    expect(await target.attempts.count()).toBe(1);
    expect(await target.generations.count()).toBe(1);
  });

  it("is idempotent and skips corrupt entries per item", async () => {
    const card = makeCard({ id: "card-1" });
    await source.cards.add(card);
    await source.attempts.add(makeAttempt({ id: "attempt-1", cardId: "card-1" }));
    const backup = await exportBackup(source, NOW);
    const corrupted = {
      ...backup,
      cards: [...backup.cards, { id: "not-a-card" }],
      attempts: [...backup.attempts, { id: "not-an-attempt" }],
      generations: [{ id: "not-a-generation" }],
    };

    const first = await importBackup(JSON.stringify(corrupted), target);
    expect(first.cardsAdded).toBe(1);
    expect(first.invalidCards).toBe(1);
    expect(first.attemptsAdded).toBe(1);
    expect(first.invalidAttempts).toBe(1);
    expect(first.generationsAdded).toBe(0);
    expect(first.invalidGenerations).toBe(1);

    const second = await importBackup(corrupted, target);
    expect(second.cardsAdded).toBe(0);
    expect(second.cardsSkipped).toBe(1);
    expect(second.attemptsSkipped).toBe(1);
    expect(second.generationsSkipped).toBe(0);
    expect(await target.cards.count()).toBe(1);
    expect(await target.attempts.count()).toBe(1);
  });

  it("remaps attempts when a card is merged by contentHash or id collision", async () => {
    const card = makeCard({
      id: "source-card",
      code: "const merged = true;",
      question: "合并后的代码会怎样？",
      options: ["true", "false", "错误", "未知"],
      explanation: "这段代码声明了 merged 变量，因此会输出 true。",
    });
    const hash = await contentHash(card);
    await source.cards.add(card);
    await source.attempts.add(
      makeAttempt({ id: "source-attempt", cardId: "source-card" }),
    );
    const backup = await exportBackup(source, NOW);

    await target.cards.add(
      makeCard({
        id: "existing-card",
        code: card.code,
        question: card.question,
        options: card.options,
        explanation: card.explanation,
        contentHash: hash,
      }),
    );

    const result = await importBackup(backup, target);
    expect(result.cardsAdded).toBe(0);
    expect(result.cardsSkipped).toBe(1);
    expect(result.attemptsAdded).toBe(1);
    const attempts = await target.attempts.toArray();
    expect(attempts[0].cardId).toBe("existing-card");
    expect(await target.cards.count()).toBe(1);
  });

  it("keeps the existing card when ids collide but content differs", async () => {
    const sourceCard = makeCard({
      id: "same-id",
      code: "const newCard = 1;",
      question: "这段新代码会输出什么？",
      explanation: "变量 newCard 的值为 1，所以控制台输出 1。",
    });
    await source.cards.add(sourceCard);
    const backup = await exportBackup(source, NOW);
    await target.cards.add(
      makeCard({
        id: "same-id",
        code: "const oldCard = 2;",
        question: "这段旧代码会输出什么？",
        explanation: "变量 oldCard 的值为 2，所以控制台输出 2。",
      }),
    );

    const result = await importBackup(backup, target);
    expect(result.cardsAdded).toBe(1);
    expect(await target.cards.count()).toBe(2);
    const ids = (await target.cards.toArray()).map((card) => card.id);
    expect(ids).toContain("same-id");
    expect(ids.filter((id) => id === "same-id")).toHaveLength(1);
  });

  it("rejects wrong app, wrong version, malformed JSON and non-array sections", async () => {
    const backup = await exportBackup(source, NOW);
    await expect(
      importBackup({ ...backup, app: "GitTok" }, target),
    ).rejects.toBeInstanceOf(BackupError);
    await expect(
      importBackup({ ...backup, schemaVersion: 2 }, target),
    ).rejects.toThrow("不受支持");
    await expect(importBackup("{bad json", target)).rejects.toThrow("合法");
    await expect(
      importBackup({ ...backup, cards: "nope" }, target),
    ).rejects.toThrow("应为数组");
    await expect(importBackup([], target)).rejects.toBeInstanceOf(BackupError);
  });
});
