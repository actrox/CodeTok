#!/usr/bin/env node
/**
 * Build public/data/codetok-seed.v1.json from the hand-reviewed source cards in
 * scripts/seed-src/*.json.
 *
 * This is the offline companion to scripts/generate-seed.mjs (AI generation).
 * It performs structural validation, content hashing, and runtime verification
 * of runnable predict_output cards (JS/TS in node:vm, Python, SQLite, Java).
 * Go / Rust / C++ are reviewed by hand because no compiler is available here.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FILE_LANGUAGE,
  LANGUAGE_ORDER,
  contentHash,
  questionKey,
  validateCard,
  verifyRuntime,
} from "./seed-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_DIR = join(ROOT, "scripts", "seed-src");
const OUTPUT = join(ROOT, "public", "data", "codetok-seed.v1.json");

const errors = [];
const warnings = [];
const perLanguage = {};
const allCards = [];

for (const language of LANGUAGE_ORDER) {
  const file = join(SOURCE_DIR, `${FILE_LANGUAGE[language]}.json`);
  let cards;
  try {
    cards = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    errors.push(`${language}: cannot read ${file}: ${error.message}`);
    continue;
  }
  if (!Array.isArray(cards)) {
    errors.push(`${language}: seed source is not an array`);
    continue;
  }
  perLanguage[language] = cards.length;
  if (cards.length < 10 && language !== "java" && language !== "cpp") {
    warnings.push(`${language}: only ${cards.length} cards`);
  }
  cards.forEach((card, index) => {
    validateCard(card, language, errors);
    allCards.push({ card, language, index });
  });
}

const ids = new Set();
const hashKeys = new Set();
const questionKeys = new Set();
for (const { card } of allCards) {
  if (ids.has(card.id)) errors.push(`duplicate id ${card.id}`);
  ids.add(card.id);
  const hash = contentHash(card);
  if (hashKeys.has(hash)) errors.push(`duplicate contentHash for ${card.id}`);
  hashKeys.add(hash);
  const qKey = questionKey(card);
  if (questionKeys.has(qKey)) errors.push(`duplicate question for ${card.id}`);
  questionKeys.add(qKey);
}

if (errors.length > 0) {
  console.error("Seed validation failed:");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const { verification, failures } = await verifyRuntime(
  allCards.map(({ card }) => card),
  { warnings },
);
for (const failure of failures) {
  errors.push(`${failure.id}: ${failure.message}`);
}

if (errors.length > 0) {
  console.error("Seed runtime verification failed:");
  for (const error of errors) console.error(`  - ${error}`);
  for (const warning of warnings) console.warn(`  ! ${warning}`);
  process.exit(1);
}

const generatedAt = process.env.SEED_GENERATED_AT
  ? new Date(process.env.SEED_GENERATED_AT)
  : new Date();
if (Number.isNaN(generatedAt.getTime())) {
  throw new Error("SEED_GENERATED_AT is not a valid date");
}
const baseTime = generatedAt.getTime();

const outputCards = allCards.map(({ card }, index) => {
  const { expectedOutput, ...rest } = card;
  return {
    ...rest,
    ...(expectedOutput !== undefined ? { expectedOutput } : {}),
    source: "seed",
    model: "seed-v1",
    contentHash: contentHash(card),
    // New cards are shown newest-first, so decrement by source order to keep
    // the authored order (JavaScript first) on a fresh install.
    createdAt: baseTime - index,
  };
});

const envelope = {
  version: 1,
  generatedAt: generatedAt.toISOString(),
  promptVersion: "codetok.seed.v1",
  model: "seed-v1",
  cards: outputCards,
};

mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, `${JSON.stringify(envelope, null, 2)}\n`, "utf8");

const total = outputCards.length;
console.log(`Wrote ${OUTPUT}`);
console.log(
  `Cards: ${total} (${LANGUAGE_ORDER.map((lang) => `${lang} ${perLanguage[lang]}`).join(", ")})`,
);
console.log(
  `Runtime checks: JS ${verification.js.passed}/${verification.js.checked}, TS ${verification.ts.passed}/${verification.ts.checked}, Python ${verification.python.passed}/${verification.python.checked}, SQL ${verification.sql.passed}/${verification.sql.checked}, Java ${verification.java.passed}/${verification.java.checked}`,
);
if (warnings.length > 0) {
  console.log("Notes:");
  for (const warning of warnings) console.log(`  - ${warning}`);
}
