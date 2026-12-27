import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type AppSettings,
} from "@/lib/settings";

class MemoryStorage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

function installWindow() {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  vi.stubGlobal("window", { localStorage, sessionStorage });
  return { localStorage, sessionStorage };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("settings storage", () => {
  it("uses safe defaults when nothing is stored", () => {
    const { localStorage } = installWindow();
    const settings = loadSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.dailyNewLimit).toBe(20);
    expect(settings.rememberKey).toBe(false);
    expect(localStorage.length).toBe(0);
  });

  it("round-trips settings and strips unknown/secret keys", () => {
    const { localStorage } = installWindow();
    const withSecret = {
      ...DEFAULT_SETTINGS,
      baseUrl: "https://mock.test/v1",
      model: "mock-model",
      dailyNewLimit: 7,
      apiKey: "sk-should-not-persist",
    } as AppSettings & { apiKey: string };
    saveSettings(withSecret);
    const raw = localStorage.getItem("codetok.settings.v1") ?? "";
    expect(raw).toContain("mock-model");
    expect(raw).not.toContain("sk-should-not-persist");
    expect(raw).not.toContain("apiKey");

    const loaded = loadSettings();
    expect(loaded).toMatchObject({
      baseUrl: "https://mock.test/v1",
      model: "mock-model",
      dailyNewLimit: 7,
    });
    expect(loaded).not.toHaveProperty("apiKey");
  });

  it("falls back to defaults for corrupt or incomplete storage", () => {
    const { localStorage } = installWindow();
    localStorage.setItem("codetok.settings.v1", "{not json");
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    localStorage.setItem("codetok.settings.v1", JSON.stringify({ provider: "" }));
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

});
