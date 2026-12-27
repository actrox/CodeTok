import { countNewIntroducedToday } from "./learning/queue";
import {
  LANGUAGE_LABELS,
  type Attempt,
  type CodeCard,
  type Language,
} from "./schema";
import { computeStreak, dayKey, daysAgoKeys, startOfDay } from "./time";

export interface TodayStats {
  dueCount: number;
  newAvailable: number;
  newIntroducedToday: number;
  reviewedToday: number;
  attemptsToday: number;
  firstTryAccuracy: number | null;
  recallRate: number | null;
  streak: number;
}

export interface AccuracyStat {
  id: string;
  label: string;
  attempts: number;
  correct: number;
  accuracy: number;
}

export interface HeatCell {
  date: string;
  count: number;
}

export interface StatsSnapshot {
  today: TodayStats;
  byLanguage: AccuracyStat[];
  byTopic: AccuracyStat[];
  wrongTags: { tag: string; count: number }[];
  heatmap: HeatCell[];
  totalCards: number;
  starredCards: number;
  pausedCards: number;
  totalAttempts: number;
  firstTryAccuracy: number | null;
  recallRate: number | null;
}

function rate(correct: number, total: number): number | null {
  return total > 0 ? correct / total : null;
}

export function computeStats(
  cards: CodeCard[],
  attempts: Attempt[],
  now: number,
  dailyNewLimit: number,
): StatsSnapshot {
  const todayStart = startOfDay(now);
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const todayAttempts = attempts.filter((attempt) => attempt.at >= todayStart);

  const newIntroducedToday = countNewIntroducedToday(attempts, now);
  const newRemaining = Math.max(0, dailyNewLimit - newIntroducedToday);
  const newCards = cards.filter(
    (card) => !card.suspended && card.srs.state === 0,
  );
  const dueCards = cards.filter(
    (card) => !card.suspended && card.srs.state !== 0 && card.due <= now,
  );

  const todayGraded = todayAttempts.filter((attempt) => attempt.correct !== null);
  const todayFirstTry = todayGraded.filter((attempt) => attempt.wasNew);
  const todayCorrect = todayGraded.filter((attempt) => attempt.correct === true);
  const todayFirstTryCorrect = todayFirstTry.filter(
    (attempt) => attempt.correct === true,
  );

  const firstTryGraded = attempts.filter(
    (attempt) => attempt.wasNew && attempt.correct !== null,
  );
  const firstTryCorrect = firstTryGraded.filter(
    (attempt) => attempt.correct === true,
  );
  const recall = attempts.filter(
    (attempt) => attempt.rating === 3 || attempt.rating === 4,
  );

  const languageTotals = new Map<
    Language,
    { attempts: number; correct: number }
  >();
  const topicTotals = new Map<string, { attempts: number; correct: number }>();
  const wrongTags = new Map<string, number>();

  for (const attempt of attempts) {
    const card = cardById.get(attempt.cardId);
    if (!card) continue;
    if (attempt.correct !== null) {
      const language = languageTotals.get(card.language) ?? {
        attempts: 0,
        correct: 0,
      };
      language.attempts += 1;
      if (attempt.correct) language.correct += 1;
      languageTotals.set(card.language, language);

      const topic = topicTotals.get(card.topic) ?? { attempts: 0, correct: 0 };
      topic.attempts += 1;
      if (attempt.correct) topic.correct += 1;
      topicTotals.set(card.topic, topic);
    }
    if (attempt.correct === false) {
      for (const tag of card.tags) {
        wrongTags.set(tag, (wrongTags.get(tag) ?? 0) + 1);
      }
    }
  }

  const byLanguage: AccuracyStat[] = Array.from(languageTotals.entries())
    .map(([language, totals]) => ({
      id: language,
      label: LANGUAGE_LABELS[language],
      attempts: totals.attempts,
      correct: totals.correct,
      accuracy: totals.correct / totals.attempts,
    }))
    .sort((a, b) => b.attempts - a.attempts);

  const byTopic: AccuracyStat[] = Array.from(topicTotals.entries())
    .map(([topic, totals]) => ({
      id: topic,
      label: topic,
      attempts: totals.attempts,
      correct: totals.correct,
      accuracy: totals.correct / totals.attempts,
    }))
    .sort((a, b) => b.attempts - a.attempts || a.label.localeCompare(b.label));

  const heatCounts = new Map<string, number>();
  for (const attempt of attempts) {
    const key = dayKey(attempt.at);
    heatCounts.set(key, (heatCounts.get(key) ?? 0) + 1);
  }
  const heatmap: HeatCell[] = daysAgoKeys(now, 84).map((date) => ({
    date,
    count: heatCounts.get(date) ?? 0,
  }));

  return {
    today: {
      dueCount: dueCards.length,
      newAvailable: Math.min(newCards.length, newRemaining),
      newIntroducedToday,
      reviewedToday: new Set(todayAttempts.map((attempt) => attempt.cardId)).size,
      attemptsToday: todayAttempts.length,
      firstTryAccuracy: rate(
        todayFirstTryCorrect.length,
        todayFirstTry.length,
      ),
      recallRate: rate(
        todayAttempts.filter(
          (attempt) => attempt.rating === 3 || attempt.rating === 4,
        ).length,
        todayAttempts.length,
      ),
      streak: computeStreak(
        attempts.map((attempt) => attempt.at),
        now,
      ),
    },
    byLanguage,
    byTopic,
    wrongTags: Array.from(wrongTags.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
      .slice(0, 8),
    heatmap,
    totalCards: cards.length,
    starredCards: cards.filter((card) => card.starred).length,
    pausedCards: cards.filter((card) => card.suspended).length,
    totalAttempts: attempts.length,
    firstTryAccuracy: rate(firstTryCorrect.length, firstTryGraded.length),
    recallRate: rate(recall.length, attempts.length),
  };
}

export function accuracyLabel(value: number | null): string {
  if (value === null) return "—";
  return `${Math.round(value * 100)}%`;
}
