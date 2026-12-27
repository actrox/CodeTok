import { expect, type Page } from "@playwright/test";
import type { Attempt, CodeCard, GenerationRecord } from "../../lib/schema";

export async function waitForFeed(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("boot-loading")).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(page.getByTestId("feed-card")).toBeVisible({ timeout: 30_000 });
  await dismissToast(page);
}

export async function dismissToast(page: Page): Promise<void> {
  const close = page.getByTestId("toast").getByRole("button", { name: "关闭提示" });
  if (await close.isVisible().catch(() => false)) {
    await close.click().catch(() => undefined);
  }
}

export async function openStore<T>(
  page: Page,
  store: "cards" | "attempts" | "generations",
): Promise<T[]> {
  return page.evaluate(async (storeName) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("codetok");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<unknown[]>((resolve, reject) => {
        const transaction = database.transaction(storeName, "readonly");
        const request = transaction.objectStore(storeName).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      database.close();
    }
  }, store) as Promise<T[]>;
}

export async function readCards(page: Page): Promise<CodeCard[]> {
  return openStore<CodeCard>(page, "cards");
}

export async function readAttempts(page: Page): Promise<Attempt[]> {
  return openStore<Attempt>(page, "attempts");
}

export async function readGenerations(page: Page): Promise<GenerationRecord[]> {
  return openStore<GenerationRecord>(page, "generations");
}

export async function readActiveCard(page: Page): Promise<CodeCard> {
  const card = page.getByTestId("feed-card");
  await expect(card).toBeVisible();
  const id = await card.getAttribute("data-card-id");
  expect(id).toBeTruthy();
  const cards = await readCards(page);
  const found = cards.find((item) => item.id === id);
  if (!found) throw new Error(`active card ${id} not found in IndexedDB`);
  return found;
}

export async function answerActive(
  page: Page,
  correct = true,
): Promise<CodeCard> {
  const card = await readActiveCard(page);
  const index = correct
    ? card.answerIndex
    : ((card.answerIndex + 1) % 4);
  await page.getByTestId(`answer-option-${index}`).click();
  return card;
}

export async function waitForDifferentQuestion(
  page: Page,
  previous: string,
): Promise<void> {
  await expect(
    page.getByTestId("feed-card").getByTestId("question"),
  ).not.toHaveText(previous, { timeout: 15_000 });
}

export async function configureAi(
  page: Page,
  baseURL: string,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  const settings = {
    provider: "Mock",
    baseUrl: `${baseURL}/mock-ai/v1`,
    model: "mock-model",
    jsonMode: true,
    rememberKey: true,
    dailyNewLimit: 20,
    defaultKind: "mixed",
    skipCooldownMin: 30,
    ...overrides,
  };
  await page.addInitScript(
    ({ settings: storedSettings, key }) => {
      window.localStorage.setItem(
        "codetok.settings.v1",
        JSON.stringify(storedSettings),
      );
      window.localStorage.setItem("codetok.apiKey.local", key);
    },
    { settings, key: "sk-e2e-secret-key" },
  );
}

export interface MockChatCard {
  kind: "predict_output" | "behavior" | "bug" | "complexity";
  code: string;
  question: string;
  options: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
  expectedOutput?: string;
  tags?: string[];
}

export function mockCards(count: number, topic: string): MockChatCard[] {
  return Array.from({ length: count }, (_, i) => {
    const value = i + 1;
    return {
      kind: "predict_output" as const,
      code: `const e2eValue = ${value};\nconsole.log(e2eValue);`,
      question: `E2E 第 ${value} 题关于 ${topic} 会输出什么？`,
      options: [String(value), String(value + 1), "undefined", "抛出错误"],
      answerIndex: 0,
      explanation: `变量 e2eValue 的值为 ${value}，console.log 会输出 ${value}。这里考察变量赋值与输出顺序。`,
      expectedOutput: String(value),
      tags: ["E2E", topic],
    };
  });
}

export function chatCompletionResponse(content: string, usage = { prompt_tokens: 100, completion_tokens: 50 }) {
  return {
    choices: [{ message: { content } }],
    usage,
  };
}
