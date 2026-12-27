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

  // 未自评的新题可再次出现，跨会话只取时间最早的一次判定。
  const firstAnswers = new Map<string, Attempt>();
  for (const attempt of attempts) {
    if (!attempt.wasNew || attempt.correct === null) continue;
    const previous = firstAnswers.get(attempt.cardId);
    if (!previous || attempt.at < previous.at) firstAnswers.set(attempt.cardId, attempt);
  }
  const firstTryGraded = Array.from(firstAnswers.values());
  const todayFirstTry = firstTryGraded.filter((attempt) => attempt.at >= todayStart);
  const todayFirstTryCorrect = todayFirstTry.filter(
    (attempt) => attempt.correct === true,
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
        todayAttempts.filter((a) => a.rating !== null).length,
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
    recallRate: rate(recall.length, attempts.filter((a) => a.rating !== null).length),
  };
}

export function accuracyLabel(value: number | null): string {
  if (value === null) return "—";
  return `${Math.round(value * 100)}%`;
}
