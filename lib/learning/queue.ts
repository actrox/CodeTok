import type { Attempt, CodeCard, Language } from "../schema";
import { startOfDay } from "../time";

export interface FeedFilter {
  language: Language | "all";
  topic: string | "all";
}

export interface QueueOptions {
  cards: CodeCard[];
  filter: FeedFilter;
  now: number;
  /** Number of new cards already introduced today (attempts.wasNew). */
  newIntroducedToday: number;
  dailyNewLimit: number;
  skipCooldownMs: number;
}

export interface QueueResult {
  /** Due cards, due ascending. */
  due: CodeCard[];
  /** New cards allowed by today's remaining new-card budget. */
  newCards: CodeCard[];
  /** Due first, then new. */
  queue: CodeCard[];
  /** Filtered, not-suspended due cards before the skip cooldown filter. */
  dueCount: number;
  /** Filtered, not-suspended new cards before the skip cooldown filter. */
  newAvailableCount: number;
  /** Remaining new-card budget before/after skip cooldown filtering. */
  newRemaining: number;
}

export function matchesFilter(card: CodeCard, filter: FeedFilter): boolean {
  if (filter.language !== "all" && card.language !== filter.language) return false;
  if (filter.topic !== "all" && card.topic !== filter.topic) return false;
  return true;
}

export function isDue(card: CodeCard, now: number): boolean {
  return card.srs.state !== 0 && card.due <= now;
}

export function isNew(card: CodeCard): boolean {
  return card.srs.state === 0;
}

export function isSkippedRecently(card: CodeCard, now: number, cooldownMs: number): boolean {
  if (cooldownMs <= 0 || card.lastShownAt === undefined) return false;
  return now - card.lastShownAt < cooldownMs;
}

export function countNewIntroducedToday(attempts: Attempt[], now: number): number {
  const start = startOfDay(now);
  let count = 0;
  for (const attempt of attempts) {
    if (attempt.at >= start && attempt.wasNew && attempt.rating !== null) count += 1;
  }
  return count;
}

function byDueThenCreated(a: CodeCard, b: CodeCard): number {
  if (a.due !== b.due) return a.due - b.due;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id.localeCompare(b.id);
}

function byCreated(a: CodeCard, b: CodeCard): number {
  // Newest first: freshly generated cards should be visible immediately rather
  // than waiting behind the whole seed deck. The daily new-card limit still
  // applies after this ordering.
  if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
  return a.id.localeCompare(b.id);
}

/**
 * Build today's study queue.
 * - due (state !== New && due <= now) first, due ascending
 * - new cards after, capped by dailyNewLimit - newIntroducedToday
 * - skipped cards rest for `skipCooldownMs`
 * - suspended cards never enter the queue
 */
export function buildQueue(options: QueueOptions): QueueResult {
  const { cards, filter, now, newIntroducedToday, dailyNewLimit, skipCooldownMs } =
    options;

  const filtered = cards.filter(
    (card) => !card.suspended && matchesFilter(card, filter),
  );

  const dueAll = filtered.filter((card) => isDue(card, now)).sort(byDueThenCreated);
  const newAll = filtered.filter((card) => isNew(card)).sort(byCreated);

  const due = dueAll.filter(
    (card) => !isSkippedRecently(card, now, skipCooldownMs),
  );
  const newEligible = newAll.filter(
    (card) => !isSkippedRecently(card, now, skipCooldownMs),
  );

  const newRemaining = Math.max(0, Math.floor(dailyNewLimit) - newIntroducedToday);
  const newCards = newEligible.slice(0, newRemaining);

  return {
    due,
    newCards,
    queue: [...due, ...newCards],
    dueCount: dueAll.length,
    newAvailableCount: newAll.length,
    newRemaining,
  };
}

export function queueSummary(cards: CodeCard[], now: number, filter: FeedFilter): {
  dueCount: number;
  newCount: number;
  suspendedCount: number;
  total: number;
} {
  let dueCount = 0;
  let newCount = 0;
  let suspendedCount = 0;
  for (const card of cards) {
    if (!matchesFilter(card, filter)) continue;
    if (card.suspended) {
      suspendedCount += 1;
      continue;
    }
    if (card.srs.state === 0) newCount += 1;
    else if (card.due <= now) dueCount += 1;
  }
  return { dueCount, newCount, suspendedCount, total: dueCount + newCount };
}
