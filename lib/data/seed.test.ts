import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contentHash } from "@/lib/hash";
import type { CodeTokDB } from "@/lib/db";
import {
  AUTO_SEED_KV_KEY,
  ensureSeedImported,
  importSeedData,
  markSeedImported,
} from "@/lib/data/seed";
import { createTestDb, destroyTestDb, makeCard } from "@/tests/helpers";

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

const SEED_CARD = {
  id: "seed-1",
  language: "javascript",
  topic: "闭包",
  kind: "predict_output",
  difficulty: 1,
  code: "console.log(1);",
  question: "这段代码会输出什么？",
  options: ["1", "2", "3", "4"],
  answerIndex: 0,
  explanation: "代码会调用 console.log 输出数字 1，考察基础执行顺序。",
  expectedOutput: "1",
  tags: ["基础"],
  contentHash: "bogus-old-hash",
  createdAt: 123,
};

const INVALID_CARD = { ...SEED_CARD, id: "seed-bad", options: ["1", "2"] };

function envelope(cards: unknown[]) {
  return {
    version: 1,
    generatedAt: new Date(NOW).toISOString(),
    promptVersion: "codetok.seed.v1",
    model: "seed-v1",
    cards,
  };
}

let database: CodeTokDB;

beforeEach(() => {
  database = createTestDb();
});

afterEach(async () => {
  await destroyTestDb(database);
});

describe("importSeedData", () => {
  it("adds seed cards with fresh FSRS state and recomputed hash", async () => {
    const result = await importSeedData(
      envelope([SEED_CARD, { ...SEED_CARD }, INVALID_CARD]),
      { database, now: NOW },
    );
    expect(result.total).toBe(2);
    expect(result.added).toBe(1);
    expect(result.skippedDuplicates).toBe(1);
    expect(result.invalid).toBe(1);
    expect(result.invalidIds).toEqual(["seed-bad"]);

    const cards = await database.cards.toArray();
    expect(cards).toHaveLength(1);
    const [card] = cards;
    expect(card.source).toBe("seed");
    expect(card.model).toBe("seed-v1");
    expect(card.createdAt).toBe(123);
    expect(card.due).toBe(NOW);
    expect(card.srs.state).toBe(0);
    expect(card.srs.reps).toBe(0);
    expect(card.contentHash).toBe(await contentHash(SEED_CARD));
    expect(card.contentHash).not.toBe("bogus-old-hash");
  });

  it("is idempotent by contentHash", async () => {
    const first = await importSeedData(envelope([SEED_CARD]), {
      database,
      now: NOW,
    });
    expect(first.added).toBe(1);
    const second = await importSeedData(envelope([SEED_CARD]), {
      database,
      now: NOW,
    });
    expect(second.added).toBe(0);
    expect(second.skippedDuplicates).toBe(1);
    expect(await database.cards.count()).toBe(1);
  });

  it("also deduplicates against AI / manual cards", async () => {
    const hash = await contentHash(SEED_CARD);
    await database.cards.add(
      makeCard({
        id: "existing-ai",
        source: "ai",
        code: SEED_CARD.code,
        question: SEED_CARD.question,
        options: SEED_CARD.options as [string, string, string, string],
        answerIndex: 0,
        explanation: SEED_CARD.explanation,
        expectedOutput: "1",
        contentHash: hash,
      }),
    );
    const result = await importSeedData(envelope([SEED_CARD]), {
      database,
      now: NOW,
    });
    expect(result.added).toBe(0);
    expect(result.skippedDuplicates).toBe(1);
  });

  it("throws for unsupported seed versions and malformed envelopes", async () => {
    await expect(
      importSeedData({ version: 2, cards: [] }, { database, now: NOW }),
    ).rejects.toThrow("版本不受支持");
    await expect(
      importSeedData({ cards: [] }, { database, now: NOW }),
    ).rejects.toThrow("格式不正确");
  });
});

describe("ensureSeedImported", () => {
  it("imports once on an empty database, then never fetches again", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify(envelope([SEED_CARD])), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const first = await ensureSeedImported(database, {
      fetchImpl,
      now: NOW,
    });
    expect(first?.added).toBe(1);
    expect(await database.cards.count()).toBe(1);
    expect(await database.kv.get(AUTO_SEED_KV_KEY)).toBeDefined();

    const second = await ensureSeedImported(database, {
      fetchImpl,
      now: NOW,
    });
    expect(second).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not overwrite an existing library and marks the seed as done", async () => {
    await database.cards.add(makeCard({ id: "user-card" }));
    const fetchImpl = vi.fn(async () => {
      throw new Error("should not fetch");
    }) as unknown as typeof fetch;
    const result = await ensureSeedImported(database, { fetchImpl });
    expect(result).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await database.kv.get(AUTO_SEED_KV_KEY)).toBeDefined();
    expect(await database.cards.count()).toBe(1);
  });

  it("does not set the marker when the fetch fails, so a retry is possible", async () => {
    const failingFetch = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await expect(
      ensureSeedImported(database, { fetchImpl: failingFetch }),
    ).rejects.toThrow("offline");
    expect(await database.kv.get(AUTO_SEED_KV_KEY)).toBeUndefined();
    expect(await database.cards.count()).toBe(0);

    const goodFetch = vi.fn(async () =>
      new Response(JSON.stringify(envelope([SEED_CARD])), { status: 200 }),
    ) as unknown as typeof fetch;
    const retry = await ensureSeedImported(database, {
      fetchImpl: goodFetch,
      now: NOW,
    });
    expect(retry?.added).toBe(1);
    expect(await database.kv.get(AUTO_SEED_KV_KEY)).toBeDefined();
  });

  it("can be marked done manually", async () => {
    await markSeedImported(database, 999);
    expect((await database.kv.get(AUTO_SEED_KV_KEY))?.value).toBe(999);
  });
});
