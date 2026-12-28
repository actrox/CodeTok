"use client";

import {bindKey,readBoundKey} from "./tokai/binding";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type AppSettings,
} from "./settings";
import { loadApiKeySecure, persistApiKey } from "./api-key-store";

export interface SettingsState {
  settings: AppSettings;
  apiKey: string;
  loaded: boolean;
  updateSettings: (patch: Partial<AppSettings>) => void;
  setApiKey: (key: string) => void;
  setRememberKey: (remember: boolean) => void;
}

/**
 * Settings live in localStorage. The API key is encrypted with AES-GCM before
 * it reaches sessionStorage / localStorage; the Android APK additionally uses
 * Android Keystore-backed storage when the user opts in to remembering it.
 */
export function useSettings(): SettingsState {
  const [settings, setSettingsState] = useState<AppSettings>({
    ...DEFAULT_SETTINGS,
  });
  const [apiKey, setApiKeyState] = useState("");
  const [loaded, setLoaded] = useState(false);
  const apiKeyRef = useRef("");
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  apiKeyRef.current = apiKey;

  useEffect(() => {
    let active = true;
    void (async () => {
      const stored = loadSettings();
      const raw = await loadApiKeySecure(stored.rememberKey);
      const key = readBoundKey(stored.baseUrl,raw);
      if(active && key && raw===key) await persistApiKey(bindKey(stored.baseUrl,key),stored.rememberKey);
      if (!active) return;
      setSettingsState(stored);
      setApiKeyState(key);
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const setApiKey = useCallback((key: string) => {
    setApiKeyState(key);
    void persistApiKey(bindKey(settingsRef.current.baseUrl,key), settingsRef.current.rememberKey);
  }, []);

  const setRememberKey = useCallback((remember: boolean) => {
    updateSettings({ rememberKey: remember });
    void persistApiKey(bindKey(settingsRef.current.baseUrl,apiKeyRef.current), remember);
  }, [updateSettings]);

  return {
    settings,
    apiKey,
    loaded,
    updateSettings,
    setApiKey,
    setRememberKey,
  };
}
