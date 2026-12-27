import { CodeTokDB } from "@/lib/db";
import type {
  Attempt,
  CodeCard,
  GenerationRecord,
  SrsState,
} from "@/lib/schema";

let sequence = 0;

export function createTestDb(): CodeTokDB {
  sequence += 1;
  return new CodeTokDB(
    `codetok-test-${process.pid}-${Date.now()}-${sequence}`,
  );
}

export async function destroyTestDb(database: CodeTokDB): Promise<void> {
  database.close();
  await database.delete();
}

export function makeSrs(overrides: Partial<SrsState> = {}): SrsState {
  return {
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    ...overrides,
  };
}

export function makeCard(overrides: Partial<CodeCard> = {}): CodeCard {
  const id = overrides.id ?? `card-${sequence++}`;
  const createdAt = overrides.createdAt ?? 1_700_000_000_000;
  return {
    id,
    language: "javascript",
    topic: "闭包",
    kind: "predict_output",
    difficulty: 2,
    code: "const x = 1;\nconsole.log(x);",
    question: "这段代码会输出什么？",
    options: ["1", "2", "3", "4"],
    answerIndex: 0,
    explanation: "变量 x 的值为 1，所以输出 1。",
    expectedOutput: "1",
    tags: ["测试"],
    source: "seed",
    contentHash: `hash-${id}`,
    createdAt,
    due: createdAt,
    srs: makeSrs(),
    ...overrides,
  };
}

export function makeAttempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: `attempt-${sequence++}`,
    cardId: "card-1",
    at: 1_700_000_000_000,
    selectedIndex: 0,
    correct: true,
    rating: 3,
    wasNew: true,
    elapsedMs: 1000,
    ...overrides,
  };
}

export function makeGeneration(
  overrides: Partial<GenerationRecord> = {},
): GenerationRecord {
  return {
    id: `generation-${sequence++}`,
    at: 1_700_000_000_000,
    provider: "Mock",
    baseUrlHost: "mock.test",
    model: "mock-model",
    params: {
      language: "javascript",
      topic: "闭包",
      difficulty: 2,
      count: 5,
      kind: "mixed",
    },
    status: "ok",
    cardIds: [],
    promptVersion: "codetok.gen.v2",
    ...overrides,
  };
}
