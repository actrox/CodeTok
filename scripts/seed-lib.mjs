/**
 * Shared seed validation / hashing / runtime verification helpers used by
 * scripts/build-seed.mjs (hand-reviewed source cards) and
 * scripts/generate-seed.mjs (AI-generated cards).
 *
 * Keep the validation rules in sync with lib/ai/validate.ts.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import util from "node:util";
import vm from "node:vm";

export const LANGUAGE_ORDER = [
  "javascript",
  "typescript",
  "python",
  "go",
  "sql",
  "rust",
  "java",
  "cpp",
];
export const FILE_LANGUAGE = {
  javascript: "javascript",
  typescript: "typescript",
  python: "python",
  go: "go",
  sql: "sql",
  rust: "rust",
  java: "java",
  cpp: "cpp",
};
export const KINDS = new Set(["predict_output", "behavior", "bug", "complexity"]);
export const CONTEXT_TOKENS = ["上文", "上述", "文中", "该段", "本段"];
export const ALLOWED_FIELDS = new Set([
  "id",
  "language",
  "topic",
  "kind",
  "difficulty",
  "code",
  "question",
  "options",
  "answerIndex",
  "explanation",
  "expectedOutput",
  "tags",
]);
export const BLACKLIST = {
  javascript: [
    /\bchild_process\b/,
    /\beval\s*\(/,
    /\bfetch\s*\(/,
    /\bMath\.random\b/,
    /\bDate\.now\b/,
    /\bnew\s+Date\b/,
  ],
  typescript: [
    /\bchild_process\b/,
    /\beval\s*\(/,
    /\bfetch\s*\(/,
    /\bMath\.random\b/,
    /\bDate\.now\b/,
    /\bnew\s+Date\b/,
  ],
  python: [
    /\bsubprocess\b/,
    /\bos\.system\b/,
    /\beval\s*\(/,
    /\bopen\s*\(/,
    /\brandom\b/,
  ],
  go: [/\brand\./, /\btime\.Now\b/, /\bos\/exec\b/],
  sql: [/\b(drop|delete|insert|update|attach|pragma)\b/i],
  rust: [/\bstd::net\b/, /\bstd::fs\b/, /\bstd::process\b/, /\brand::/],
  java: [
    /\bRuntime\b/,
    /\bProcessBuilder\b/,
    /\bjava\.io\b/,
    /\bjava\.nio\.file\b/,
    /\bMath\.random\b/,
    /\bSystem\.currentTimeMillis\b/,
    /\bnew\s+Random\b/,
  ],
  cpp: [
    /\bsystem\s*\(/,
    /\bpopen\s*\(/,
    /\bfstream\b/,
    /\bthread\b/,
    /\brand\s*\(/,
    /\btime\s*\(/,
  ],
};

export function normalize(input) {
  return input
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trimEnd())
    .join("\n")
    .trim()
    .replace(/\n{2,}/g, "\n");
}

export function contentHash(card) {
  const source = `${card.language}\n${normalize(card.code)}\n${normalize(card.question)}`;
  return createHash("sha256").update(source, "utf8").digest("hex");
}

export function normalizeOutput(value) {
  return value.replace(/\r\n/g, "\n").replace(/\n+$/, "");
}

export function codePoints(value) {
  return [...value].length;
}

export function fail(errors, message) {
  errors.push(message);
}

export function questionKey(card) {
  return `${card.language}\n${normalize(card.question).toLowerCase()}`;
}

export function validateCard(card, fileLanguage, errors) {
  const id = typeof card?.id === "string" ? card.id : "(missing id)";
  const prefix = `${fileLanguage}:${id}`;
  if (typeof card !== "object" || card === null) {
    fail(errors, `${prefix}: card is not an object`);
    return;
  }
  for (const key of Object.keys(card)) {
    if (!ALLOWED_FIELDS.has(key)) fail(errors, `${prefix}: unexpected field "${key}"`);
  }
  if (card.language !== fileLanguage) {
    fail(errors, `${prefix}: language ${card.language} does not match file ${fileLanguage}`);
  }
  if (typeof card.id !== "string" || !card.id) fail(errors, `${prefix}: bad id`);
  if (typeof card.topic !== "string" || !card.topic.trim() || codePoints(card.topic) > 40) {
    fail(errors, `${prefix}: bad topic`);
  }
  if (!KINDS.has(card.kind)) fail(errors, `${prefix}: bad kind ${card.kind}`);
  if (![1, 2, 3].includes(card.difficulty)) fail(errors, `${prefix}: bad difficulty`);
  if (typeof card.code !== "string" || !card.code.trim()) {
    fail(errors, `${prefix}: empty code`);
  } else {
    if (codePoints(card.code) > 4000) fail(errors, `${prefix}: code > 4000 chars`);
    if (card.code.trim().split(/\r\n|\r|\n/).length > 25) {
      fail(errors, `${prefix}: code > 25 lines`);
    }
  }
  if (typeof card.question !== "string") {
    fail(errors, `${prefix}: question is not a string`);
  } else {
    const length = codePoints(card.question.trim());
    if (length < 5 || length > 200) fail(errors, `${prefix}: question length ${length}`);
    for (const token of CONTEXT_TOKENS) {
      if (card.question.includes(token)) fail(errors, `${prefix}: context token ${token}`);
    }
  }
  if (!Array.isArray(card.options) || card.options.length !== 4) {
    fail(errors, `${prefix}: options must have exactly 4 entries`);
  } else {
    const trimmed = card.options.map((option) => (typeof option === "string" ? option.trim() : ""));
    if (trimmed.some((option) => !option)) fail(errors, `${prefix}: empty option`);
    if (new Set(trimmed).size !== trimmed.length) fail(errors, `${prefix}: duplicate options`);
  }
  if (!Number.isInteger(card.answerIndex) || card.answerIndex < 0 || card.answerIndex > 3) {
    fail(errors, `${prefix}: bad answerIndex`);
  }
  if (
    typeof card.explanation !== "string" ||
    codePoints(card.explanation.trim()) < 20 ||
    codePoints(card.explanation) > 5000
  ) {
    fail(errors, `${prefix}: explanation length out of range`);
  }
  if (!Array.isArray(card.tags) || card.tags.length < 1 || card.tags.length > 6) {
    fail(errors, `${prefix}: tags should be 1-6 entries`);
  } else if (card.tags.some((tag) => typeof tag !== "string" || !tag.trim())) {
    fail(errors, `${prefix}: empty tag`);
  }
  if (card.kind === "predict_output") {
    if (typeof card.expectedOutput !== "string" || !card.expectedOutput.trim()) {
      fail(errors, `${prefix}: predict_output needs expectedOutput`);
    }
  } else if (card.expectedOutput !== undefined) {
    fail(errors, `${prefix}: expectedOutput should only exist on predict_output`);
  }
  if (typeof card.code === "string") {
    for (const pattern of BLACKLIST[fileLanguage] ?? []) {
      if (pattern.test(card.code)) {
        fail(errors, `${prefix}: code matches blacklist ${pattern}`);
      }
    }
  }
}

export async function runJs(source, { typescript = false } = {}) {
  let code = source;
  if (typescript) code = stripTypeScriptTypes(source, { mode: "strip" });
  const output = [];
  const errors = [];
  let sequence = 0;
  const timers = [];
  const context = vm.createContext(
    {
      console: {
        log: (...args) => output.push(util.format(...args)),
        error: (...args) => output.push(util.format(...args)),
        warn: (...args) => output.push(util.format(...args)),
      },
      setTimeout: (fn, ms = 0, ...args) => {
        sequence += 1;
        timers.push({
          id: sequence,
          at: Number(ms) || 0,
          seq: sequence,
          run: () => fn(...args),
        });
        return sequence;
      },
      clearTimeout: (id) => {
        const index = timers.findIndex((timer) => timer.id === id);
        if (index >= 0) timers.splice(index, 1);
      },
    },
    { codeGeneration: { strings: false, wasm: false } },
  );

  const flush = async (rounds = 8) => {
    for (let i = 0; i < rounds; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  try {
    vm.runInContext(code, context, { timeout: 1500 });
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  await flush();

  let processed = 0;
  while (timers.length > 0 && processed < 100) {
    timers.sort((a, b) => a.at - b.at || a.seq - b.seq);
    const timer = timers.shift();
    try {
      timer.run();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
      break;
    }
    processed += 1;
    await flush(4);
  }
  await flush();
  return { output: output.join("\n"), errors };
}

export function runPython(code) {
  return spawnSync("python3", ["-c", code], {
    encoding: "utf8",
    timeout: 8000,
    env: { ...process.env, PYTHONHASHSEED: "0" },
  });
}

export function verifySql(cards) {
  if (!cards.some((card) => card.kind === "predict_output")) return new Map();
  const script = `
import json, sqlite3, sys
cards = json.load(sys.stdin)
results = {}
for card in cards:
    try:
        conn = sqlite3.connect(":memory:")
        cur = conn.execute(card["code"])
        rows = cur.fetchall()
        results[card["id"]] = {
            "ok": True,
            "output": "\\n".join("|".join("NULL" if value is None else str(value) for value in row) for row in rows),
        }
    except Exception as exc:
        results[card["id"]] = {"ok": False, "error": str(exc)}
    finally:
        try: conn.close()
        except Exception: pass
print(json.dumps(results, ensure_ascii=False))
`;
  const result = spawnSync("python3", ["-c", script], {
    input: JSON.stringify(cards),
    encoding: "utf8",
    timeout: 20_000,
  });
  if (result.status !== 0) {
    throw new Error(`SQL verification runner failed: ${result.stderr}`);
  }
  return new Map(Object.entries(JSON.parse(result.stdout)));
}

export function compileAndRunJava(code) {
  const classMatch = /\bpublic\s+class\s+(\w+)/.exec(code) ?? /\bclass\s+(\w+)/.exec(code);
  if (!classMatch) throw new Error("no class found");
  const mainClass = classMatch[1];
  const dir = mkdtempSync(join(tmpdir(), "codetok-java-"));
  try {
    writeFileSync(join(dir, `${mainClass}.java`), code);
    execFileSync("javac", [`${mainClass}.java`], {
      cwd: dir,
      encoding: "utf8",
      timeout: 30_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const run = spawnSync("java", ["-cp", dir, mainClass], {
      encoding: "utf8",
      timeout: 10_000,
    });
    if (run.status !== 0) {
      throw new Error(`java exit ${run.status}: ${run.stderr}`);
    }
    return { output: run.stdout };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Verify every predict_output card that has a runnable runtime available.
 * Go / Rust / C++ have no compiler in this environment and are left for manual
 * review. Returns verification counters and failure records; callers decide
 * whether failures are fatal.
 */
export async function verifyRuntime(cards, { warnings = [] } = {}) {
  const verification = {
    js: { checked: 0, passed: 0 },
    ts: { checked: 0, passed: 0 },
    python: { checked: 0, passed: 0 },
    sql: { checked: 0, passed: 0 },
    java: { checked: 0, passed: 0 },
  };
  const failures = [];

  const pythonAvailable =
    spawnSync("python3", ["--version"], { encoding: "utf8" }).status === 0;
  const javaAvailable =
    spawnSync("javac", ["-version"], { encoding: "utf8" }).status === 0;

  let sqlResults = new Map();
  try {
    sqlResults = verifySql(cards.filter((card) => card.language === "sql"));
  } catch (error) {
    warnings.push(`SQL verification unavailable: ${error.message}`);
  }

  for (const card of cards) {
    if (card.kind !== "predict_output") continue;
    const expected = normalizeOutput(card.expectedOutput);

    if (card.language === "javascript" || card.language === "typescript") {
      const key = card.language === "javascript" ? "js" : "ts";
      verification[key].checked += 1;
      try {
        const { output, errors } = await runJs(card.code, {
          typescript: card.language === "typescript",
        });
        if (errors.length > 0) warnings.push(`${card.id}: runtime error: ${errors.join("; ")}`);
        const actual = normalizeOutput(output);
        if (actual === expected) verification[key].passed += 1;
        else {
          failures.push({
            id: card.id,
            message: `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
          });
        }
      } catch (error) {
        failures.push({ id: card.id, message: `JS/TS verification failed: ${error.message}` });
      }
    } else if (card.language === "python") {
      if (!pythonAvailable) {
        warnings.push("python3 not available; Python runtime verification skipped");
        continue;
      }
      verification.python.checked += 1;
      const result = runPython(card.code);
      if (result.status !== 0) {
        failures.push({
          id: card.id,
          message: `python exit ${result.status}: ${result.stderr}`,
        });
        continue;
      }
      const actual = normalizeOutput(result.stdout);
      if (actual === expected) verification.python.passed += 1;
      else {
        failures.push({
          id: card.id,
          message: `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
        });
      }
    } else if (card.language === "sql") {
      const result = sqlResults.get(card.id);
      if (!result) {
        warnings.push(`${card.id}: SQL runtime verification skipped`);
        continue;
      }
      verification.sql.checked += 1;
      if (!result.ok) {
        failures.push({ id: card.id, message: `SQL error: ${result.error}` });
        continue;
      }
      const actual = normalizeOutput(result.output);
      if (actual === expected) verification.sql.passed += 1;
      else {
        failures.push({
          id: card.id,
          message: `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
        });
      }
    } else if (card.language === "java") {
      if (!javaAvailable) {
        warnings.push("javac not available; Java runtime verification skipped");
        continue;
      }
      verification.java.checked += 1;
      try {
        const { output } = compileAndRunJava(card.code);
        const actual = normalizeOutput(output);
        if (actual === expected) verification.java.passed += 1;
        else {
          failures.push({
            id: card.id,
            message: `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
          });
        }
      } catch (error) {
        failures.push({ id: card.id, message: `Java verification failed: ${error.message}` });
      }
    }
  }

  return { verification, failures, warnings };
}
