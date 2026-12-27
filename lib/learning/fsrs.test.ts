import { describe, expect, it } from "vitest";
import {
  emptySrs,
  formatInterval,
  previewIntervals,
  reviewCard,
  STATE_LABELS,
} from "@/lib/learning/fsrs";
import { makeCard } from "@/tests/helpers";

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);

describe("emptySrs", () => {
  it("creates a New card due at the given time", () => {
    const empty = emptySrs(NOW);
    expect(empty.due).toBe(NOW);
    expect(empty.srs.state).toBe(0);
    expect(empty.srs.reps).toBe(0);
    expect(empty.srs.lapses).toBe(0);
    expect(empty.srs.learningSteps).toBe(0);
    expect(STATE_LABELS[0]).toBe("新卡");
  });
});

describe("reviewCard", () => {
  it("maps the four ratings to FSRS grades and stores epoch ms", () => {
    const empty = emptySrs(NOW);
    for (const rating of [1, 2, 3, 4] as const) {
      const result = reviewCard(empty.due, empty.srs, rating, NOW);
      expect(result.due).toBeGreaterThan(NOW);
      expect(result.srs.reps).toBe(1);
      expect(result.srs.lastReview).toBe(NOW);
      expect(result.srs.state).toBeGreaterThanOrEqual(0);
      expect(result.srs.state).toBeLessThanOrEqual(3);
      expect(Number.isFinite(result.srs.stability)).toBe(true);
      expect(result.srs.learningSteps).toBeTypeOf("number");
    }
  });

  it("schedules Good sooner than Easy for a new card", () => {
    const empty = emptySrs(NOW);
    const good = reviewCard(empty.due, empty.srs, 3, NOW);
    const easy = reviewCard(empty.due, empty.srs, 4, NOW);
    expect(good.due).toBeLessThan(easy.due);
    // Good keeps the card in (re)learning; Easy graduates it immediately.
    expect(good.srs.state).toBe(1);
    expect(easy.srs.state).toBe(2);
  });

  it("tracks learning-step progress and advances to Review", () => {
    const empty = emptySrs(NOW);
    const first = reviewCard(empty.due, empty.srs, 3, NOW);
    expect(first.srs.learningSteps).toBe(1);
    const second = reviewCard(first.due, first.srs, 3, first.due);
    expect(second.srs.state).toBe(2);
    expect(second.srs.reps).toBe(2);
    expect(second.due).toBeGreaterThan(first.due);
  });
});

describe("previewIntervals", () => {
  it("previews the exact interval each rating would schedule", () => {
    const card = makeCard({ due: NOW, srs: emptySrs(NOW).srs });
    const previews = previewIntervals(card, NOW);
    for (const rating of [1, 2, 3, 4] as const) {
      const scheduled = reviewCard(card.due, card.srs, rating, NOW);
      expect(previews[rating].due).toBe(scheduled.due);
      expect(previews[rating].state).toBe(scheduled.srs.state);
      expect(previews[rating].label.length).toBeGreaterThan(0);
    }
    expect(previews[3].label).toBe("10 分钟");
    expect(previews[4].label).toBe("8 天");
  });
});

describe("formatInterval", () => {
  it("formats seconds to years in Chinese", () => {
    expect(formatInterval(-1)).toBe("—");
    expect(formatInterval(30_000)).toBe("马上");
    expect(formatInterval(5 * 60_000)).toBe("5 分钟");
    expect(formatInterval(2 * 3_600_000)).toBe("2 小时");
    expect(formatInterval(2 * 86_400_000)).toBe("2 天");
    expect(formatInterval(60 * 86_400_000)).toBe("2 个月");
    expect(formatInterval(400 * 86_400_000)).toBe("1.1 年");
  });
});
