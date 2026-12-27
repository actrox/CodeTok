import { db as defaultDb, type CodeTokDB } from "../db";
import { AUTO_SEED_KV_KEY } from "./seed";

/**
 * Delete all local learning data (cards, attempts, generations and kv).
 * The auto-seed marker is re-written so a cleared library does not silently
 * re-import the bundled deck on the next launch; the seed can still be
 * imported manually from Settings.
 */
export async function clearAllData(
  database: CodeTokDB = defaultDb,
): Promise<void> {
  await database.transaction(
    "rw",
    database.cards,
    database.attempts,
    database.generations,
    database.kv,
    async () => {
      await database.cards.clear();
      await database.attempts.clear();
      await database.generations.clear();
      await database.kv.clear();
      await database.kv.put({ key: AUTO_SEED_KV_KEY, value: Date.now() });
    },
  );
}
