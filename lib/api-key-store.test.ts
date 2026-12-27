import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_KEY_LOCAL_KEY_V2,
  API_KEY_SECRETS_DB,
  API_KEY_SESSION_KEY_V2,
  LEGACY_API_KEY_LOCAL_KEY,
  LEGACY_API_KEY_SESSION_KEY,
  __resetApiKeyStoreForTests,
  clearSecureApiKey,
  loadApiKeySecure,
  persistApiKey,
} from "@/lib/api-key-store";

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

const SECRET = "sk-super-secret-value";

function installWindow() {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  vi.stubGlobal("window", { localStorage, sessionStorage });
  return { localStorage, sessionStorage };
}

function deleteSecretsDb(): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(API_KEY_SECRETS_DB);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  __resetApiKeyStoreForTests();
  await deleteSecretsDb();
});

afterEach(() => {
  __resetApiKeyStoreForTests();
  vi.unstubAllGlobals();
});

describe("encrypted API key store (web)", () => {
  it("stores only AES-GCM ciphertext in sessionStorage by default", async () => {
    const { localStorage, sessionStorage } = installWindow();
    await persistApiKey(SECRET, false);

    const payload = sessionStorage.getItem(API_KEY_SESSION_KEY_V2);
    expect(payload).toBeTruthy();
    expect(payload).toMatch(/^v1\./);
    expect(payload).not.toContain(SECRET);
    expect(sessionStorage.getItem(LEGACY_API_KEY_SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(API_KEY_LOCAL_KEY_V2)).toBeNull();
    expect(localStorage.getItem(LEGACY_API_KEY_LOCAL_KEY)).toBeNull();

    await expect(loadApiKeySecure(false)).resolves.toBe(SECRET);
  });

  it("writes only ciphertext to localStorage when remembering is enabled", async () => {
    const { localStorage, sessionStorage } = installWindow();
    await persistApiKey(SECRET, true);

    const localPayload = localStorage.getItem(API_KEY_LOCAL_KEY_V2);
    const sessionPayload = sessionStorage.getItem(API_KEY_SESSION_KEY_V2);
    expect(localPayload).toMatch(/^v1\./);
    expect(sessionPayload).toMatch(/^v1\./);
    expect(localPayload).not.toContain(SECRET);
    expect(sessionPayload).not.toContain(SECRET);
    expect(localPayload).not.toBe(sessionPayload);

    // A new tab (empty sessionStorage) reads the persisted encrypted copy.
    sessionStorage.clear();
    await expect(loadApiKeySecure(true)).resolves.toBe(SECRET);
    expect(sessionStorage.getItem(API_KEY_SESSION_KEY_V2)).toMatch(/^v1\./);
  });

  it("does not read or keep a remembered key when remember is off", async () => {
    const { localStorage, sessionStorage } = installWindow();
    await persistApiKey(SECRET, true);
    sessionStorage.clear();

    await expect(loadApiKeySecure(false)).resolves.toBe("");
    expect(localStorage.getItem(API_KEY_LOCAL_KEY_V2)).toBeNull();
  });

  it("uses a non-extractable AES key stored in IndexedDB", async () => {
    installWindow();
    await persistApiKey(SECRET, false);

    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(API_KEY_SECRETS_DB);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const key = await new Promise<CryptoKey | undefined>((resolve, reject) => {
        const transaction = database.transaction("keys", "readonly");
        const request = transaction.objectStore("keys").getAll();
        request.onsuccess = () => resolve(request.result[0] as CryptoKey | undefined);
        request.onerror = () => reject(request.error);
      });
      expect(key).toBeInstanceOf(CryptoKey);
      expect(key?.extractable).toBe(false);
    } finally {
      database.close();
    }
  });

  it("migrates legacy plaintext keys once and removes the plaintext", async () => {
    const { localStorage, sessionStorage } = installWindow();
    localStorage.setItem(LEGACY_API_KEY_LOCAL_KEY, "sk-old-local");
    await expect(loadApiKeySecure(true)).resolves.toBe("sk-old-local");
    expect(localStorage.getItem(LEGACY_API_KEY_LOCAL_KEY)).toBeNull();
    expect(localStorage.getItem(API_KEY_LOCAL_KEY_V2)).toMatch(/^v1\./);

    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem(LEGACY_API_KEY_SESSION_KEY, "sk-old-session");
    await expect(loadApiKeySecure(false)).resolves.toBe("sk-old-session");
    expect(sessionStorage.getItem(LEGACY_API_KEY_SESSION_KEY)).toBeNull();
    expect(sessionStorage.getItem(API_KEY_SESSION_KEY_V2)).toMatch(/^v1\./);
  });

  it("discards corrupt ciphertext instead of returning it", async () => {
    const { sessionStorage } = installWindow();
    sessionStorage.setItem(API_KEY_SESSION_KEY_V2, "v1.bad.bad");
    await expect(loadApiKeySecure(false)).resolves.toBe("");
    expect(sessionStorage.getItem(API_KEY_SESSION_KEY_V2)).toBeNull();
  });

  it("re-encrypts with a fresh IV on each write and can clear everything", async () => {
    const { localStorage, sessionStorage } = installWindow();
    await persistApiKey(SECRET, true);
    const firstSession = sessionStorage.getItem(API_KEY_SESSION_KEY_V2);
    const firstLocal = localStorage.getItem(API_KEY_LOCAL_KEY_V2);
    await persistApiKey(SECRET, true);
    expect(sessionStorage.getItem(API_KEY_SESSION_KEY_V2)).not.toBe(firstSession);
    expect(localStorage.getItem(API_KEY_LOCAL_KEY_V2)).not.toBe(firstLocal);

    await clearSecureApiKey();
    expect(sessionStorage.getItem(API_KEY_SESSION_KEY_V2)).toBeNull();
    expect(localStorage.getItem(API_KEY_LOCAL_KEY_V2)).toBeNull();
    expect(localStorage.getItem(LEGACY_API_KEY_LOCAL_KEY)).toBeNull();
    await expect(loadApiKeySecure(true)).resolves.toBe("");
  });
});
