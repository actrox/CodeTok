import {
  createEmptyCard,
  fsrs,
  Rating,
  type Card as FsrsCard,
  type Grade,
} from "ts-fsrs";
import {
  RATING_KEYS,
  type CodeCard,
  type RatingValue,
  type SrsState,
  type SrsStateValue,
} from "../schema";

/**
 * One shared scheduler. Fuzz is disabled so that the interval preview shown on
 * a rating button is exactly the interval that will be scheduled.
 */
export const scheduler = fsrs({ enable_fuzz: false });

const GRADE_BY_RATING: Record<RatingValue, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

export const STATE_LABELS: Record<SrsStateValue, string> = {
  0: "新卡",
  1: "学习中",
  2: "复习中",
  3: "重学",
};

export interface ScheduleResult {
  due: number;
  srs: SrsState;
}

function toFsrsCard(state: SrsState, due: number): FsrsCard {
  return {
    due: new Date(due),
    stability: state.stability,
    difficulty: state.difficulty,
    elapsed_days: state.elapsedDays,
    scheduled_days: state.scheduledDays,
    learning_steps: state.learningSteps ?? 0,
    reps: state.reps,
    lapses: state.lapses,
    state: state.state,
    last_review: state.lastReview === undefined ? undefined : new Date(state.lastReview),
  };
}

function fromFsrsCard(card: FsrsCard): ScheduleResult {
  return {
    due: card.due.getTime(),
    srs: {
      stability: card.stability,
      difficulty: card.difficulty,
      elapsedDays: card.elapsed_days,
      scheduledDays: card.scheduled_days,
      reps: card.reps,
      lapses: card.lapses,
      state: card.state as SrsStateValue,
      lastReview: card.last_review?.getTime(),
      learningSteps: card.learning_steps,
    },
  };
}

export function emptySrs(now: number = Date.now()): ScheduleResult {
  return fromFsrsCard(createEmptyCard(new Date(now)));
}

export function createNewCardSchedule(now: number = Date.now()): ScheduleResult {
  return emptySrs(now);
}

/** Apply one self-rating and return the next due timestamp + FSRS state. */
export function reviewCard(
  due: number,
  srs: SrsState,
  rating: RatingValue,
  now: number = Date.now(),
): ScheduleResult {
  const record = scheduler.repeat(toFsrsCard(srs, due), new Date(now));
  return fromFsrsCard(record[GRADE_BY_RATING[rating]].card);
}

/** Interval preview for the four rating buttons. */
export function previewIntervals(
  card: Pick<CodeCard, "due" | "srs">,
  now: number = Date.now(),
): Record<RatingValue, { due: number; label: string; state: SrsStateValue }> {
  const record = scheduler.repeat(toFsrsCard(card.srs, card.due), new Date(now));
  const result = {} as Record<
    RatingValue,
    { due: number; label: string; state: SrsStateValue }
  >;
  (Object.keys(GRADE_BY_RATING) as unknown as RatingValue[]).forEach((rating) => {
    const item = record[GRADE_BY_RATING[rating]].card;
    result[rating] = {
      due: item.due.getTime(),
      label: formatInterval(item.due.getTime() - now),
      state: item.state as SrsStateValue,
    };
  });
  return result;
}

export function formatInterval(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const minutes = ms / 60_000;
  if (minutes < 1) return "马上";
  if (minutes < 60) return `${Math.round(minutes)} 分钟`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)} 小时`;
  const days = hours / 24;
  if (days < 30) return `${Math.round(days)} 天`;
  const months = days / 30.4375;
  if (months < 12) return `${Math.max(1, Math.round(months))} 个月`;
  return `${(days / 365).toFixed(1)} 年`;
}

export function formatDue(due: number, now: number = Date.now()): string {
  if (due <= now) return "现在";
  return formatInterval(due - now);
}

export function ratingPreviewLabel(rating: RatingValue): string {
  return RATING_KEYS[rating];
}
