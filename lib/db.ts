import Dexie, { type Table } from "dexie";
import {
  DATABASE_NAME,
  type Attempt,
  type CodeCard,
  type GenerationRecord,
  type KVRecord,
} from "./schema";

export class CodeTokDB extends Dexie {
  cards!: Table<CodeCard, string>;
  attempts!: Table<Attempt, string>;
  generations!: Table<GenerationRecord, string>;
  kv!: Table<KVRecord, string>;

  constructor(name: string = DATABASE_NAME) {
    super(name);
    this.version(1).stores({
      cards:
        "id, due, language, topic, contentHash, source, starred, generationId, createdAt",
      attempts: "id, cardId, at",
      generations: "id, at, status",
      kv: "key",
    });
  }
}

export const db = new CodeTokDB();
