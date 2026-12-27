import { describe, expect, it } from "vitest";
import {
  buildQueue,
  countNewIntroducedToday,
  isDue,
  queueSummary,
  type FeedFilter,
} from "@/lib/learning/queue";
import { makeAttempt, makeCard, makeSrs } from "@/tests/helpers";

const NOW = new Date(2026, 0, 15, 12, 0, 0).getTime();
const ALL: FeedFilter = { language: "all", topic: "all" };
const COOLDOWN = 30 * 60_000;

function build(cards: Parameters<typeof buildQueue>[0]["cards"], overrides = {}) {
  return buildQueue({
    cards,
    filter: ALL,
    now: NOW,
    newIntroducedToday: 0,
    dailyNewLimit: 20,
    skipCooldownMs: COOLDOWN,
    ...overrides,
  });
}

describe("buildQueue", () => {
  it("puts due cards first (due ascending), then new cards (newest first)", () => {
    const dueLater = makeCard({
      id: "due-later",
      due: NOW - 1_000,
      srs: makeSrs({ state: 2 }),
    });
    const dueEarlier = makeCard({
      id: "due-earlier",
      due: NOW - 50_000,
      srs: makeSrs({ state: 2 }),
    });
    const newOld = makeCard({ id: "new-old", createdAt: NOW - 9_000 });
    const newNew = makeCard({ id: "new-new", createdAt: NOW - 1_000 });
    const future = makeCard({
      id: "future",
      due: NOW + 86_400_000,
      srs: makeSrs({ state: 2 }),
    });

    const result = build([dueLater, newOld, future, dueEarlier, newNew]);
    expect(result.queue.map((card) => card.id)).toEqual([
      "due-earlier",
      "due-later",
      "new-new",
      "new-old",
    ]);
    expect(result.dueCount).toBe(2);
    expect(result.newAvailableCount).toBe(2);
  });

  it("applies the daily new-card limit after existing new introductions", () => {
    const cards = [1, 2, 3, 4].map((index) =>
      makeCard({
        id: `new-${index}`,
        createdAt: NOW - index * 1_000,
      }),
    );
    const result = build(cards, { dailyNewLimit: 3, newIntroducedToday: 2 });
    expect(result.newRemaining).toBe(1);
    expect(result.newCards.map((card) => card.id)).toEqual(["new-1"]);
    expect(result.queue).toHaveLength(1);
    expect(result.newAvailableCount).toBe(4);
  });

  it("returns no new cards when the daily budget is exhausted", () => {
    const cards = [makeCard({ id: "new-1" })];
    const result = build(cards, { dailyNewLimit: 2, newIntroducedToday: 2 });
    expect(result.newRemaining).toBe(0);
    expect(result.newCards).toEqual([]);
  });

  it("honours cooldown for skipped cards without changing their schedule", () => {
    const recent = makeCard({
      id: "recent-skip",
      due: NOW - 10_000,
      srs: makeSrs({ state: 2 }),
      lastShownAt: NOW - 5 * 60_000,
    });
    const old = makeCard({
      id: "old-skip",
      due: NOW - 10_000,
      srs: makeSrs({ state: 2 }),
      lastShownAt: NOW - 45 * 60_000,
    });
    const result = build([recent, old]);
    expect(result.queue.map((card) => card.id)).toEqual(["old-skip"]);
    expect(result.dueCount).toBe(2);
  });

  it("does not cool down when cooldown is zero", () => {
    const recent = makeCard({ id: "recent", lastShownAt: NOW - 1 });
    const result = build([recent], { skipCooldownMs: 0 });
    expect(result.queue.map((card) => card.id)).toEqual(["recent"]);
  });

  it("filters language and topic and never includes suspended cards", () => {
    const python = makeCard({
      id: "python",
      language: "python",
      topic: "切片",
    });
    const js = makeCard({ id: "js", language: "javascript", topic: "闭包" });
    const suspended = makeCard({
      id: "suspended",
      language: "python",
      topic: "切片",
      suspended: true,
    });
    expect(
      build([python, js, suspended], {
        filter: { language: "python", topic: "all" },
      }).queue.map((card) => card.id),
    ).toEqual(["python"]);
    expect(
      build([python, js, suspended], {
        filter: { language: "all", topic: "闭包" },
      }).queue.map((card) => card.id),
    ).toEqual(["js"]);
    expect(build([python, suspended]).queue.map((card) => card.id)).toEqual([
      "python",
    ]);
  });

  it("counts due cards with state != New and due <= now", () => {
    expect(isDue(makeCard({ srs: makeSrs({ state: 2 }), due: NOW }), NOW)).toBe(
      true,
    );
    expect(
      isDue(makeCard({ srs: makeSrs({ state: 2 }), due: NOW + 1 }), NOW),
    ).toBe(false);
    expect(isDue(makeCard({ srs: makeSrs({ state: 0 }), due: NOW }), NOW)).toBe(
      false,
    );
  });
});

describe("countNewIntroducedToday", () => {
  it("counts attempts flagged wasNew from today's local midnight", () => {
    const attempts = [
      makeAttempt({ at: new Date(2026, 0, 15, 0, 0, 1).getTime(), wasNew: true }),
      makeAttempt({ at: new Date(2026, 0, 15, 11, 0, 0).getTime(), wasNew: true }),
      makeAttempt({ at: new Date(2026, 0, 15, 11, 5, 0).getTime(), wasNew: false }),
      makeAttempt({ at: new Date(2026, 0, 14, 23, 59, 59).getTime(), wasNew: true }),
    ];
    expect(countNewIntroducedToday(attempts, NOW)).toBe(2);
  });
});

describe("queueSummary", () => {
  it("matches the queue counts and reports paused cards separately", () => {
    const cards = [
      makeCard({ id: "due", srs: makeSrs({ state: 2 }), due: NOW - 1 }),
      makeCard({ id: "new" }),
      makeCard({ id: "suspended", suspended: true, srs: makeSrs({ state: 2 }) }),
    ];
    expect(queueSummary(cards, NOW, ALL)).toEqual({
      dueCount: 1,
      newCount: 1,
      suspendedCount: 1,
      total: 2,
    });
  });
});
