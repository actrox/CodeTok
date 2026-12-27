"use client";

import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useLiveQuery } from "dexie-react-hooks";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { isAiConfigured } from "@/lib/ai/client";
import type { GenerateOutcome } from "@/lib/ai/generate";
import { exportBackup, importBackup } from "@/lib/data/backup";
import { clearAllData } from "@/lib/data/clear";
import {
  ensureSeedImported,
  importSeedFromUrl,
  markSeedImported,
} from "@/lib/data/seed";
import { db } from "@/lib/db";
import { newId } from "@/lib/ids";
import {
  buildQueue,
  countNewIntroducedToday,
  type FeedFilter,
} from "@/lib/learning/queue";
import { formatInterval, reviewCard } from "@/lib/learning/fsrs";
import { exportBackupFile, type ExportResult } from "@/lib/native-export";
import { assetPath } from "@/lib/paths";
import {
  LANGUAGE_LABELS,
  RATING_LABELS,
  type CodeCard,
  type Language,
  type RatingValue,
} from "@/lib/schema";
import type { SessionMap } from "@/lib/session";
import { computeStats } from "@/lib/stats";
import { useSettings } from "@/lib/useSettings";
import { ConfirmDialog } from "./ConfirmDialog";
import { EditCardSheet } from "./EditCardSheet";
import { FeedDeck, type FeedDeckHandle } from "./FeedDeck";
import { FeedEnd } from "./FeedEnd";
import { FilterSheet } from "./FilterSheet";
import { GenerateSheet } from "./GenerateSheet";
import { LibraryView } from "./LibraryView";
import { SettingsView } from "./SettingsView";
import { StatsView } from "./StatsView";
import {
  IconCards,
  IconCheck,
  IconFilter,
  IconLibrary,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconSparkles,
  IconStats,
  IconX,
  LogoMark,
} from "./icons";

type View = "feed" | "library" | "stats" | "settings";
type ToastKind = "info" | "success" | "error";

interface ToastState {
  id: number;
  message: string;
  kind: ToastKind;
  duration: number;
}

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

const NAV_ITEMS: {
  view: View;
  label: string;
  testId: string;
  icon: ComponentType<{ size?: number }>;
}[] = [
  { view: "feed", label: "刷题", testId: "nav-feed", icon: IconCards },
  { view: "library", label: "卡库", testId: "nav-library", icon: IconLibrary },
  { view: "stats", label: "统计", testId: "nav-stats", icon: IconStats },
  { view: "settings", label: "设置", testId: "nav-settings", icon: IconSettings },
];

function BootScreen() {
  return (
    <div className="ct-boot" data-testid="boot-loading">
      <div className="ct-boot-logo">
        <LogoMark size={52} />
      </div>
      <h1>CodeTok</h1>
      <p>正在准备本地题库…</p>
      <div className="ct-spinner" aria-hidden="true" />
    </div>
  );
}

export function CodeTokApp() {
  const settingsState = useSettings();
  const {
    settings,
    apiKey,
    loaded: settingsLoaded,
    updateSettings,
    setApiKey,
    setRememberKey,
  } = settingsState;

  const snapshot = useLiveQuery(
    async () => {
      const [cards, attempts, generations] = await Promise.all([
        db.cards.toArray(),
        db.attempts.toArray(),
        db.generations.toArray(),
      ]);
      return { cards, attempts, generations };
    },
    [],
    undefined,
  );
  const cards = snapshot?.cards ?? [];
  const attempts = snapshot?.attempts ?? [];
  const generations = snapshot?.generations ?? [];
  const dataReady = snapshot !== undefined;

  const [view, setView] = useState<View>("feed");
  const [filter, setFilter] = useState<FeedFilter>({
    language: "all",
    topic: "all",
  });
  const [queue, setQueue] = useState<CodeCard[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [deckKey, setDeckKey] = useState(0);
  const [queueVersion, setQueueVersion] = useState(0);
  const [queueReady, setQueueReady] = useState(false);
  const [session, setSession] = useState<SessionMap>({});
  const [ratingBusyCardId, setRatingBusyCardId] = useState<string | null>(null);
  const [boot, setBoot] = useState<"loading" | "ready">("loading");
  const [seedError, setSeedError] = useState<string | null>(null);
  const [seedImporting, setSeedImporting] = useState(false);
  const [aiHintDismissed, setAiHintDismissed] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CodeCard | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const sessionRef = useRef<SessionMap>({});
  const ratedIdsRef = useRef<Set<string>>(new Set());
  const shownAtRef = useRef<Map<string, number>>(new Map());
  const activeIndexRef = useRef(0);
  const ratingInFlightRef = useRef(false);
  const deckRef = useRef<FeedDeckHandle>(null);
  const queueLoadIdRef = useRef(0);
  const seedImportingRef = useRef(false);

  const aiConfigured = isAiConfigured(
    settings.baseUrl,
    apiKey,
    settings.model,
  );
  const filterActive = filter.language !== "all" || filter.topic !== "all";
  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (filter.language !== "all") parts.push(LANGUAGE_LABELS[filter.language]);
    if (filter.topic !== "all") parts.push(filter.topic);
    return parts.length > 0 ? parts.join(" · ") : "全部题目";
  }, [filter]);

  const endStats = useMemo(
    () =>
      computeStats(cards, attempts, Date.now(), settings.dailyNewLimit).today,
    [cards, attempts, settings.dailyNewLimit],
  );

  function showToast(
    message: string,
    kind: ToastKind = "info",
    duration = 3500,
  ) {
    setToast({ id: Date.now(), message, kind, duration });
  }

  function refreshQueue() {
    setQueueVersion((value) => value + 1);
  }

  function updateSessionEntry(
    cardId: string,
    patch: Partial<SessionMap[string]>,
  ) {
    const current = sessionRef.current[cardId] ?? {};
    const next = {
      ...sessionRef.current,
      [cardId]: { ...current, ...patch },
    };
    sessionRef.current = next;
    setSession(next);
  }

  /* ---------------------------------------------------------------- */
  /* Boot / seed                                                      */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!settingsLoaded) return;
    let active = true;
    void (async () => {
      try {
        const result = await ensureSeedImported();
        if (!active) return;
        setSeedError(null);
        if (result && result.added > 0) {
          showToast(`已导入 ${result.added} 张预置题`, "success", 4000);
        }
        if (result && result.invalid > 0) {
          showToast(
            `预置题库中有 ${result.invalid} 张未通过校验，已跳过`,
            "info",
            4500,
          );
        }
      } catch (error) {
        if (!active) return;
        const message =
          error instanceof Error ? error.message : "预置题库加载失败。";
        setSeedError(message);
        showToast(message, "error", 5000);
      } finally {
        if (active) setBoot("ready");
      }
      try {
        if (typeof navigator !== "undefined" && navigator.storage?.persist) {
          await navigator.storage.persist();
        }
      } catch {
        // Persistence is best-effort.
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsLoaded]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) =>
        current && current.id === toast.id ? null : current,
      );
    }, toast.duration);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (Capacitor.isNativePlatform()) return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const register = () => {
      navigator.serviceWorker
        .register(assetPath("/sw.js"))
        .catch(() => undefined);
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  /* ---------------------------------------------------------------- */
  /* Queue                                                            */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!settingsLoaded || boot !== "ready") return;
    const loadId = ++queueLoadIdRef.current;
    let active = true;
    void (async () => {
      try {
        const [allCards, allAttempts] = await Promise.all([
          db.cards.toArray(),
          db.attempts.toArray(),
        ]);
        if (!active || loadId !== queueLoadIdRef.current) return;
        const now = Date.now();
        const introduced = countNewIntroducedToday(allAttempts, now);
        const result = buildQueue({
          cards: allCards,
          filter,
          now,
          newIntroducedToday: introduced,
          dailyNewLimit: settings.dailyNewLimit,
          skipCooldownMs: settings.skipCooldownMin * 60_000,
        });
        setQueue(result.queue);
        setActiveIndex(0);
        activeIndexRef.current = 0;
        setDeckKey((value) => value + 1);
        setSession({});
        sessionRef.current = {};
        ratedIdsRef.current = new Set();
        shownAtRef.current = new Map();
        setRatingBusyCardId(null);
        ratingInFlightRef.current = false;
        setQueueReady(true);
      } catch {
        if (!active || loadId !== queueLoadIdRef.current) return;
        setQueue([]);
        setQueueReady(true);
        showToast("读取本地题库失败，请刷新页面重试。", "error", 5000);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settingsLoaded,
    boot,
    filter.language,
    filter.topic,
    settings.dailyNewLimit,
    settings.skipCooldownMin,
    queueVersion,
  ]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    if (view !== "feed") return;
    const current = queue[activeIndex];
    if (current && !shownAtRef.current.has(current.id)) {
      shownAtRef.current.set(current.id, Date.now());
    }
  }, [view, queue, activeIndex]);

  /* ---------------------------------------------------------------- */
  /* Feed handlers                                                    */
  /* ---------------------------------------------------------------- */

  const savingAnswers = useRef(new Set<string>());

  async function handleSelect(cardId: string, index: number) {
    if (ratedIdsRef.current.has(cardId)) return;
    const existing = sessionRef.current[cardId];
    if (existing?.selected !== undefined) return;
    if (!shownAtRef.current.has(cardId)) {
      shownAtRef.current.set(cardId, Date.now());
    }
    // 先落库再揭晓答案，快速滑走也保留首答。评分只更新同一行。
    if (savingAnswers.current.has(cardId)) return;
    savingAnswers.current.add(cardId);
    const attemptId = newId();
    const at = Date.now();
    try {
      await db.transaction("rw", db.cards, db.attempts, async () => {
        const card = await db.cards.get(cardId);
        if (!card) throw new Error("题目不存在");
        await db.attempts.add({
          id: attemptId, cardId, at, selectedIndex: index,
          correct: index === card.answerIndex, rating: null,
          wasNew: card.srs.state === 0,
          elapsedMs: Math.max(0, at - (shownAtRef.current.get(cardId) ?? at)),
        });
      });
      updateSessionEntry(cardId, { attemptId, selected: index, skipped: false });
    } catch {
      showToast("未能保存答案，请检查存储空间后重新选择。", "error");
    } finally {
      savingAnswers.current.delete(cardId);
    }
  }

  function handleToggleExplanation(cardId: string) {
    const existing = sessionRef.current[cardId];
    if (existing?.selected === undefined) return;
    updateSessionEntry(cardId, {
      explanationOpen: !existing.explanationOpen,
    });
  }

  async function handleRate(cardId: string, rating: RatingValue) {
    if (ratingInFlightRef.current) return;
    const entry = sessionRef.current[cardId];
    if (
      !entry ||
      entry.selected === undefined ||
      entry.rating !== undefined ||
      ratedIdsRef.current.has(cardId)
    ) {
      return;
    }
    ratingInFlightRef.current = true;
    setRatingBusyCardId(cardId);
    try {
      const result = await db.transaction(
        "rw",
        db.cards,
        db.attempts,
        async () => {
          const current = await db.cards.get(cardId);
          if (!current) throw new Error("这张卡片已经被删除。");
          if (!entry.attemptId || !(await db.attempts.update(entry.attemptId, { rating }))) {
            throw new Error("找不到本次作答，请重新答题。");
          }
          const now = Date.now();
          const next = reviewCard(current.due, current.srs, rating, now);
          await db.cards.update(cardId, { due: next.due, srs: next.srs });
          return { next, now };
        },
      );
      ratedIdsRef.current.add(cardId);
      updateSessionEntry(cardId, { rating });
      setQueue((previous) =>
        previous.map((card) =>
          card.id === cardId
            ? { ...card, due: result.next.due, srs: result.next.srs }
            : card,
        ),
      );
      showToast(
        `已记录：${RATING_LABELS[rating]} · 下次 ${formatInterval(
          result.next.due - result.now,
        )}`,
        "success",
      );
      const index = queue.findIndex((card) => card.id === cardId);
      if (index >= 0) deckRef.current?.scrollToIndex(index + 1);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "保存作答记录失败，请重试。",
        "error",
      );
    } finally {
      ratingInFlightRef.current = false;
      setRatingBusyCardId(null);
    }
  }

  function handleNext(cardId: string) {
    const index = queue.findIndex((card) => card.id === cardId);
    if (index >= 0) deckRef.current?.scrollToIndex(index + 1);
  }

  function handleSkip(cardId: string) {
    const index = queue.findIndex((card) => card.id === cardId);
    if (index >= 0) deckRef.current?.scrollToIndex(index + 1);
  }

  function handleActiveIndexChange(next: number) {
    const previous = activeIndexRef.current;
    if (next === previous) return;
    activeIndexRef.current = next;
    setActiveIndex(next);

    if (next > previous) {
      const skipped = queue
        .slice(previous, next)
        .filter((card) => !ratedIdsRef.current.has(card.id));
      if (skipped.length > 0) {
        const now = Date.now();
        setSession((previousSession) => {
          const nextSession = { ...previousSession };
          for (const card of skipped) {
            nextSession[card.id] = {
              ...nextSession[card.id],
              skipped: true,
            };
          }
          sessionRef.current = nextSession;
          return nextSession;
        });
        void db
          .transaction("rw", db.cards, async () => {
            for (const card of skipped) {
              await db.cards.update(card.id, { lastShownAt: now });
            }
          })
          .catch(() => undefined);
      }
    }
  }

  async function toggleBooleanField(
    cardId: string,
    field: "starred" | "flagged",
  ) {
    try {
      const current = await db.cards.get(cardId);
      if (!current) return;
      const value = !current[field];
      const update =
        field === "starred" ? { starred: value } : { flagged: value };
      await db.cards.update(cardId, update);
      setQueue((previous) =>
        previous.map((card) =>
          card.id === cardId ? { ...card, ...update } : card,
        ),
      );
      showToast(
        field === "starred"
          ? value
            ? "已收藏"
            : "已取消收藏"
          : value
            ? "已标记这题有问题"
            : "已取消问题标记",
        "info",
      );
    } catch {
      showToast("更新卡片失败，请重试。", "error");
    }
  }

  /* ---------------------------------------------------------------- */
  /* Library / settings handlers                                      */
  /* ---------------------------------------------------------------- */

  async function handleToggleSuspend(cardId: string) {
    try {
      const current = await db.cards.get(cardId);
      if (!current) return;
      const suspended = !current.suspended;
      await db.cards.update(cardId, { suspended });
      refreshQueue();
      showToast(
        suspended ? "已暂停，不再进入队列" : "已恢复，重新进入队列",
        "info",
      );
    } catch {
      showToast("更新卡片失败，请重试。", "error");
    }
  }

  function handleDeleteCard(card: CodeCard) {
    const question =
      card.question.length > 80
        ? `${card.question.slice(0, 80)}…`
        : card.question;
    setConfirm({
      title: "删除这张卡片？",
      message: `“${question}”及其作答记录会从本机删除，不能恢复。`,
      confirmLabel: "删除",
      danger: true,
      onConfirm: async () => {
        await db.transaction("rw", db.cards, db.attempts, async () => {
          await db.cards.delete(card.id);
          await db.attempts.where("cardId").equals(card.id).delete();
        });
        refreshQueue();
        showToast("已删除卡片", "success");
      },
    });
  }

  function handleEditCard(card: CodeCard) {
    setEditingCard(card);
  }

  function handleSavedCard() {
    setEditingCard(null);
    refreshQueue();
    showToast("已保存修改", "success");
  }

  async function handleExport(): Promise<ExportResult> {
    const backup = await exportBackup();
    return exportBackupFile(backup);
  }

  function handleImportBackupText(text: string) {
    setConfirm({
      title: "导入备份？",
      message:
        "将把备份合并到现有题库与记录中，不会覆盖现有数据。损坏条目会跳过并计数。",
      confirmLabel: "合并导入",
      onConfirm: async () => {
        const result = await importBackup(text);
        refreshQueue();
        showToast(
          `导入完成：卡片 +${result.cardsAdded}（跳过重复 ${result.cardsSkipped}，无效 ${result.invalidCards}）；作答 +${result.attemptsAdded}（跳过重复 ${result.attemptsSkipped}，无效 ${result.invalidAttempts}）；生成记录 +${result.generationsAdded}（跳过重复 ${result.generationsSkipped}，无效 ${result.invalidGenerations}）`,
          "success",
          9000,
        );
      },
    });
  }

  async function handleImportSeed() {
    if (seedImportingRef.current) return;
    seedImportingRef.current = true;
    setSeedImporting(true);
    try {
      const result = await importSeedFromUrl();
      await markSeedImported();
      setSeedError(null);
      refreshQueue();
      const invalid = result.invalid > 0 ? `，无效 ${result.invalid} 张` : "";
      showToast(
        result.added > 0
          ? `预置题库：新增 ${result.added} 张，跳过重复 ${result.skippedDuplicates} 张${invalid}`
          : `预置题库已是最新：跳过重复 ${result.skippedDuplicates} 张${invalid}`,
        "success",
        5000,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "导入预置题库失败。";
      setSeedError(message);
      showToast(message, "error", 5000);
    } finally {
      seedImportingRef.current = false;
      setSeedImporting(false);
    }
  }

  function handleClearAll() {
    setConfirm({
      title: "清空全部本地数据？",
      message: `将删除 ${cards.length} 张卡片、${attempts.length} 条作答记录和 ${generations.length} 条生成记录，且不可恢复。API Key 与设置不会被删除。建议先导出备份。`,
      confirmLabel: "确认清空",
      danger: true,
      onConfirm: async () => {
        await clearAllData();
        setFilter({ language: "all", topic: "all" });
        refreshQueue();
        showToast("已清空本地题库与学习记录。", "success");
      },
    });
  }

  async function handleConfirm() {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await confirm.onConfirm();
      setConfirm(null);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "操作失败，请重试。",
        "error",
        6000,
      );
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  function handleGenerated(outcome: GenerateOutcome) {
    const { language, topic } = outcome.record.params;
    setFilter({ language, topic: topic ? topic : "all" });
    setQueueVersion((value) => value + 1);
  }

  /* ---------------------------------------------------------------- */
  /* Keyboard shortcuts                                               */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (view !== "feed") return;
    if (generateOpen || filterOpen || editingCard || confirm) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        deckRef.current?.scrollToIndex(
          Math.min(activeIndex + 1, queue.length),
        );
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        deckRef.current?.scrollToIndex(Math.max(activeIndex - 1, 0));
        return;
      }

      const current = queue[activeIndex];
      if (!current) return;

      if (event.key >= "1" && event.key <= "4") {
        if (!document.querySelector('[data-testid="feed-card"] .feed-options')) return;
        const index = Number(event.key) - 1;
        if (sessionRef.current[current.id]?.selected === undefined) {
          event.preventDefault();
          handleSelect(current.id, index);
        }
        return;
      }
      if (event.key === " " || event.code === "Space") {
        if (tag === "button" || tag === "a") return;
        if (sessionRef.current[current.id]?.selected !== undefined) {
          event.preventDefault();
          handleToggleExplanation(current.id);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, generateOpen, filterOpen, editingCard, confirm, queue, activeIndex]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapacitorApp.addListener("backButton", () => {
      if (confirm) {
        if (!confirmBusy) setConfirm(null);
        return;
      }
      if (editingCard) {
        setEditingCard(null);
        return;
      }
      if (generateOpen || filterOpen) {
        // Click the sheet's own close button so GenerateSheet can abort an
        // in-flight request through its normal close handler.
        document
          .querySelector<HTMLButtonElement>(
            '.ct-sheet .ct-sheet-head button[aria-label="关闭面板"]',
          )
          ?.click();
        return;
      }
      if (view !== "feed") {
        setView("feed");
        return;
      }
      void CapacitorApp.exitApp();
    });
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, [view, confirm, confirmBusy, editingCard, generateOpen, filterOpen]);

  /* ---------------------------------------------------------------- */
  /* Render                                                           */
  /* ---------------------------------------------------------------- */

  const booting =
    !settingsLoaded || boot !== "ready" || !dataReady || !queueReady;
  if (booting) return <BootScreen />;

  return (
    <div className="ct-shell">
      <div className="ct-ambient" aria-hidden="true" />
      <div className="ct-app" data-view={view}>
        <header className="ct-topbar">
          <button
            type="button"
            className="ct-brand"
            aria-label="CodeTok 首页"
            onClick={() => setView("feed")}
          >
            <LogoMark size={30} />
            <span>CodeTok</span>
          </button>
          <div className="ct-topbar-actions">
            {view === "feed" ? (
              <button
                type="button"
                className={`ct-filter-btn${filterActive ? " is-active" : ""}`}
                data-testid="open-filter"
                aria-label={`筛选题目，当前：${filterSummary}`}
                title={`筛选题目：${filterSummary}`}
                onClick={() => setFilterOpen(true)}
              >
                <IconFilter />
                <span className="ct-filter-label">{filterSummary}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="ct-generate-btn"
              data-testid="open-generate"
              onClick={() => setGenerateOpen(true)}
            >
              <IconPlus />
              <span>生成</span>
            </button>
            <button
              type="button"
              className="ct-icon-btn"
              data-testid="open-settings"
              aria-label="打开设置"
              onClick={() => setView("settings")}
            >
              <IconSettings />
            </button>
          </div>
        </header>

        <main className="ct-main">
          <section
            className="ct-view ct-feed-view"
            data-active={view === "feed" ? "true" : "false"}
            aria-hidden={view !== "feed"}
          >
            <div className="ct-feed-view-inner">
              {seedError ? (
                <div className="ct-banner ct-banner-error" role="alert">
                  <div className="ct-banner-copy">
                    <strong>预置题库没有加载成功</strong>
                    <p>{seedError}</p>
                  </div>
                  <button
                    type="button"
                    className="ct-btn ct-btn-ghost"
                    data-testid="seed-retry"
                    onClick={() => void handleImportSeed()}
                    disabled={seedImporting}
                  >
                    <IconRefresh />
                    {seedImporting ? "重试中…" : "重试导入"}
                  </button>
                </div>
              ) : null}

              {!aiConfigured && !aiHintDismissed ? (
                <div className="ct-banner ct-banner-ai">
                  <IconSparkles />
                  <div className="ct-banner-copy">
                    <strong>正在使用预置题库</strong>
                    <p>配置 AI 后，可以按语言和主题生成新题。</p>
                  </div>
                  <button
                    type="button"
                    className="ct-btn ct-btn-ghost"
                    data-testid="ai-hint-configure"
                    onClick={() => setView("settings")}
                  >
                    配置 AI
                  </button>
                  <button
                    type="button"
                    className="ct-icon-btn"
                    aria-label="关闭 AI 提示"
                    onClick={() => setAiHintDismissed(true)}
                  >
                    <IconX />
                  </button>
                </div>
              ) : null}

              {filterActive ? (
                <div className="ct-active-filter">
                  <span>当前筛选：{filterSummary}</span>
                  <button
                    type="button"
                    className="ct-inline-link"
                    onClick={() =>
                      setFilter({ language: "all", topic: "all" })
                    }
                  >
                    清除筛选
                  </button>
                </div>
              ) : null}

              <FeedDeck
                key={deckKey}
                ref={deckRef}
                visible={view === "feed"}
                queue={queue}
                activeIndex={activeIndex}
                session={session}
                ratingBusyCardId={ratingBusyCardId}
                onActiveIndexChange={handleActiveIndexChange}
                onSelect={handleSelect}
                onRate={(cardId, rating) => void handleRate(cardId, rating)}
                onToggleExplanation={handleToggleExplanation}
                onSkip={handleSkip}
                onNext={handleNext}
                onToggleStar={(cardId) =>
                  void toggleBooleanField(cardId, "starred")
                }
                onToggleFlag={(cardId) =>
                  void toggleBooleanField(cardId, "flagged")
                }
                endContent={
                  <FeedEnd
                    hasAnyCards={cards.length > 0}
                    queueSize={queue.length}
                    today={endStats}
                    aiConfigured={aiConfigured}
                    onGenerate={() => setGenerateOpen(true)}
                    onRefresh={refreshQueue}
                    onOpenSettings={() => setView("settings")}
                    onOpenLibrary={() => setView("library")}
                    onImportSeed={() => void handleImportSeed()}
                    importingSeed={seedImporting}
                  />
                }
              />
            </div>
          </section>

          <section
            className="ct-view ct-scroll-view"
            data-active={view === "library" ? "true" : "false"}
            aria-hidden={view !== "library"}
          >
            <LibraryView
              cards={cards}
              attempts={attempts}
              onEdit={handleEditCard}
              onDelete={handleDeleteCard}
              onToggleStar={(cardId) =>
                void toggleBooleanField(cardId, "starred")
              }
              onToggleSuspend={(cardId) => void handleToggleSuspend(cardId)}
            />
          </section>

          <section
            className="ct-view ct-scroll-view"
            data-active={view === "stats" ? "true" : "false"}
            aria-hidden={view !== "stats"}
          >
            <StatsView
              cards={cards}
              attempts={attempts}
              dailyNewLimit={settings.dailyNewLimit}
            />
          </section>

          <section
            className="ct-view ct-scroll-view"
            data-active={view === "settings" ? "true" : "false"}
            aria-hidden={view !== "settings"}
          >
            <SettingsView
              settings={settings}
              apiKey={apiKey}
              updateSettings={updateSettings}
              setApiKey={setApiKey}
              setRememberKey={setRememberKey}
              cardsCount={cards.length}
              attemptsCount={attempts.length}
              generations={generations}
              onExport={handleExport}
              onImportBackupText={handleImportBackupText}
              onImportSeed={handleImportSeed}
              onClearAll={handleClearAll}
            />
          </section>
        </main>

        <nav className="ct-bottom-nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.view;
            return (
              <button
                key={item.view}
                type="button"
                className={`ct-nav-btn${active ? " is-active" : ""}`}
                data-testid={item.testId}
                aria-current={active ? "page" : undefined}
                onClick={() => setView(item.view)}
              >
                <Icon size={22} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <FilterSheet
        open={filterOpen}
        filter={filter}
        cards={cards}
        onApply={setFilter}
        onClose={() => setFilterOpen(false)}
      />

      <GenerateSheet
        open={generateOpen}
        settings={settings}
        apiKey={apiKey}
        cards={cards}
        onClose={() => setGenerateOpen(false)}
        onGenerated={handleGenerated}
        onStartFeed={() => setView("feed")}
        onOpenSettings={() => setView("settings")}
      />

      <EditCardSheet
        open={editingCard !== null}
        card={editingCard}
        onClose={() => setEditingCard(null)}
        onSaved={handleSavedCard}
      />

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel}
        danger={confirm?.danger}
        busy={confirmBusy}
        onConfirm={() => void handleConfirm()}
        onCancel={() => {
          if (!confirmBusy) setConfirm(null);
        }}
      />

      {toast ? (
        <div
          className={`ct-toast is-${toast.kind}`}
          role={toast.kind === "error" ? "alert" : "status"}
          data-testid="toast"
        >
          <span className="ct-toast-icon" aria-hidden="true">
            {toast.kind === "error" ? <IconX /> : <IconCheck />}
          </span>
          <span className="ct-toast-text">{toast.message}</span>
          <button
            type="button"
            className="ct-toast-close"
            aria-label="关闭提示"
            onClick={() => setToast(null)}
          >
            <IconX />
          </button>
        </div>
      ) : null}
    </div>
  );
}
