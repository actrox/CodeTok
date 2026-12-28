import {presets} from "./tokai/client";
import { z } from "zod";
import { QUESTION_KINDS, type QuestionKind } from "./schema";

export type KindPreference = QuestionKind | "mixed";

export interface AppSettings {
  /** Display name stored in generation records, e.g. "OpenAI", "Ollama". */
  provider: string;
  baseUrl: string;
  model: string;
  jsonMode: boolean;
  /** Persist the API key across browser restarts (encrypted, or Keystore on Android). */
  rememberKey: boolean;
  dailyNewLimit: number;
  defaultKind: KindPreference;
  /** Minutes a skipped card stays out of the queue. */
  skipCooldownMin: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  provider: "OpenAI-compatible",
  baseUrl: "",
  model: "",
  jsonMode: true,
  rememberKey: false,
  dailyNewLimit: 20,
  defaultKind: "mixed",
  skipCooldownMin: 30,
};

export const SETTINGS_STORAGE_KEY = "codetok.settings.v1";

const settingsSchema = z.object({
  provider: z.string().trim().min(1).max(80),
  baseUrl: z.string().trim().max(500),
  model: z.string().trim().max(200),
  jsonMode: z.boolean(),
  rememberKey: z.boolean(),
  dailyNewLimit: z.number().int().min(0).max(200),
  defaultKind: z.enum([...QUESTION_KINDS, "mixed"]),
  skipCooldownMin: z.number().int().min(0).max(1440),
});

export interface ProviderPreset {
  id: string;
  label: string;
  provider: string;
  baseUrl: string;
  model: string;
  note: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = presets;

function storageAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function loadSettings(): AppSettings {
  if (!storageAvailable()) return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = settingsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...parsed.data };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  if (!storageAvailable()) return;
  try {
    // settingsSchema strips unknown keys, including an accidentally stored key.
    const safe = settingsSchema.parse(settings);
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Storage can be unavailable in private mode or when quota is exhausted.
  }
}
