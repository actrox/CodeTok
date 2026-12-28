"use client";

import { ModelTools } from "@/lib/tokai/ModelTools";
import { useEffect, useMemo, useRef, useState } from "react";
import packageJson from "../package.json";
import { testConnection } from "@/lib/ai/client";
import type { ExportResult } from "@/lib/native-export";
import {
  KIND_LABELS,
  QUESTION_KINDS,
  type GenerationRecord,
} from "@/lib/schema";
import {
  PROVIDER_PRESETS,
  type AppSettings,
} from "@/lib/settings";
import {
  IconCheck,
  IconDatabase,
  IconDownload,
  IconInfo,
  IconRefresh,
  IconShield,
  IconSparkles,
  IconTrash,
  IconUpload,
  IconX,
} from "./icons";

export interface SettingsViewProps {
  settings: AppSettings;
  apiKey: string;
  updateSettings: (patch: Partial<AppSettings>) => void;
  setApiKey: (key: string) => void;
  setRememberKey: (remember: boolean) => void;
  cardsCount: number;
  attemptsCount: number;
  generations: GenerationRecord[];
  onExport: () => Promise<ExportResult>;
  onImportBackupText: (text: string) => void;
  onImportSeed: () => Promise<void>;
  onClearAll: () => void;
}

type TestState =
  | { status: "idle" }
  | { status: "testing" }
  | { status: "ok"; message: string }
  | { status: "error"; message: string };

interface StorageInfo {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(ts: number): string {
  const date = new Date(ts);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const STATUS_TEXT: Record<GenerationRecord["status"], string> = {
  ok: "成功",
  partial: "部分成功",
  failed: "失败",
};

export function SettingsView({
  settings,
  apiKey,
  updateSettings,
  setApiKey,
  setRememberKey,
  cardsCount,
  attemptsCount,
  generations,
  onExport,
  onImportBackupText,
  onImportSeed,
  onClearAll,
}: SettingsViewProps) {
  const [showKey, setShowKey] = useState(false);
  const [testState, setTestState] = useState<TestState>({ status: "idle" });
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [storageMessage, setStorageMessage] = useState("");
  const [seedBusy, setSeedBusy] = useState(false);
  const [dataMessage, setDataMessage] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const testControllerRef = useRef<AbortController | null>(null);

  const recentGenerations = useMemo(
    () => [...generations].sort((a, b) => b.at - a.at).slice(0, 8),
    [generations],
  );

  useEffect(() => {
    return () => {
      testControllerRef.current?.abort();
    };
  }, []);

  async function refreshStorage() {
    try {
      const storageManager = navigator.storage;
      if (!storageManager) {
        setStorage({ usage: null, quota: null, persisted: null });
        return;
      }
      const estimate = storageManager.estimate
        ? await storageManager.estimate()
        : undefined;
      const persisted = storageManager.persisted
        ? await storageManager.persisted()
        : null;
      setStorage({
        usage: estimate?.usage ?? null,
        quota: estimate?.quota ?? null,
        persisted,
      });
    } catch {
      setStorage({ usage: null, quota: null, persisted: null });
    }
  }

  useEffect(() => {
    void refreshStorage();
  }, []);

  async function handleTestConnection() {
    if (testState.status === "testing") return;
    testControllerRef.current?.abort();
    const controller = new AbortController();
    testControllerRef.current = controller;
    setTestState({ status: "testing" });
    try {
      const result = await testConnection({
        baseUrl: settings.baseUrl,
        apiKey,
        model: settings.model,
        signal: controller.signal,
      });
      setTestState({
        status: "ok",
        message: `连接成功 · ${result.latencyMs}ms · ${result.model}`,
      });
    } catch (error) {
      setTestState({
        status: "error",
        message: error instanceof Error ? error.message : "连接失败，请检查配置。",
      });
    }
  }

  async function handlePersist() {
    setStorageMessage("");
    try {
      if (!navigator.storage?.persist) {
        setStorageMessage("当前浏览器不支持持久化存储请求。");
        return;
      }
      const granted = await navigator.storage.persist();
      setStorageMessage(
        granted ? "已授予持久化存储，降低被自动清理的概率。" : "浏览器暂未授予持久化存储。",
      );
      await refreshStorage();
    } catch {
      setStorageMessage("请求持久化存储失败，可以继续定期导出备份。");
    }
  }

  async function handleImportSeed() {
    if (seedBusy) return;
    setSeedBusy(true);
    try {
      await onImportSeed();
    } catch (error) {
      setDataMessage(
        error instanceof Error ? error.message : "导入预置题库失败。",
      );
    } finally {
      setSeedBusy(false);
    }
  }

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setDataMessage("备份文件超过 10 MB，未读取。");
      return;
    }
    try {
      const text = await file.text();
      onImportBackupText(text);
    } catch {
      setDataMessage("读取备份文件失败，请重新选择。");
    }
  }

  async function handleExport() {
    setDataMessage("");
    try {
      const result = await onExport();
      setDataMessage(
        result === "cancelled"
          ? "已取消分享备份。"
          : result === "shared"
            ? "备份已生成，请在系统分享面板中选择保存位置。"
            : "备份已导出。文件中不含 API Key。",
      );
    } catch {
      setDataMessage("导出失败，请检查下载权限或系统分享面板。");
    }
  }

  return (
    <div className="ct-settings-view" data-testid="settings-view">
      <div className="ct-view-heading">
        <div>
          <p className="ct-view-kicker">Settings</p>
          <h1 className="ct-view-title">设置</h1>
        </div>
        <span className="ct-view-badge">
          <IconShield size={16} />
          本地优先
        </span>
      </div>

      <section className="ct-panel" aria-label="AI 供应商">
        <div className="ct-panel-head">
          <h2>AI 供应商</h2>
          <span className="ct-panel-meta">OpenAI-compatible · BYOK</span>
        </div>
        <p className="ct-panel-desc">
          CodeTok 不提供代理服务器，请求从浏览器直达你填写的接口。供应商必须允许浏览器跨域（CORS）和
          Authorization 头；本地 Ollama 通常需要设置 <code>OLLAMA_ORIGINS</code>。
        </p>

        <div className="ct-form-grid">
          <label className="ct-field">
            <span className="ct-field-label">快速填充预设</span>
            <select
              className="ct-input"
              data-testid="settings-preset"
              defaultValue=""
              onChange={(event) => {
                const preset = PROVIDER_PRESETS.find(
                  (item) => item.id === event.target.value,
                );
                event.target.value = "";
                if (!preset) return;
                if(preset.baseUrl!==settings.baseUrl)setApiKey("");
                updateSettings({
                  provider: preset.provider,
                  baseUrl: preset.baseUrl,
                  model: preset.model,
                });
              }}
            >
              <option value="">选择预设…</option>
              {PROVIDER_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>
          <label className="ct-field">
            <span className="ct-field-label">供应商名称（仅用于生成记录）</span>
            <input
              className="ct-input"
              data-testid="settings-provider"
              value={settings.provider}
              maxLength={80}
              placeholder="例如：OpenAI、DeepSeek、Ollama"
              onChange={(event) => updateSettings({ provider: event.target.value })}
            />
          </label>
        </div>

        <div className="ct-form-grid">
          <label className="ct-field">
            <span className="ct-field-label">Base URL</span>
            <input
              className="ct-input"
              data-testid="settings-base-url"
              value={settings.baseUrl}
              maxLength={500}
              spellCheck={false}
              placeholder="https://api.openai.com/v1"
              onChange={(event) => {setApiKey("");updateSettings({ baseUrl: event.target.value })}}
            />
            <span className="ct-field-hint">
              不需要在末尾写 /chat/completions；也可以直接填完整 endpoint。
            </span>
          </label>
          <label className="ct-field">
            <span className="ct-field-label">模型</span>
            <input
              className="ct-input"
              data-testid="settings-model"
              value={settings.model}
              maxLength={200}
              spellCheck={false}
              placeholder="gpt-4o-mini / deepseek-chat / llama3.2"
              onChange={(event) => updateSettings({ model: event.target.value })}
            />
          </label>
        </div>

        <ModelTools key={settings.baseUrl} base={settings.baseUrl} token={apiKey} choose={model=>updateSettings({model})}/>
        <div className="ct-field">
          <label className="ct-field-label" htmlFor="codetok-settings-key">
            API Key
          </label>
          <div className="ct-key-row">
            <input
              id="codetok-settings-key"
              className="ct-input"
              data-testid="settings-api-key"
              type={showKey ? "text" : "password"}
              value={apiKey}
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-…"
              onChange={(event) => setApiKey(event.target.value)}
            />
            <button
              type="button"
              className="ct-btn ct-btn-ghost"
              data-testid="settings-show-key"
              aria-pressed={showKey}
              onClick={() => setShowKey((value) => !value)}
            >
              {showKey ? "隐藏" : "显示"}
            </button>
            <button
              type="button"
              className="ct-btn ct-btn-ghost"
              data-testid="settings-clear-key"
              onClick={() => setApiKey("")}
            >
              清除
            </button>
          </div>
          <label className="ct-checkbox">
            <input
              type="checkbox"
              data-testid="settings-remember"
              checked={settings.rememberKey}
              onChange={(event) => setRememberKey(event.target.checked)}
            />
            <span>
              记住在本机
              <small>
                默认只在 sessionStorage 保存 AES-GCM 密文（不是明文），关闭标签页即失效。勾选后：网页版保存
                localStorage 密文；Android APK 写入 Android Keystore 加密存储。公共设备不要勾选。Key
                不会进入数据库、导出文件或日志。
              </small>
            </span>
          </label>
        </div>

        <label className="ct-checkbox">
          <input
            type="checkbox"
            data-testid="settings-json-mode"
            checked={settings.jsonMode}
            onChange={(event) => updateSettings({ jsonMode: event.target.checked })}
          />
          <span>
            使用 JSON 模式
            <small>
              请求会带上 response_format: {"{ type: \"json_object\" }"}。若供应商返回 400，CodeTok
              会自动去掉该字段再试一次。
            </small>
          </span>
        </label>

        <div className="ct-test-row">
          <button
            type="button"
            className="ct-btn ct-btn-primary"
            data-testid="settings-test"
            onClick={() => void handleTestConnection()}
            disabled={testState.status === "testing"}
          >
            <IconSparkles />
            {testState.status === "testing" ? "测试中…" : "测试连接"}
          </button>
          <span className="ct-field-hint">
            会发送一条很小的请求，可能产生少量费用；不读取你的题库内容。
          </span>
        </div>
        {testState.status === "ok" ? (
          <p className="ct-test-result is-ok" role="status" data-testid="settings-test-result">
            <IconCheck />
            {testState.message}
          </p>
        ) : null}
        {testState.status === "error" ? (
          <p className="ct-test-result is-error" role="alert" data-testid="settings-test-result">
            <IconX />
            {testState.message}
          </p>
        ) : null}
      </section>

      <section className="ct-panel" aria-label="学习设置">
        <div className="ct-panel-head">
          <h2>学习</h2>
          <span className="ct-panel-meta">修改后立即生效</span>
        </div>
        <div className="ct-form-grid ct-form-grid-3">
          <label className="ct-field">
            <span className="ct-field-label">每日新卡上限</span>
            <input
              type="number"
              className="ct-input"
              data-testid="settings-daily-new-limit"
              min={0}
              max={200}
              value={settings.dailyNewLimit}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value)) {
                  updateSettings({
                    dailyNewLimit: Math.max(0, Math.min(200, Math.round(value))),
                  });
                }
              }}
            />
            <span className="ct-field-hint">默认 20；0 表示暂不引入新卡。</span>
          </label>
          <label className="ct-field">
            <span className="ct-field-label">默认题型</span>
            <select
              className="ct-input"
              data-testid="settings-default-kind"
              value={settings.defaultKind}
              onChange={(event) =>
                updateSettings({
                  defaultKind: event.target.value as AppSettings["defaultKind"],
                })
              }
            >
              <option value="mixed">混合（mixed）</option>
              {QUESTION_KINDS.map((item) => (
                <option key={item} value={item}>
                  {KIND_LABELS[item]}
                </option>
              ))}
            </select>
            <span className="ct-field-hint">打开生成表单时的默认题型。</span>
          </label>
          <label className="ct-field">
            <span className="ct-field-label">跳过冷却（分钟）</span>
            <input
              type="number"
              className="ct-input"
              data-testid="settings-skip-cooldown"
              min={0}
              max={1440}
              value={settings.skipCooldownMin}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value)) {
                  updateSettings({
                    skipCooldownMin: Math.max(0, Math.min(1440, Math.round(value))),
                  });
                }
              }}
            />
            <span className="ct-field-hint">跳过只更新 lastShownAt，不改排期；0 表示不冷却。</span>
          </label>
        </div>
      </section>

      <section className="ct-panel" aria-label="最近生成记录">
        <div className="ct-panel-head">
          <h2>最近生成</h2>
          <span className="ct-panel-meta">每次 AI 请求一条记录（含失败）</span>
        </div>
        {recentGenerations.length === 0 ? (
          <p className="ct-panel-empty">还没有 AI 生成记录。</p>
        ) : (
          <ul className="ct-generation-list" data-testid="settings-generations">
            {recentGenerations.map((record) => (
              <li key={record.id} className={`ct-generation-record status-${record.status}`}>
                <div className="ct-generation-top">
                  <span className={`ct-status-badge status-${record.status}`}>
                    {STATUS_TEXT[record.status]}
                  </span>
                  <span className="ct-generation-model">
                    {record.provider} · {record.model}
                  </span>
                  <time dateTime={new Date(record.at).toISOString()}>
                    {formatDateTime(record.at)}
                  </time>
                </div>
                <p className="ct-generation-params">
                  {record.params.language} · {record.params.difficulty} 星 ·{" "}
                  {record.params.count} 张 · {record.params.kind}
                  {record.params.topic ? ` · ${record.params.topic}` : ""}
                </p>
                <p className="ct-generation-meta">
                  入库 {record.cardIds.length} 张
                  {record.tokens
                    ? ` · tokens 输入 ${record.tokens.input ?? "—"} / 输出 ${
                        record.tokens.output ?? "—"
                      }`
                    : ""}
                  {record.error ? ` · ${record.error}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ct-panel" aria-label="数据">
        <div className="ct-panel-head">
          <h2>数据</h2>
          <span className="ct-panel-meta">只保存在当前浏览器</span>
        </div>
        <dl className="ct-data-summary">
          <div>
            <dt>卡片</dt>
            <dd>{cardsCount}</dd>
          </div>
          <div>
            <dt>作答记录</dt>
            <dd>{attemptsCount}</dd>
          </div>
          <div>
            <dt>生成记录</dt>
            <dd>{generations.length}</dd>
          </div>
          <div>
            <dt>存储占用</dt>
            <dd>
              {formatBytes(storage?.usage ?? null)}
              {storage?.quota ? ` / ${formatBytes(storage.quota)}` : ""}
            </dd>
          </div>
        </dl>
        {storage ? (
          <p className="ct-storage-note" data-testid="settings-storage">
            <IconDatabase />
            持久化存储：
            {storage.persisted === null
              ? "浏览器不支持状态查询"
              : storage.persisted
                ? "已授予"
                : "未授予"}
            <button
              type="button"
              className="ct-inline-link"
              data-testid="settings-persist"
              onClick={() => void handlePersist()}
            >
              请求持久化
            </button>
            <button
              type="button"
              className="ct-inline-link"
              onClick={() => void refreshStorage()}
            >
              刷新
            </button>
          </p>
        ) : (
          <p className="ct-storage-note">
            <IconDatabase />
            正在读取存储信息…
          </p>
        )}
        {storageMessage ? <p className="ct-data-message">{storageMessage}</p> : null}
        {dataMessage ? <p className="ct-data-message">{dataMessage}</p> : null}

        <div className="ct-data-actions">
          <button
            type="button"
            className="ct-btn ct-btn-primary"
            data-testid="settings-export"
            onClick={() => void handleExport()}
          >
            <IconDownload />
            导出备份
          </button>
          <button
            type="button"
            className="ct-btn ct-btn-ghost"
            data-testid="settings-import-button"
            onClick={() => fileInputRef.current?.click()}
          >
            <IconUpload />
            导入备份
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="ct-visually-hidden"
            data-testid="settings-import-file"
            onChange={(event) => void handleFile(event)}
          />
          <button
            type="button"
            className="ct-btn ct-btn-ghost"
            data-testid="settings-import-seed"
            onClick={() => void handleImportSeed()}
            disabled={seedBusy}
          >
            <IconRefresh />
            {seedBusy ? "导入中…" : "导入预置题库"}
          </button>
          <button
            type="button"
            className="ct-btn ct-btn-danger"
            data-testid="settings-clear"
            onClick={onClearAll}
          >
            <IconTrash />
            清空全部数据
          </button>
        </div>
        <p className="ct-panel-desc">
          备份包含卡片、作答记录与生成记录，不包含 API Key、设置里的供应商密钥，也不包含 AI
          配置。导入采用合并方式，不会覆盖现有数据；损坏条目会被跳过并计数。
        </p>
      </section>

      <section className="ct-panel" aria-label="关于 CodeTok">
        <div className="ct-panel-head">
          <h2>关于</h2>
          <span className="ct-panel-meta">v{packageJson.version} · 静态 Web / PWA</span>
        </div>
        <p className="ct-panel-desc">
          CodeTok 是“像刷短视频一样刷代码理解题”的纯静态应用：无后端、无登录、无遥测。所有卡片和学习记录保存在当前浏览器的
          IndexedDB；AI 请求只发往你在设置里配置的 endpoint。
        </p>
        <ul className="ct-about-list">
          <li>
            <IconShield size={16} />
            API Key 默认只在 sessionStorage 保存密文；主动勾选后网页版保存 localStorage 密文、Android APK
            写入 Android Keystore；不导出、不写日志。
          </li>
          <li>
            <IconInfo size={16} />
            预置题库经过结构校验；可运行语言的输出会用实际运行时验证。AI 生成题仍可能有错误，请把它当辅助练习，而不是权威。
          </li>
          <li>
            <IconInfo size={16} />
            支持键盘：↑ / ↓ 切题，1–4 选答案，空格展开或收起解析。
          </li>
        </ul>
      </section>
    </div>
  );
}
