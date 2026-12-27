import { describe, expect, it } from "vitest";
import { accuracyLabel, computeStats } from "@/lib/stats";
import { dayKey } from "@/lib/time";
import { makeAttempt, makeCard, makeSrs } from "@/tests/helpers";

const NOW = new Date(2026, 0, 15, 12, 0, 0).getTime();
const HOUR = 3_600_000;

describe("computeStats", () => {
  const cards = [
    makeCard({ id: "new", topic: "函数", createdAt: NOW - 10_000 }),
    makeCard({
      id: "due",
      topic: "函数",
      tags: ["测试", "函数"],
      due: NOW - HOUR,
      srs: makeSrs({ state: 2 }),
    }),
    makeCard({
      id: "paused",
      topic: "函数",
      suspended: true,
      due: NOW - HOUR,
      srs: makeSrs({ state: 2 }),
    }),
    makeCard({ id: "starred", starred: true }),
  ];
  const attempts = [
    makeAttempt({
      id: "a1",
      cardId: "due",
      at: NOW - 2 * HOUR,
      correct: true,
      rating: 3,
      wasNew: true,
    }),
    makeAttempt({
      id: "a2",
      cardId: "due",
      at: NOW - HOUR,
      correct: false,
      rating: 1,
      wasNew: false,
    }),
    makeAttempt({
      id: "a3",
      cardId: "new",
      at: NOW - 30 * 60_000,
      correct: true,
      rating: 4,
      wasNew: true,
    }),
    makeAttempt({
      id: "a4",
      cardId: "due",
      at: NOW - 24 * HOUR,
      correct: false,
      rating: 2,
      wasNew: false,
    }),
  ];
  const stats = computeStats(cards, attempts, NOW, 20);

  it("computes today's queue, review and accuracy numbers", () => {
    expect(stats.today.dueCount).toBe(1);
    expect(stats.today.newAvailable).toBe(2);
    expect(stats.today.newIntroducedToday).toBe(2);
    expect(stats.today.reviewedToday).toBe(2);
    expect(stats.today.attemptsToday).toBe(3);
    expect(stats.today.firstTryAccuracy).toBe(1);
    expect(stats.today.recallRate).toBeCloseTo(2 / 3);
    expect(stats.today.streak).toBe(2);
  });

  it("aggregates accuracy, wrong tags and totals", () => {
    expect(stats.byLanguage).toEqual([
      {
        id: "javascript",
        label: "JavaScript",
        attempts: 4,
        correct: 2,
        accuracy: 0.5,
      },
    ]);
    const functionTopic = stats.byTopic.find((row) => row.id === "函数");
    expect(functionTopic).toMatchObject({ attempts: 4, correct: 2, accuracy: 0.5 });
    expect(stats.wrongTags).toContainEqual({ tag: "测试", count: 2 });
    expect(stats.totalCards).toBe(4);
    expect(stats.starredCards).toBe(1);
    expect(stats.pausedCards).toBe(1);
    expect(stats.totalAttempts).toBe(4);
    expect(stats.firstTryAccuracy).toBe(1);
    expect(stats.recallRate).toBeCloseTo(2 / 4);
  });

  it("builds a 12-week heatmap ending today", () => {
    expect(stats.heatmap).toHaveLength(84);
    expect(stats.heatmap.at(-1)?.date).toBe(dayKey(NOW));
    expect(stats.heatmap.at(-1)?.count).toBe(3);
    expect(stats.heatmap.at(-2)?.count).toBe(1);
  });

  it("formats percentages for display", () => {
    expect(accuracyLabel(null)).toBe("—");
    expect(accuracyLabel(0)).toBe("0%");
    expect(accuracyLabel(0.75)).toBe("75%");
    expect(accuracyLabel(1)).toBe("100%");
  });
});

it("跳过评分保留首答，重复作答不冲掉首错，记得率仅统计自评", () => {
  const first = makeAttempt({ cardId: "x", at: NOW - 20, correct: false, rating: null, wasNew: true });
  const retry = makeAttempt({ cardId: "x", at: NOW, correct: true, rating: 3, wasNew: true });
  const result = computeStats([], [retry, first], NOW, 10);
  expect(result.today.firstTryAccuracy).toBe(0);
  expect(result.recallRate).toBe(1);
  expect(result.today.newIntroducedToday).toBe(1);
});
