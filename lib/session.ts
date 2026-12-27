import type { RatingValue } from "./schema";

export interface SessionEntry {
  selected?: number;
  attemptId?: string;
  rating?: RatingValue;
  explanationOpen?: boolean;
  skipped?: boolean;
}

export type SessionMap = Record<string, SessionEntry>;
