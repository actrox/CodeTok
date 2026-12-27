import { db as defaultDb, type CodeTokDB } from "../db";
import { contentHash } from "../hash";
import { newId } from "../ids";
import {
  APP_NAME,
  BACKUP_SCHEMA_VERSION,
  attemptSchema,
  codeCardSchema,
  generationRecordSchema,
  type Attempt,
  type CodeCard,
  type GenerationRecord,
} from "../schema";

export interface BackupFile {
  app: typeof APP_NAME;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  cards: CodeCard[];
  attempts: Attempt[];
  generations: GenerationRecord[];
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

export interface BackupImportResult {
  cardsAdded: number;
  cardsSkipped: number;
  invalidCards: number;
  attemptsAdded: number;
  attemptsSkipped: number;
  invalidAttempts: number;
  generationsAdded: number;
  generationsSkipped: number;
  invalidGenerations: number;
}

/** Explicit copies of known fields guarantee that unexpected extra data never leaks. */
function sanitizeCard(card: CodeCard): CodeCard {
  return {
    id: card.id,
    language: card.language,
    topic: card.topic,
    kind: card.kind,
    difficulty: card.difficulty,
    code: card.code,
    question: card.question,
    options: [
      card.options[0],
      card.options[1],
      card.options[2],
      card.options[3],
    ],
    answerIndex: card.answerIndex,
    explanation: card.explanation,
    ...(card.expectedOutput !== undefined
      ? { expectedOutput: card.expectedOutput }
      : {}),
    tags: [...card.tags],
    source: card.source,
    ...(card.model !== undefined ? { model: card.model } : {}),
    ...(card.generationId !== undefined
      ? { generationId: card.generationId }
      : {}),
    contentHash: card.contentHash,
    createdAt: card.createdAt,
    due: card.due,
    srs: {
      stability: card.srs.stability,
      difficulty: card.srs.difficulty,
      elapsedDays: card.srs.elapsedDays,
      scheduledDays: card.srs.scheduledDays,
      reps: card.srs.reps,
      lapses: card.srs.lapses,
      state: card.srs.state,
      ...(card.srs.lastReview !== undefined
        ? { lastReview: card.srs.lastReview }
        : {}),
      ...(card.srs.learningSteps !== undefined
        ? { learningSteps: card.srs.learningSteps }
        : {}),
    },
    ...(card.starred !== undefined ? { starred: card.starred } : {}),
    ...(card.suspended !== undefined ? { suspended: card.suspended } : {}),
    ...(card.lastShownAt !== undefined ? { lastShownAt: card.lastShownAt } : {}),
    ...(card.flagged !== undefined ? { flagged: card.flagged } : {}),
    ...(card.editedAt !== undefined ? { editedAt: card.editedAt } : {}),
  };
}

function sanitizeAttempt(attempt: Attempt): Attempt {
  return {
    id: attempt.id,
    cardId: attempt.cardId,
    at: attempt.at,
    selectedIndex: attempt.selectedIndex,
    correct: attempt.correct,
    rating: attempt.rating,
    wasNew: attempt.wasNew,
    elapsedMs: attempt.elapsedMs,
  };
}

function sanitizeGeneration(record: GenerationRecord): GenerationRecord {
  return {
    id: record.id,
    at: record.at,
    provider: record.provider,
    baseUrlHost: record.baseUrlHost,
    model: record.model,
    params: {
      language: record.params.language,
      topic: record.params.topic,
      difficulty: record.params.difficulty,
      count: record.params.count,
      kind: record.params.kind,
    },
    status: record.status,
    cardIds: [...record.cardIds],
    promptVersion: record.promptVersion,
    ...(record.tokens !== undefined
      ? {
          tokens: {
            ...(record.tokens.input !== undefined
              ? { input: record.tokens.input }
              : {}),
            ...(record.tokens.output !== undefined
              ? { output: record.tokens.output }
              : {}),
          },
        }
      : {}),
    ...(record.error !== undefined ? { error: record.error } : {}),
  };
}

export async function exportBackup(
  database: CodeTokDB = defaultDb,
  now: number = Date.now(),
): Promise<BackupFile> {
  const [cards, attempts, generations] = await Promise.all([
    database.cards.toArray(),
    database.attempts.toArray(),
    database.generations.toArray(),
  ]);
  return {
    app: APP_NAME,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    cards: cards.map(sanitizeCard).sort((a, b) => a.createdAt - b.createdAt),
    attempts: attempts.map(sanitizeAttempt).sort((a, b) => a.at - b.at),
    generations: generations
      .map(sanitizeGeneration)
      .sort((a, b) => a.at - b.at),
  };
}

interface ParsedRoot {
  cards: unknown[];
  attempts: unknown[];
  generations: unknown[];
}

function parseRoot(raw: unknown): ParsedRoot {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new BackupError("备份文件格式不正确：根节点应为对象。");
  }
  const root = raw as Record<string, unknown>;
  if (root.app !== APP_NAME) {
    throw new BackupError("这不是 CodeTok 的备份文件（app 字段不匹配）。");
  }
  if (root.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new BackupError(
      `备份版本 ${String(root.schemaVersion)} 不受支持，当前只支持 schemaVersion = ${BACKUP_SCHEMA_VERSION}。`,
    );
  }
  const cards = root.cards ?? [];
  const attempts = root.attempts ?? [];
  const generations = root.generations ?? [];
  if (!Array.isArray(cards) || !Array.isArray(attempts) || !Array.isArray(generations)) {
    throw new BackupError("备份文件格式不正确：cards / attempts / generations 应为数组。");
  }
  return { cards, attempts, generations };
}

/**
 * Merge a backup into the local database. Never overwrites the whole DB; cards
 * are matched by contentHash and then by id, attempts/generations by id.
 * Corrupt individual entries are skipped and counted.
 */
export async function importBackup(
  input: string | unknown,
  database: CodeTokDB = defaultDb,
): Promise<BackupImportResult> {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      throw new BackupError("备份文件不是合法的 JSON。");
    }
  }
  const root = parseRoot(raw);

  let invalidCards = 0;
  let invalidAttempts = 0;
  let invalidGenerations = 0;
  const validCards: CodeCard[] = [];
  for (const item of root.cards) {
    const parsed = codeCardSchema.safeParse(item);
    if (parsed.success) validCards.push(parsed.data);
    else invalidCards += 1;
  }
  const validAttempts: Attempt[] = [];
  for (const item of root.attempts) {
    const parsed = attemptSchema.safeParse(item);
    if (parsed.success) validAttempts.push(parsed.data);
    else invalidAttempts += 1;
  }
  const validGenerations: GenerationRecord[] = [];
  for (const item of root.generations) {
    const parsed = generationRecordSchema.safeParse(item);
    if (parsed.success) validGenerations.push(parsed.data);
    else invalidGenerations += 1;
  }

  const preparedCards = await Promise.all(
    validCards.map(async (card) => ({
      card,
      hash: await contentHash(card),
    })),
  );

  return database.transaction(
    "rw",
    database.cards,
    database.attempts,
    database.generations,
    async () => {
      const existingCards = await database.cards.toArray();
      const cardById = new Map(existingCards.map((card) => [card.id, card]));
      const idByHash = new Map(existingCards.map((card) => [card.contentHash, card.id]));
      const importIdMap = new Map<string, string>();

      const cardsToAdd: CodeCard[] = [];
      let cardsSkipped = 0;
      for (const { card, hash } of preparedCards) {
        const duplicateId = idByHash.get(hash);
        if (duplicateId !== undefined) {
          cardsSkipped += 1;
          importIdMap.set(card.id, duplicateId);
          continue;
        }
        let id = card.id;
        if (cardById.has(id)) {
          id = newId();
        }
        const nextCard: CodeCard = { ...card, id, contentHash: hash };
        cardsToAdd.push(nextCard);
        cardById.set(id, nextCard);
        idByHash.set(hash, id);
        importIdMap.set(card.id, id);
      }
      if (cardsToAdd.length > 0) await database.cards.bulkAdd(cardsToAdd);

      const existingAttempts = await database.attempts.toArray();
      const attemptIds = new Set(existingAttempts.map((attempt) => attempt.id));
      const attemptsToAdd: Attempt[] = [];
      let attemptsSkipped = 0;
      for (const attempt of validAttempts) {
        if (attemptIds.has(attempt.id)) {
          attemptsSkipped += 1;
          continue;
        }
        const cardId = importIdMap.get(attempt.cardId) ?? attempt.cardId;
        if (!cardById.has(cardId)) {
          // Orphan attempt: the card was not in the backup nor in the DB.
          invalidAttempts += 1;
          continue;
        }
        attemptIds.add(attempt.id);
        attemptsToAdd.push({ ...attempt, cardId });
      }
      if (attemptsToAdd.length > 0) await database.attempts.bulkAdd(attemptsToAdd);

      const existingGenerations = await database.generations.toArray();
      const generationIds = new Set(
        existingGenerations.map((record) => record.id),
      );
      const generationsToAdd: GenerationRecord[] = [];
      let generationsSkipped = 0;
      for (const record of validGenerations) {
        if (generationIds.has(record.id)) {
          generationsSkipped += 1;
          continue;
        }
        generationIds.add(record.id);
        const cardIds = record.cardIds
          .map((id) => importIdMap.get(id) ?? id)
          .filter((id) => cardById.has(id));
        generationsToAdd.push({ ...record, cardIds });
      }
      if (generationsToAdd.length > 0) {
        await database.generations.bulkAdd(generationsToAdd);
      }

      return {
        cardsAdded: cardsToAdd.length,
        cardsSkipped,
        invalidCards,
        attemptsAdded: attemptsToAdd.length,
        attemptsSkipped,
        invalidAttempts,
        generationsAdded: generationsToAdd.length,
        generationsSkipped,
        invalidGenerations,
      };
    },
  );
}
