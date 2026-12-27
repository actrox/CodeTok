import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, type ChatRequest, type ChatResult } from "@/lib/ai/client";
import { generateCards, type GenerateRequest } from "@/lib/ai/generate";
import { contentHash } from "@/lib/hash";
import { createTestDb, destroyTestDb, makeCard } from "@/tests/helpers";
import type { CodeTokDB } from "@/lib/db";

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const API_KEY = "sk-super-secret";

const RAW_CARD = {
  language: "javascript",
  kind: "predict_output",
  code: "const x = 1;\nconsole.log(x);",
  question: "这段代码会输出什么？",
  options: ["1", "2", "3", "4"],
  answerIndex: 0,
  explanation: "变量 x 的值为 1，所以控制台会输出 1。这里考察基础赋值。",
  expectedOutput: "1",
  tags: ["变量"],
};

const RAW_CARD_2 = {
  ...RAW_CARD,
  code: "let y = 2;\nconsole.log(y);",
  question: "这段关于 let 的代码会输出什么？",
  options: ["2", "1", "3", "4"],
  answerIndex: 0,
  expectedOutput: "2",
};

const RAW_SAME_QUESTION = {
  ...RAW_CARD,
  code: "console.log(1);",
  options: ["1", "2", "3", "4"],
};

function chatResult(cards: unknown[]): ChatResult {
  return {
    content: JSON.stringify({ cards }),
    usage: { input: 100, output: 50 },
    jsonModeUsed: true,
  };
}

function makeRequest(
  database: CodeTokDB,
  chat: (request: ChatRequest) => Promise<ChatResult>,
  overrides: Partial<GenerateRequest> = {},
): GenerateRequest {
  return {
    language: "javascript",
    topic: "闭包",
    difficulty: 2,
    count: 2,
    kind: "mixed",
    recentQuestions: ["之前出过的题目"],
    settings: {
      provider: "Mock",
      baseUrl: "https://mock.test/v1",
      apiKey: API_KEY,
      model: "mock-model",
      jsonMode: true,
    },
    database,
    now: NOW,
    requestChat: chat,
    ...overrides,
  };
}

let database: CodeTokDB;

beforeEach(() => {
  database = createTestDb();
});

afterEach(async () => {
  await destroyTestDb(database);
});

describe("generateCards", () => {
  it("validates, saves and records a successful generation", async () => {
    const chat = vi.fn(async () => chatResult([RAW_CARD, RAW_CARD_2]));
    const outcome = await generateCards(
      makeRequest(database, chat, { topic: "闭包" }),
    );

    expect(outcome.record.status).toBe("ok");
    expect(outcome.added).toBe(2);
    expect(outcome.skippedDuplicates).toBe(0);
    expect(outcome.rejected).toBe(0);
    expect(outcome.totalReturned).toBe(2);
    expect(outcome.retriedParse).toBe(false);
    expect(outcome.record.cardIds).toHaveLength(2);
    expect(outcome.record.promptVersion).toBe("codetok.gen.v2");
    expect(outcome.record.provider).toBe("Mock");
    expect(outcome.record.model).toBe("mock-model");
    expect(outcome.record.baseUrlHost).toBe("mock.test");
    expect(outcome.record.tokens).toEqual({ input: 100, output: 50 });
    expect(outcome.cardIds).toHaveLength(2);
    expect(outcome.rounds).toBe(1);
    expect(outcome.targetCount).toBe(2);

    const cards = await database.cards.toArray();
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.source).toBe("ai");
      expect(card.model).toBe("mock-model");
      expect(card.generationId).toBe(outcome.record.id);
      expect(card.topic).toBe("闭包");
      expect(card.language).toBe("javascript");
      expect(card.difficulty).toBe(2);
      expect(card.srs.state).toBe(0);
      expect(card.due).toBe(NOW);
      expect(card.contentHash).toMatch(/^[0-9a-f]{64}$/);
    }
    const generations = await database.generations.toArray();
    expect(generations).toHaveLength(1);
    expect(generations[0]).toEqual(outcome.record);

    // The API key is used for the request but never persisted or echoed.
    expect(JSON.stringify(outcome.record)).not.toContain(API_KEY);
    expect(JSON.stringify(cards)).not.toContain(API_KEY);
    expect(chat).toHaveBeenCalledTimes(1);
    const [request] = chat.mock.calls[0] as unknown as [ChatRequest];
    expect(request.apiKey).toBe(API_KEY);
    expect(request.messages[0].role).toBe("system");
    expect(request.messages[1].content).toContain("最近出过的题目");
    expect(request.messages[1].content).toContain("之前出过的题目");
    expect(request.messages[1].content).toContain("闭包");
  });

  it("overrides language/topic from the model response", async () => {
    const chat = vi.fn(async () =>
      chatResult([
        {
          ...RAW_CARD,
          language: "python",
          topic: "模型自选",
          difficulty: 9,
        },
      ]),
    );
    const outcome = await generateCards(
      makeRequest(database, chat, {
        language: "javascript",
        topic: "闭包",
        count: 1,
      }),
    );
    expect(outcome.added).toBe(1);
    const [card] = await database.cards.toArray();
    expect(card.language).toBe("javascript");
    expect(card.topic).toBe("闭包");
    expect(card.difficulty).toBe(2);
  });

  it("rejects invalid cards and records a partial result", async () => {
    const invalid = { ...RAW_CARD, options: ["1", "1", "3", "4"] };
    const chat = vi.fn(async () => chatResult([RAW_CARD, invalid]));
    const outcome = await generateCards(makeRequest(database, chat));
    expect(outcome.record.status).toBe("partial");
    expect(outcome.added).toBe(1);
    expect(outcome.rejected).toBe(3);
    expect(outcome.totalReturned).toBe(6);
    expect(outcome.rounds).toBe(3);
    expect(outcome.rejectionReasons).toEqual({ options_duplicate: 3 });
    expect(outcome.record.error).toContain("未通过校验 3 张");
    expect(outcome.record.error).toContain("只凑齐 1/2 张");
    expect(await database.cards.count()).toBe(1);
  });

  it("marks a generation failed when every returned card is invalid", async () => {
    const invalid = { ...RAW_CARD, answerIndex: 9 };
    const chat = vi.fn(async () => chatResult([invalid]));
    const outcome = await generateCards(makeRequest(database, chat));
    expect(outcome.record.status).toBe("failed");
    expect(outcome.added).toBe(0);
    expect(outcome.rejected).toBe(3);
    expect(outcome.totalReturned).toBe(3);
    expect(outcome.rounds).toBe(3);
    expect(outcome.record.cardIds).toEqual([]);
    expect(await database.cards.count()).toBe(0);
    expect(await database.generations.count()).toBe(1);
  });

  it("deduplicates within a batch by contentHash", async () => {
    const chat = vi.fn(async () =>
      chatResult([RAW_CARD, RAW_CARD, RAW_CARD_2]),
    );
    const outcome = await generateCards(makeRequest(database, chat, { count: 2 }));
    expect(outcome.added).toBe(2);
    expect(outcome.skippedDuplicates).toBe(1);
    expect(outcome.record.status).toBe("ok");
    expect(outcome.rounds).toBe(1);
    expect(await database.cards.count()).toBe(2);
  });

  it("deduplicates within a batch by same-language question and tops up", async () => {
    const chat = vi.fn(async () =>
      chatResult([RAW_CARD, RAW_SAME_QUESTION]),
    );
    const outcome = await generateCards(makeRequest(database, chat, { count: 2 }));
    expect(outcome.added).toBe(1);
    expect(outcome.skippedDuplicates).toBe(5);
    expect(outcome.rounds).toBe(3);
    expect(outcome.record.status).toBe("partial");
    expect(outcome.record.error).toContain("只凑齐 1/2 张");
    expect(await database.cards.count()).toBe(1);
  });

  it("tops up until the requested unique count is reached", async () => {
    const chat = vi.fn(
      async (_request: ChatRequest): Promise<ChatResult> =>
        chatResult([RAW_CARD_2]),
    );
    chat.mockResolvedValueOnce(chatResult([RAW_CARD, RAW_CARD]));
    const outcome = await generateCards(
      makeRequest(database, chat, { count: 2 }),
    );
    expect(outcome.added).toBe(2);
    expect(outcome.skippedDuplicates).toBe(1);
    expect(outcome.rounds).toBe(2);
    expect(outcome.record.status).toBe("ok");
    expect(chat).toHaveBeenCalledTimes(2);
    const secondRequest = chat.mock.calls[1]![0];
    expect(secondRequest.messages[1].content).toContain("补足请求");
    expect(secondRequest.messages[1].content).toContain("已生成 / 已入库");
    expect(await database.cards.count()).toBe(2);
  });

  it("skips the same code with a different question and tops up", async () => {
    const sameCodeNewQuestion = {
      ...RAW_CARD,
      question: "这段代码在控制台会打印什么？",
    };
    const chat = vi.fn(
      async (_request: ChatRequest): Promise<ChatResult> =>
        chatResult([RAW_CARD_2]),
    );
    chat.mockResolvedValueOnce(
      chatResult([RAW_CARD, sameCodeNewQuestion]),
    );
    const outcome = await generateCards(
      makeRequest(database, chat, { count: 2 }),
    );
    expect(outcome.added).toBe(2);
    expect(outcome.skippedDuplicates).toBe(1);
    expect(outcome.rounds).toBe(2);
    expect(outcome.record.status).toBe("ok");
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it("deduplicates against the whole existing library", async () => {
    const hash = await contentHash(RAW_CARD);
    await database.cards.add(
      makeCard({
        id: "existing",
        language: "javascript",
        code: RAW_CARD.code,
        question: RAW_CARD.question,
        options: RAW_CARD.options as [string, string, string, string],
        answerIndex: 0,
        explanation: RAW_CARD.explanation,
        expectedOutput: "1",
        contentHash: hash,
      }),
    );
    const chat = vi.fn(async () => chatResult([RAW_CARD]));
    const outcome = await generateCards(makeRequest(database, chat, { count: 1 }));
    expect(outcome.added).toBe(0);
    expect(outcome.skippedDuplicates).toBe(3);
    expect(outcome.rounds).toBe(3);
    expect(outcome.record.status).toBe("failed");
    expect(outcome.record.error).toContain("重复跳过 3 张");
  });

  it("retries a JSON parse failure exactly once with a correction message", async () => {
    const chat = vi.fn(
      async (_request: ChatRequest): Promise<ChatResult> => ({
        content: JSON.stringify({ cards: [RAW_CARD] }),
        usage: { input: 12, output: 20 },
        jsonModeUsed: true,
      }),
    );
    chat.mockResolvedValueOnce({
      content: "not json",
      usage: { input: 10, output: 2 },
      jsonModeUsed: true,
    });
    const outcome = await generateCards(
      makeRequest(database, chat, { count: 1 }),
    );
    expect(outcome.retriedParse).toBe(true);
    expect(outcome.added).toBe(1);
    expect(outcome.record.status).toBe("ok");
    expect(outcome.record.tokens).toEqual({ input: 22, output: 22 });
    expect(chat).toHaveBeenCalledTimes(2);
    const second = chat.mock.calls[1]![0];
    expect(second.messages.at(-1)?.content).toContain("只输出一个 JSON 对象");
    expect(second.messages.some((message) => message.role === "assistant")).toBe(true);
  });

  it("does not retry a parse failure more than once", async () => {
    const chat = vi.fn(
      async (_request: ChatRequest): Promise<ChatResult> => ({
        content: "still not json",
        usage: { input: 5, output: 1 },
        jsonModeUsed: true,
      }),
    );
    const outcome = await generateCards(
      makeRequest(database, chat, { count: 1 }),
    );
    expect(outcome.retriedParse).toBe(true);
    expect(outcome.record.status).toBe("failed");
    expect(outcome.added).toBe(0);
    expect(chat).toHaveBeenCalledTimes(2);
    expect(await database.cards.count()).toBe(0);
  });

  it("records provider failures with sanitised errors and no retry", async () => {
    const chat = vi.fn(async () => {
      throw new AiError("auth", `invalid key ${API_KEY}`, { status: 401 });
    });
    const outcome = await generateCards(makeRequest(database, chat));
    expect(outcome.record.status).toBe("failed");
    expect(outcome.record.error).not.toContain(API_KEY);
    expect(outcome.error).not.toContain(API_KEY);
    expect(chat).toHaveBeenCalledTimes(1);
    expect(await database.generations.count()).toBe(1);
  });

  it("records cancellation and keeps the error readable", async () => {
    const chat = vi.fn(async () => {
      throw new AiError("cancelled", "已取消生成。");
    });
    const outcome = await generateCards(makeRequest(database, chat));
    expect(outcome.cancelled).toBe(true);
    expect(outcome.record.status).toBe("failed");
    expect(outcome.record.error).toContain("取消");
    expect(outcome.added).toBe(0);
  });

  it("handles a provider returning a zero-card array", async () => {
    const chat = vi.fn(async () => chatResult([]));
    const outcome = await generateCards(makeRequest(database, chat));
    expect(outcome.totalReturned).toBe(0);
    expect(outcome.record.status).toBe("failed");
    expect(outcome.record.error).toContain("没有返回任何卡片");
  });
});
