import { validateGeneratedCard } from "./ai/validate";
import type { CodeTokDB } from "./db";
import { contentHash, questionKey } from "./hash";
import type {
  CodeCard,
  Language,
  QuestionKind,
} from "./schema";

export interface CardEditInput {
  language: Language;
  topic: string;
  kind: QuestionKind;
  difficulty: 1 | 2 | 3;
  code: string;
  question: string;
  options: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
  expectedOutput?: string;
  tags: string[];
}

export type CardUpdateResult =
  | { ok: true; card: CodeCard }
  | { ok: false; error: string };

/**
 * Validate and save user edits. The FSRS schedule and source metadata are
 * preserved; contentHash is recomputed and checked against all other cards.
 */
export async function updateCardContent(
  database: CodeTokDB,
  cardId: string,
  input: CardEditInput,
  now: number = Date.now(),
): Promise<CardUpdateResult> {
  const validation = validateGeneratedCard(input, {
    language: input.language,
    topic: input.topic,
    difficulty: input.difficulty,
  });
  if (!validation.ok) {
    return {
      ok: false,
      error: validation.details.length
        ? `${validation.details.join("；")}。`
        : "内容未通过校验，请检查后重试。",
    };
  }
  const normalized = validation.card;
  let hash: string;
  try {
    hash = await contentHash(normalized);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "无法计算内容指纹。",
    };
  }

  try {
    const saved = await database.transaction("rw", database.cards, async () => {
      const current = await database.cards.get(cardId);
      if (!current) throw new Error("卡片不存在，可能已经被删除。");
      const all = await database.cards.toArray();
      if (all.some((card) => card.id !== cardId && card.contentHash === hash)) {
        throw new Error("内容与已有卡片重复（contentHash 相同）。");
      }
      const key = questionKey(normalized.language, normalized.question);
      if (
        all.some(
          (card) =>
            card.id !== cardId &&
            card.language === normalized.language &&
            questionKey(card.language, card.question) === key,
        )
      ) {
        throw new Error("同语言下已有相同题干，请调整题干或选项。");
      }

      const next: CodeCard = {
        ...current,
        language: normalized.language,
        topic: normalized.topic,
        kind: normalized.kind,
        difficulty: normalized.difficulty,
        code: normalized.code,
        question: normalized.question,
        options: normalized.options,
        answerIndex: normalized.answerIndex,
        explanation: normalized.explanation,
        tags: normalized.tags,
        contentHash: hash,
        editedAt: now,
      };
      if (normalized.expectedOutput !== undefined) {
        next.expectedOutput = normalized.expectedOutput;
      } else {
        delete next.expectedOutput;
      }
      await database.cards.put(next);
      return next;
    });
    return { ok: true, card: saved };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "保存失败，请重试。",
    };
  }
}
