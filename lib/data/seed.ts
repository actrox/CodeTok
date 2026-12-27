import { db as defaultDb, type CodeTokDB } from "../db";
import { contentHash } from "../hash";
import { newId } from "../ids";
import { createNewCardSchedule } from "../learning/fsrs";
import { assetPath } from "../paths";
import {
  SEED_PATH,
  seedCardSchema,
  seedEnvelopeSchema,
  type CodeCard,
  type SeedCard,
} from "../schema";

export const AUTO_SEED_KV_KEY = "autoSeedImportedAt";

export interface SeedImportResult {
  /** Valid cards in the file. */
  total: number;
  added: number;
  skippedDuplicates: number;
  invalid: number;
  /** Titles that failed structural validation (for diagnostics only). */
  invalidIds: string[];
}

export interface SeedImportOptions {
  database?: CodeTokDB;
  now?: number;
}

export interface SeedFileOptions extends SeedImportOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

interface PreparedSeedCard {
  card: SeedCard;
  hash: string;
}

export async function fetchSeedFile(
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetchImpl(assetPath(SEED_PATH), {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new Error(
      `预置题库加载失败（HTTP ${response.status}）。请检查网络，或稍后在设置里重试“导入预置题库”。`,
    );
  }
  try {
    return await response.json();
  } catch {
    throw new Error("预置题库不是合法的 JSON 文件。");
  }
}

/**
 * Validate + hash seed source data, then insert new cards idempotently by
 * contentHash. FSRS fields are initialised with an empty card.
 */
export async function importSeedData(
  data: unknown,
  options: SeedImportOptions = {},
): Promise<SeedImportResult> {
  const database = options.database ?? defaultDb;
  const now = options.now ?? Date.now();

  const envelopeResult = seedEnvelopeSchema.safeParse(data);
  if (!envelopeResult.success) {
    const version =
      typeof data === "object" && data !== null && "version" in data
        ? (data as { version?: unknown }).version
        : undefined;
    if (version !== undefined && version !== 1) {
      throw new Error("预置题库版本不受支持，请使用 version = 1 的题库文件。");
    }
    throw new Error("预置题库文件格式不正确。");
  }

  const envelope = envelopeResult.data;
  const invalidIds: string[] = [];
  const valid: SeedCard[] = [];
  for (const raw of envelope.cards) {
    const parsed = seedCardSchema.safeParse(raw);
    if (parsed.success) {
      valid.push(parsed.data);
    } else {
      const id =
        typeof raw === "object" && raw !== null && "id" in raw
          ? String((raw as { id?: unknown }).id ?? "未知")
          : "未知";
      invalidIds.push(id);
    }
  }

  const prepared: PreparedSeedCard[] = await Promise.all(
    valid.map(async (card) => ({
      card,
      hash: await contentHash(card),
    })),
  );

  return database.transaction("rw", database.cards, async () => {
    const existing = await database.cards.toArray();
    const existingHashes = new Set(existing.map((card) => card.contentHash));
    const existingIds = new Set(existing.map((card) => card.id));

    const toAdd: CodeCard[] = [];
    let skippedDuplicates = 0;
    for (const { card, hash } of prepared) {
      if (existingHashes.has(hash)) {
        skippedDuplicates += 1;
        continue;
      }
      existingHashes.add(hash);
      let id = card.id;
      if (existingIds.has(id)) id = newId();
      existingIds.add(id);

      const schedule = createNewCardSchedule(now);
      toAdd.push({
        id,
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
        source: "seed",
        model: card.model ?? envelope.model ?? "seed-v1",
        contentHash: hash,
        createdAt: card.createdAt ?? now,
        due: schedule.due,
        srs: schedule.srs,
      });
    }

    if (toAdd.length > 0) await database.cards.bulkAdd(toAdd);
    return {
      total: valid.length,
      added: toAdd.length,
      skippedDuplicates,
      invalid: invalidIds.length,
      invalidIds,
    };
  });
}

export async function importSeedFromUrl(
  options: SeedFileOptions = {},
): Promise<SeedImportResult> {
  const data = await fetchSeedFile(options.fetchImpl, options.signal);
  return importSeedData(data, options);
}

const seedInflight = new WeakMap<object, Promise<SeedImportResult | null>>();

/**
 * First-run seed import. Runs at most once per database:
 * - if cards already exist, mark as done and do not import;
 * - if the database is empty, import the bundled seed file;
 * - failures do not set the flag, so a later launch can retry.
 */
export function ensureSeedImported(
  database: CodeTokDB = defaultDb,
  options: SeedFileOptions = {},
): Promise<SeedImportResult | null> {
  const existing = seedInflight.get(database);
  if (existing) return existing;

  const task = (async (): Promise<SeedImportResult | null> => {
    const flag = await database.kv.get(AUTO_SEED_KV_KEY);
    if (flag) return null;

    const count = await database.cards.count();
    if (count > 0) {
      await database.kv.put({ key: AUTO_SEED_KV_KEY, value: Date.now() });
      return null;
    }

    const result = await importSeedFromUrl({ ...options, database });
    await database.kv.put({ key: AUTO_SEED_KV_KEY, value: Date.now() });
    return result;
  })();

  seedInflight.set(database, task);
  task.finally(() => seedInflight.delete(database)).catch(() => undefined);
  return task;
}

export async function markSeedImported(
  database: CodeTokDB = defaultDb,
  value: unknown = Date.now(),
): Promise<void> {
  await database.kv.put({ key: AUTO_SEED_KV_KEY, value });
}
