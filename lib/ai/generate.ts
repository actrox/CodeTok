import type { CodeTokDB } from "../db";
import { db as defaultDb } from "../db";
import { codeKey, contentHash, questionKey } from "../hash";
import { newId } from "../ids";
import { createNewCardSchedule } from "../learning/fsrs";
import {
  PROMPT_VERSION,
  type CodeCard,
  type GenerationRecord,
  type Language,
  type QuestionKind,
} from "../schema";
import {
  AiError,
  baseUrlHost,
  combineUsage,
  parseJsonText,
  requestChatCompletion,
  sanitizeErrorText,
  type ChatRequest,
  type ChatResult,
  type TokenUsage,
} from "./client";
import {
  CORRECTION_PROMPT,
  buildMessages,
  type AvoidCard,
  type ChatMessage,
  type PromptParams,
} from "./prompt";
import {
  REASON_LABELS,
  validateGeneratedCard,
  type NormalizedGeneratedCard,
  type ValidationReason,
} from "./validate";

export interface GenerateSettings {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  jsonMode: boolean;
}

export interface GenerateRequest {
  language: Language;
  topic: string;
  difficulty: 1 | 2 | 3;
  count: number;
  kind: QuestionKind | "mixed";
  recentQuestions?: string[];
  settings: GenerateSettings;
  database?: CodeTokDB;
  now?: number;
  signal?: AbortSignal;
  onProgress?: (phase: GeneratePhase) => void;
  /** Injection point for tests. */
  requestChat?: (req: ChatRequest) => Promise<ChatResult>;
}

export type GeneratePhase =
  | "requesting"
  | "retrying_parse"
  | "topping_up"
  | "validating"
  | "saving"
  | "done";

export interface GenerateOutcome {
  record: GenerationRecord;
  /** How many unique cards were written. */
  added: number;
  skippedDuplicates: number;
  rejected: number;
  totalReturned: number;
  rejectionReasons: Partial<Record<ValidationReason, number>>;
  cardIds: string[];
  retriedParse: boolean;
  cancelled: boolean;
  /** User-requested unique count. */
  targetCount: number;
  /** Number of model calls used to reach the target (including top-ups). */
  rounds: number;
  error?: string;
}

interface PreparedCard {
  card: NormalizedGeneratedCard;
  hash: string;
}

interface DedupeState {
  hashes: Set<string>;
  questions: Set<string>;
  codes: Set<string>;
}

/**
 * Total model calls allowed while filling the requested count. One initial call
 * plus up to two top-up calls. HTTP failures are never retried; top-ups only
 * happen when the model returned too few unique / valid cards.
 */
export const MAX_GENERATION_ROUNDS = 3;

// Keep the extra-candidate buffer within the per-request output-token budget.
const TARGET_CANDIDATE_CAP = 12;

const MAX_TOKENS_BY_COUNT = (count: number) =>
  Math.min(4000, Math.max(800, count * 600));

function candidateCountFor(needed: number): number {
  return Math.min(
    TARGET_CANDIDATE_CAP,
    needed + Math.max(2, Math.ceil(needed * 0.5)),
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function rejectionSummary(
  reasons: Partial<Record<ValidationReason, number>>,
): string {
  return Object.entries(reasons)
    .map(([reason, count]) => {
      const label = REASON_LABELS[reason as ValidationReason] ?? reason;
      return `${label} ${count} 张`;
    })
    .join("、");
}

function dedupeFromCards(cards: CodeCard[]): DedupeState {
  return {
    hashes: new Set(cards.map((card) => card.contentHash)),
    questions: new Set(
      cards.map((card) => questionKey(card.language, card.question)),
    ),
    codes: new Set(cards.map((card) => codeKey(card.language, card.code))),
  };
}

function isDuplicate(state: DedupeState, candidate: PreparedCard): boolean {
  return (
    state.hashes.has(candidate.hash) ||
    state.questions.has(
      questionKey(candidate.card.language, candidate.card.question),
    ) ||
    state.codes.has(codeKey(candidate.card.language, candidate.card.code))
  );
}

function addToDedupe(state: DedupeState, candidate: PreparedCard): void {
  state.hashes.add(candidate.hash);
  state.questions.add(
    questionKey(candidate.card.language, candidate.card.question),
  );
  state.codes.add(codeKey(candidate.card.language, candidate.card.code));
}

export async function generateCards(req: GenerateRequest): Promise<GenerateOutcome> {
  const database = req.database ?? defaultDb;
  const now = req.now ?? Date.now();
  const requestChat =
    req.requestChat ??
    ((request: ChatRequest) => requestChatCompletion(request));
  const id = newId();
  const target = Math.max(1, Math.min(10, Math.round(req.count)));
  const params = {
    language: req.language,
    topic: req.topic.trim(),
    difficulty: req.difficulty,
    count: target,
    kind: req.kind,
  };

  const baseRecord: Omit<GenerationRecord, "status" | "cardIds"> = {
    id,
    at: now,
    provider: req.settings.provider || "OpenAI-compatible",
    baseUrlHost: baseUrlHost(req.settings.baseUrl),
    model: req.settings.model,
    params,
    promptVersion: PROMPT_VERSION,
  };

  const outcome: GenerateOutcome = {
    record: { ...baseRecord, status: "failed", cardIds: [] },
    added: 0,
    skippedDuplicates: 0,
    rejected: 0,
    totalReturned: 0,
    rejectionReasons: {},
    cardIds: [],
    retriedParse: false,
    cancelled: false,
    targetCount: target,
    rounds: 0,
  };

  let tokens: TokenUsage | undefined;

  const recordFailure = async (message: string) => {
    const clean = sanitizeErrorText(message, req.settings.apiKey).slice(0, 300);
    const record: GenerationRecord = {
      ...baseRecord,
      status: "failed",
      cardIds: [],
      ...(tokens ? { tokens } : {}),
      error: clean || "生成失败。",
    };
    try {
      await database.generations.put(record);
    } catch {
      // Even if recording fails, the UI still receives a readable error.
    }
    outcome.record = record;
    outcome.error = clean;
    return outcome;
  };

  if (req.signal?.aborted) {
    outcome.cancelled = true;
    return recordFailure("已取消生成。");
  }

  let existingCards: CodeCard[];
  try {
    existingCards = await database.cards.toArray();
  } catch (error) {
    return recordFailure(errorMessage(error));
  }

  const dedupe = dedupeFromCards(existingCards);
  const accepted: PreparedCard[] = [];
  const existingAvoid: AvoidCard[] = existingCards
    .filter((card) => card.language === req.language)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10)
    .map((card) => ({ question: card.question, code: card.code }));

  const chatBase = {
    baseUrl: req.settings.baseUrl,
    apiKey: req.settings.apiKey,
    model: req.settings.model,
    jsonMode: req.settings.jsonMode,
    temperature: 0.5,
    signal: req.signal,
  };

  const parseEnvelope = (raw: string): unknown[] => {
    const json = parseJsonText(raw);
    if (
      typeof json !== "object" ||
      json === null ||
      !Array.isArray((json as { cards?: unknown }).cards)
    ) {
      throw new AiError(
        "parse",
        "模型返回的 JSON 结构不正确：缺少 cards 数组。",
        { retryable: true },
      );
    }
    return (json as { cards: unknown[] }).cards;
  };

  const requestRound = async (
    messages: ChatMessage[],
    maxTokens: number,
    phase: "requesting" | "topping_up",
  ): Promise<unknown[]> => {
    req.onProgress?.(phase);
    const first = await requestChat({ ...chatBase, messages, maxTokens });
    tokens = combineUsage(tokens, first.usage);
    try {
      return parseEnvelope(first.content);
    } catch (error) {
      const isParseError =
        error instanceof AiError &&
        (error.code === "parse" || error.code === "provider");
      if (!isParseError || req.signal?.aborted) throw error;

      // §5.3: retry a JSON parse / structure failure exactly once per round.
      outcome.retriedParse = true;
      req.onProgress?.("retrying_parse");
      const correctionMessages: ChatMessage[] = [
        ...messages,
        { role: "assistant", content: first.content.slice(0, 6000) },
        { role: "user", content: CORRECTION_PROMPT },
      ];
      const second = await requestChat({
        ...chatBase,
        messages: correctionMessages,
        maxTokens,
      });
      tokens = combineUsage(tokens, second.usage);
      return parseEnvelope(second.content);
    }
  };

  try {
    for (let round = 1; round <= MAX_GENERATION_ROUNDS; round += 1) {
      if (accepted.length >= target) break;
      const missing = target - accepted.length;
      const candidateCount = candidateCountFor(missing);
      const avoidCards: AvoidCard[] = [
        ...existingAvoid,
        ...accepted.map(({ card }) => ({
          question: card.question,
          code: card.code,
        })),
      ];
      const promptParams: PromptParams = {
        language: req.language,
        topic: req.topic,
        difficulty: req.difficulty,
        count: target,
        kind: req.kind,
        recentQuestions: req.recentQuestions ?? [],
        candidateCount,
        avoidCards,
        ...(round > 1 ? { missing, round } : {}),
      };
      const messages = buildMessages(promptParams);
      const rawCards = await requestRound(
        messages,
        MAX_TOKENS_BY_COUNT(candidateCount),
        round === 1 ? "requesting" : "topping_up",
      );
      outcome.rounds = round;
      outcome.totalReturned += rawCards.length;
      req.onProgress?.("validating");

      for (const raw of rawCards) {
        if (accepted.length >= target) break;
        const validation = validateGeneratedCard(raw, {
          language: req.language,
          topic: req.topic,
          difficulty: req.difficulty,
        });
        if (!validation.ok) {
          outcome.rejected += 1;
          const reason = validation.reasons[0] ?? "shape";
          outcome.rejectionReasons[reason] =
            (outcome.rejectionReasons[reason] ?? 0) + 1;
          continue;
        }
        const candidate: PreparedCard = {
          card: validation.card,
          hash: await contentHash(validation.card),
        };
        if (isDuplicate(dedupe, candidate)) {
          outcome.skippedDuplicates += 1;
          continue;
        }
        addToDedupe(dedupe, candidate);
        accepted.push(candidate);
      }
    }
  } catch (error) {
    if (error instanceof AiError && error.code === "cancelled") {
      outcome.cancelled = true;
      return recordFailure("已取消生成。");
    }
    return recordFailure(errorMessage(error));
  }

  req.onProgress?.("saving");
  try {
    const saved = await database.transaction(
      "rw",
      database.cards,
      database.generations,
      async () => {
        const current = dedupeFromCards(await database.cards.toArray());
        const nowCards: CodeCard[] = [];
        let transactionDuplicates = 0;

        for (const candidate of accepted) {
          if (isDuplicate(current, candidate)) {
            transactionDuplicates += 1;
            continue;
          }
          addToDedupe(current, candidate);
          const card = candidate.card;
          const schedule = createNewCardSchedule(now);
          nowCards.push({
            id: newId(),
            language: card.language,
            topic: card.topic,
            kind: card.kind,
            difficulty: card.difficulty,
            code: card.code,
            question: card.question,
            options: card.options,
            answerIndex: card.answerIndex,
            explanation: card.explanation,
            ...(card.expectedOutput !== undefined
              ? { expectedOutput: card.expectedOutput }
              : {}),
            tags: card.tags,
            source: "ai",
            model: req.settings.model,
            generationId: id,
            contentHash: candidate.hash,
            createdAt: now - nowCards.length,
            due: schedule.due,
            srs: schedule.srs,
          });
        }

        const skipped = outcome.skippedDuplicates + transactionDuplicates;
        const savedCount = nowCards.length;
        const failed = savedCount === 0;
        const status: GenerationRecord["status"] = failed
          ? "failed"
          : savedCount < target
            ? "partial"
            : "ok";
        const errorParts: string[] = [];
        if (savedCount < target) {
          errorParts.push(
            `只凑齐 ${savedCount}/${target} 张不重复题${
              outcome.rounds > 1 ? `（已自动补足 ${outcome.rounds} 轮）` : ""
            }`,
          );
        }
        if (outcome.rejected > 0) {
          errorParts.push(
            `未通过校验 ${outcome.rejected} 张${
              outcome.rejected > 0
                ? `（${rejectionSummary(outcome.rejectionReasons)}）`
                : ""
            }`,
          );
        }
        if (skipped > 0) errorParts.push(`重复跳过 ${skipped} 张`);
        if (failed) {
          errorParts.push(
            outcome.totalReturned === 0
              ? "模型没有返回任何卡片"
              : `模型共返回 ${outcome.totalReturned} 张，但没有可用新卡片`,
          );
        }
        const record: GenerationRecord = {
          ...baseRecord,
          status,
          cardIds: nowCards.map((card) => card.id),
          ...(tokens ? { tokens } : {}),
          ...(status !== "ok" && errorParts.length > 0
            ? {
                error: sanitizeErrorText(
                  errorParts.join("；"),
                  req.settings.apiKey,
                ).slice(0, 300),
              }
            : {}),
        };
        if (nowCards.length > 0) await database.cards.bulkAdd(nowCards);
        await database.generations.put(record);
        return { record, nowCards, skipped };
      },
    );

    outcome.record = saved.record;
    outcome.added = saved.nowCards.length;
    outcome.skippedDuplicates = saved.skipped;
    outcome.cardIds = saved.nowCards.map((card) => card.id);
    outcome.error = saved.record.error;
  } catch (error) {
    return recordFailure(errorMessage(error));
  }

  req.onProgress?.("done");
  return outcome;
}
