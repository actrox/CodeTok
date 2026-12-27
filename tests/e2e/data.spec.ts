import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  answerActive,
  configureAi,
  openStore,
  readActiveCard,
  readAttempts,
  readCards,
  waitForDifferentQuestion,
  waitForFeed,
} from "./helpers";
import type { Attempt } from "../../lib/schema";

test.describe("卡库与备份", () => {
  test("卡库支持收藏、暂停、编辑与删除", async ({ page }) => {
    await waitForFeed(page);
    await page.getByTestId("nav-library").click();
    const firstCard = page.getByTestId("library-card").first();
    await expect(firstCard).toBeVisible();
    const cardId = await firstCard.getAttribute("data-card-id");
    expect(cardId).toBeTruthy();
    const original = (await readCards(page)).find((card) => card.id === cardId);
    expect(original).toBeTruthy();
    const target = page.locator(`[data-testid="library-card"][data-card-id="${cardId}"]`);

    // Star
    await target.getByTestId("library-star").click();
    await expect(target.getByTestId("library-star")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      (await readCards(page)).find((card) => card.id === cardId)?.starred,
    ).toBe(true);

    // Suspend -> no longer in the feed queue
    await target.getByTestId("library-suspend").click();
    await expect
      .poll(
        async () =>
          (await readCards(page)).find((card) => card.id === cardId)?.suspended,
      )
      .toBe(true);
    await page.getByTestId("nav-feed").click();
    await expect(page.getByTestId("feed-card")).toBeVisible();
    const active = await readActiveCard(page);
    expect(active.id).not.toBe(cardId);

    // Edit question
    await page.getByTestId("nav-library").click();
    await target.getByTestId("library-edit").click();
    const editedQuestion = `关于 ${cardId} 的编辑后题干？`;
    await page.getByTestId("edit-question").fill(editedQuestion);
    await page.getByTestId("edit-save").click();
    await expect(page.getByTestId("edit-save")).toHaveCount(0);
    await expect(target.locator(".ct-library-question")).toHaveText(editedQuestion);
    const edited = (await readCards(page)).find((card) => card.id === cardId);
    expect(edited?.question).toBe(editedQuestion);
    expect(edited?.contentHash).not.toBe(original?.contentHash);
    expect(edited?.suspended).toBe(true);

    // Delete (with confirmation)
    await target.getByTestId("library-delete").click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("删除这张卡片");
    await dialog.getByRole("button", { name: "删除", exact: true }).click();
    await expect(target).toHaveCount(0);
    expect((await readCards(page)).some((card) => card.id === cardId)).toBe(false);
    expect((await readCards(page)).length).toBe(93);
  });

  test("导出备份不含 Key；清空后可导入恢复且重复导入不产生重复", async ({
    page,
    baseURL,
  }) => {
    await configureAi(page, baseURL!);
    await waitForFeed(page);
    const answered = await answerActive(page, true);
    await page.getByTestId("rating-3").click();
    await waitForDifferentQuestion(page, answered.question);
    expect(await readAttempts(page)).toHaveLength(1);

    await page.getByTestId("nav-settings").click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("settings-export").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^codetok-backup-\d{4}-\d{2}-\d{2}\.json$/,
    );
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const backupText = readFileSync(filePath!, "utf8");
    const backup = JSON.parse(backupText);
    expect(backup.app).toBe("CodeTok");
    expect(backup.schemaVersion).toBe(1);
    expect(backup.cards).toHaveLength(94);
    expect(backup.attempts).toHaveLength(1);
    expect(backup.generations).toHaveLength(0);
    expect(backupText).not.toContain("sk-e2e-secret-key");
    expect(backupText).not.toContain('"apiKey"');
    expect(backupText).not.toContain("rememberKey");

    // Clear all local data (two clicks: button + confirm).
    await page.getByTestId("settings-clear").click();
    const clearDialog = page.getByRole("alertdialog");
    await expect(clearDialog).toContainText("94 张卡片");
    await clearDialog.getByRole("button", { name: "确认清空" }).click();
    await expect
      .poll(async () => (await readCards(page)).length)
      .toBe(0);
    expect(await readAttempts(page)).toHaveLength(0);
    // Clearing the library does not remove the AI key or settings. The key is
    // kept as an encrypted copy; the legacy plaintext key was migrated away.
    const storedKey = await page.evaluate(() => ({
      legacyLocal: window.localStorage.getItem("codetok.apiKey.local"),
      encryptedLocal: window.localStorage.getItem("codetok.apiKey.local.v2"),
    }));
    expect(storedKey.legacyLocal).toBeNull();
    expect(storedKey.encryptedLocal).toMatch(/^v1\./);
    expect(storedKey.encryptedLocal).not.toContain("sk-e2e-secret-key");

    // Import and merge.
    await page
      .getByTestId("settings-import-file")
      .setInputFiles(filePath!);
    const importDialog = page.getByRole("alertdialog");
    await expect(importDialog).toContainText("合并");
    await importDialog.getByRole("button", { name: "合并导入" }).click();
    await expect
      .poll(async () => (await readCards(page)).length, { timeout: 20_000 })
      .toBe(94);
    expect(await readAttempts(page)).toHaveLength(1);

    // Importing the same file again must not duplicate anything.
    await page
      .getByTestId("settings-import-file")
      .setInputFiles(filePath!);
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "合并导入" })
      .click();
    await expect
      .poll(async () => (await readCards(page)).length, { timeout: 20_000 })
      .toBe(94);
    expect(await readAttempts(page)).toHaveLength(1);
    const attempts = await openStore<Attempt>(page, "attempts");
    expect(attempts).toHaveLength(1);
  });
});
