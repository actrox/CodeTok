import { expect, test } from "@playwright/test";
import {
  answerActive,
  configureAi,
  readActiveCard,
  readAttempts,
  readCards,
  waitForDifferentQuestion,
  waitForFeed,
} from "./helpers";

test.describe("预置题库与答题闭环", () => {
  test("首次打开导入 seed；答题、解析、自评后刷新记录仍在", async ({
    page,
  }) => {
    await waitForFeed(page);

    const cards = await readCards(page);
    expect(cards.length).toBeGreaterThanOrEqual(80);
    expect(cards.length).toBeLessThanOrEqual(120);
    expect(cards.every((card) => card.source === "seed")).toBe(true);

    const active = await readActiveCard(page);
    const originalQuestion = active.question;
    await answerActive(page, true);

    const feedback = page.getByTestId("answer-feedback");
    await expect(feedback).toBeVisible();
    await expect(feedback).toContainText("答对了");

    await page.getByTestId("explanation-toggle").click();
    const explanation = page.getByTestId("explanation");
    await expect(explanation).toBeVisible();
    await expect(explanation).toContainText(active.explanation.slice(0, 12));

    await page.getByTestId("rating-3").click();
    await waitForDifferentQuestion(page, originalQuestion);

    const attempts = await readAttempts(page);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      cardId: active.id,
      selectedIndex: active.answerIndex,
      correct: true,
      rating: 3,
      wasNew: true,
    });
    expect(attempts[0].elapsedMs).toBeGreaterThanOrEqual(0);

    await page.reload();
    await waitForFeed(page);
    expect(await readAttempts(page)).toHaveLength(1);
    expect((await readCards(page)).length).toBe(cards.length);
    const afterReload = await readActiveCard(page);
    expect(afterReload.id).not.toBe(active.id);
    expect(afterReload.question).not.toBe(originalQuestion);

    await page.getByTestId("nav-stats").click();
    const reviewed = page.getByTestId("stats-reviewed");
    await expect(reviewed).toContainText("1");
    await expect(page.getByTestId("stats-accuracy")).toContainText("100%");
  });

  test("跳过不写作答、不改排期，冷却期内刷新后不再出现", async ({ page }) => {
    await waitForFeed(page);
    const active = await readActiveCard(page);

    await page.getByTestId("skip-card").click();
    await waitForDifferentQuestion(page, active.question);
    expect(await readAttempts(page)).toHaveLength(0);

    const cards = await readCards(page);
    const skipped = cards.find((card) => card.id === active.id);
    expect(skipped?.lastShownAt).toBeGreaterThan(0);
    expect(skipped?.srs.reps).toBe(0);
    expect(skipped?.srs.state).toBe(0);

    await page.reload();
    await waitForFeed(page);
    const afterReload = await readActiveCard(page);
    expect(afterReload.id).not.toBe(active.id);
  });

  test("每日新卡上限为 0 时不引入新卡", async ({ page, baseURL }) => {
    await configureAi(page, baseURL!, { dailyNewLimit: 0 });
    await page.goto("/");
    await expect(page.getByTestId("feed-card")).toHaveCount(0);
    const end = page.getByTestId("queue-end");
    await expect(end).toBeVisible();
    await expect(end).toContainText("今天的队列已经清空");
    expect(await readCards(page)).toHaveLength(94);
  });

  test("语言筛选只保留选中语言的题卡", async ({ page }) => {
    await waitForFeed(page);

    await page.getByTestId("open-filter").click();
    await page.getByTestId("filter-language-python").click();
    await page.getByTestId("filter-apply").click();

    await expect
      .poll(async () => (await readActiveCard(page)).language)
      .toBe("python");
    await expect(page.locator(".ct-active-filter")).toContainText("Python");
  });

  test("键盘 1–4 选择、空格看解析、方向键切题", async ({ page }) => {
    await waitForFeed(page);
    const active = await readActiveCard(page);

    await page.keyboard.press(String(active.answerIndex + 1));
    await expect(page.getByTestId("answer-feedback")).toBeVisible();
    await expect(page.getByTestId("answer-feedback")).toContainText("答对了");

    await page.keyboard.press(" ");
    await expect(page.getByTestId("explanation")).toBeVisible();

    await page.keyboard.press("ArrowDown");
    await waitForDifferentQuestion(page, active.question);
  });
});

test("预测模式隐藏选项，答错后不自评也保留首答", async ({ page }) => {
  await waitForFeed(page);
  const card = page.getByTestId("feed-card");
  await card.getByText("隐藏选项，先写预测").click();
  await expect(card.locator(".feed-options")).toHaveCount(0);
  await card.locator("textarea").fill("先推理");
  await card.getByText("对照选项并作答").click();
  await answerActive(page, false);
  await expect(page.getByTestId("answer-feedback")).toContainText("答错了");
  await page.reload();
  await waitForFeed(page);
  const attempts = await readAttempts(page);
  expect(attempts).toHaveLength(1);
  expect(attempts[0]).toMatchObject({ correct: false, rating: null, wasNew: true });
});
