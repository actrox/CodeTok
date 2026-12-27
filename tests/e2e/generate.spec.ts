import { expect, test, type Page } from "@playwright/test";
import {
  chatCompletionResponse,
  configureAi,
  mockCards,
  readActiveCard,
  readCards,
  readGenerations,
  waitForFeed,
} from "./helpers";

function parseBody(request: { postData: () => string | null }): Record<string, any> {
  try {
    return JSON.parse(request.postData() ?? "{}");
  } catch {
    return {};
  }
}

async function fillSettings(page: Page, baseURL: string): Promise<void> {
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-base-url").fill(`${baseURL}/mock-ai/v1`);
  await page.getByTestId("settings-model").fill("mock-model");
  await page.getByTestId("settings-api-key").fill("sk-e2e-secret-key");
}

test.describe("BYOK 生成", () => {
  test("测试连接，然后用 mock AI 生成 5 题入库并进入队列", async ({
    page,
    baseURL,
  }) => {
    const aiRequests: {
      body: Record<string, any>;
      authorization: string | undefined;
    }[] = [];
    const externalRequests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin !== new URL(baseURL!).origin) externalRequests.push(request.url());
    });

    await page.route("**/mock-ai/v1/chat/completions", async (route) => {
      const request = route.request();
      const body = parseBody(request);
      aiRequests.push({
        body,
        authorization: request.headers()["authorization"],
      });
      if (body.max_tokens === 16) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(chatCompletionResponse("OK")),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          chatCompletionResponse(
            JSON.stringify({ cards: mockCards(5, "E2E 主题") }),
          ),
        ),
      });
    });

    await waitForFeed(page);
    await fillSettings(page, baseURL!);

    // The API key is encrypted before it reaches sessionStorage; the legacy
    // plaintext key must not be written. "Remember me" is still unchecked.
    await expect
      .poll(async () =>
        page.evaluate(() =>
          window.sessionStorage.getItem("codetok.apiKey.session.v2"),
        ),
      )
      .toMatch(/^v1\./);
    const keyStorage = await page.evaluate(() => ({
      legacyLocal: window.localStorage.getItem("codetok.apiKey.local"),
      legacySession: window.sessionStorage.getItem("codetok.apiKey.session"),
      encryptedLocal: window.localStorage.getItem("codetok.apiKey.local.v2"),
      encryptedSession: window.sessionStorage.getItem("codetok.apiKey.session.v2"),
    }));
    expect(keyStorage.legacyLocal).toBeNull();
    expect(keyStorage.legacySession).toBeNull();
    expect(keyStorage.encryptedLocal).toBeNull();
    expect(keyStorage.encryptedSession).toMatch(/^v1\./);
    expect(keyStorage.encryptedSession).not.toContain("sk-e2e-secret-key");

    await page.getByTestId("settings-test").click();
    await expect(page.getByTestId("settings-test-result")).toContainText(
      "连接成功",
      { timeout: 20_000 },
    );

    await page.getByTestId("open-generate").click();
    await expect(page.getByTestId("generate-unconfigured")).toHaveCount(0);
    await expect(page.getByTestId("generate-topic")).toBeVisible();
    await page.getByTestId("generate-topic").fill("E2E 主题");
    await page.getByTestId("generate-submit").click();

    const success = page.getByTestId("generate-success");
    await expect(success).toBeVisible({ timeout: 30_000 });
    await expect(success).toContainText("入库 5 张");
    await expect(success).toContainText("总返回 5 张");

    // Test connection + exactly one generation request (no automatic retry).
    expect(aiRequests).toHaveLength(2);
    const generateRequest = aiRequests[1];
    expect(generateRequest.authorization).toBe("Bearer sk-e2e-secret-key");
    expect(generateRequest.body.model).toBe("mock-model");
    expect(generateRequest.body.response_format).toEqual({
      type: "json_object",
    });
    expect(generateRequest.body.messages[0].role).toBe("system");
    expect(generateRequest.body.messages[1].content).toContain("E2E 主题");
    expect(generateRequest.body.messages[1].content).toContain("数量：5");
    expect(generateRequest.body.max_tokens).toBeGreaterThan(1000);

    expect((await readCards(page)).length).toBe(99);
    const generations = await readGenerations(page);
    expect(generations).toHaveLength(1);
    expect(generations[0]).toMatchObject({
      provider: "OpenAI-compatible",
      model: "mock-model",
      status: "ok",
      promptVersion: "codetok.gen.v2",
      params: {
        language: "javascript",
        topic: "E2E 主题",
        count: 5,
      },
      tokens: { input: 100, output: 50 },
    });
    expect(generations[0].cardIds).toHaveLength(5);
    expect(JSON.stringify(generations[0])).not.toContain("sk-e2e-secret-key");

    await page.getByTestId("generate-go-study").click();
    await expect(page.getByTestId("feed-card")).toBeVisible();
    await expect(page.getByTestId("feed-card")).toContainText("E2E");
    const active = await readActiveCard(page);
    expect(active.source).toBe("ai");
    expect(active.model).toBe("mock-model");
    expect(active.topic).toBe("E2E 主题");

    await page.getByTestId("nav-library").click();
    await page.getByTestId("library-search").fill("E2E 第");
    await expect(page.getByTestId("library-card")).toHaveCount(5);

    expect(externalRequests).toEqual([]);
  });

  test("401 显示可读错误并允许手动重试，不自动重试", async ({
    page,
    baseURL,
  }) => {
    await configureAi(page, baseURL!);
    let calls = 0;
    let fail = true;
    await page.route("**/mock-ai/v1/chat/completions", async (route) => {
      calls += 1;
      if (fail) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            error: { message: "invalid api key sk-e2e-secret-key" },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          chatCompletionResponse(
            JSON.stringify({ cards: mockCards(5, "重试成功") }),
          ),
        ),
      });
    });

    await waitForFeed(page);
    await page.getByTestId("open-generate").click();
    await page.getByTestId("generate-topic").fill("重试成功");
    await page.getByTestId("generate-submit").click();

    const error = page.getByTestId("generate-error");
    await expect(error).toBeVisible({ timeout: 20_000 });
    await expect(error).toContainText("鉴权失败");
    await expect(error).toContainText("401");
    await expect(error).not.toContainText("sk-e2e-secret-key");
    expect(calls).toBe(1);
    expect(await readCards(page)).toHaveLength(94);
    expect((await readGenerations(page))[0].status).toBe("failed");

    // Manual retry: the same form submit is the explicit user action.
    fail = false;
    await page.getByTestId("generate-submit").click();
    await expect(page.getByTestId("generate-success")).toBeVisible({
      timeout: 30_000,
    });
    expect(calls).toBe(2);
    expect(await readCards(page)).toHaveLength(99);
  });

  test("非法 JSON 自动修正重试一次，再失败则展示错误且不崩溃", async ({
    page,
    baseURL,
  }) => {
    await configureAi(page, baseURL!);
    let calls = 0;
    await page.route("**/mock-ai/v1/chat/completions", async (route) => {
      calls += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(chatCompletionResponse("这不是 JSON")),
      });
    });

    await waitForFeed(page);
    await page.getByTestId("open-generate").click();
    await page.getByTestId("generate-submit").click();

    const error = page.getByTestId("generate-error");
    await expect(error).toBeVisible({ timeout: 20_000 });
    await expect(error).toContainText("不是合法 JSON");
    expect(calls).toBe(2);
    expect(await readCards(page)).toHaveLength(94);
    expect(await page.getByTestId("feed-card").count()).toBeLessThanOrEqual(1);
    expect((await readGenerations(page))[0].status).toBe("failed");

    // The sheet remains usable after the failure.
    await expect(page.getByTestId("generate-submit")).toBeEnabled();
  });

  test("重复候选会自动补足，请求 10 张必须得到 10 张不重复", async ({
    page,
    baseURL,
  }) => {
    await configureAi(page, baseURL!);
    const firstPool = mockCards(3, "重复测试");
    const first = [
      ...firstPool,
      ...firstPool,
      ...firstPool,
      firstPool[0],
    ]; // 10 张候选，但只有 3 张不重复
    const topUp = mockCards(10, "补足");
    let generationCalls = 0;
    const prompts: string[] = [];
    await page.route("**/mock-ai/v1/chat/completions", async (route) => {
      generationCalls += 1;
      const body = parseBody(route.request());
      prompts.push(body.messages?.[1]?.content ?? "");
      const cards = generationCalls === 1 ? first : topUp;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          chatCompletionResponse(JSON.stringify({ cards })),
        ),
      });
    });

    await waitForFeed(page);
    await page.getByTestId("open-generate").click();
    await page.getByTestId("generate-count").fill("10");
    await page.getByTestId("generate-submit").click();

    const success = page.getByTestId("generate-success");
    await expect(success).toBeVisible({ timeout: 30_000 });
    await expect(success).toContainText("入库 10 张");
    await expect(success).toContainText("共 2 轮");
    expect(generationCalls).toBe(2);
    expect(prompts[1]).toContain("补足请求");
    expect(prompts[1]).toContain("已生成 / 已入库");

    const generations = await readGenerations(page);
    expect(generations[0].status).toBe("ok");
    expect(generations[0].params.count).toBe(10);
    expect(generations[0].cardIds).toHaveLength(10);
    const aiCards = (await readCards(page)).filter(
      (card) => card.source === "ai",
    );
    expect(aiCards).toHaveLength(10);
    expect(new Set(aiCards.map((card) => card.question)).size).toBe(10);
    expect(new Set(aiCards.map((card) => card.code)).size).toBe(10);
  });

  test("重复太多时明确报告未凑齐，不把重复当成功", async ({
    page,
    baseURL,
  }) => {
    await configureAi(page, baseURL!);
    const pool = mockCards(3, "重复");
    const duplicated = [...pool, ...pool, pool[0]]; // 7 张候选，仅 3 张不重复
    let calls = 0;
    await page.route("**/mock-ai/v1/chat/completions", async (route) => {
      calls += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          chatCompletionResponse(JSON.stringify({ cards: duplicated })),
        ),
      });
    });

    await waitForFeed(page);
    await page.getByTestId("open-generate").click();
    await page.getByTestId("generate-submit").click();

    const shortfall = page.getByTestId("generate-shortfall");
    await expect(shortfall).toBeVisible({ timeout: 30_000 });
    await expect(shortfall).toContainText("只凑齐 3 / 5 张");
    await expect(shortfall).toContainText("共返回 21 张");
    await expect(page.getByTestId("generate-success")).toHaveCount(0);
    expect(calls).toBe(3);

    const generations = await readGenerations(page);
    expect(generations[0].status).toBe("partial");
    expect(generations[0].cardIds).toHaveLength(3);
    const aiCards = (await readCards(page)).filter(
      (card) => card.source === "ai",
    );
    expect(aiCards).toHaveLength(3);
    expect(new Set(aiCards.map((card) => card.question)).size).toBe(3);
  });

  test("未配置 AI 时生成面板显示引导并禁用提交", async ({ page }) => {
    await waitForFeed(page);
    await page.getByTestId("open-generate").click();
    await expect(page.getByTestId("generate-unconfigured")).toBeVisible();
    await expect(page.getByTestId("generate-submit")).toBeDisabled();
    await page.getByTestId("generate-open-settings").click();
    await expect(page.getByTestId("settings-view")).toBeVisible();
  });
});
