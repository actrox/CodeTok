"use client";

import type { TodayStats } from "@/lib/stats";
import { accuracyLabel } from "@/lib/stats";
import {
  IconCards,
  IconCheck,
  IconLibrary,
  IconRefresh,
  IconSettings,
  IconSparkles,
} from "./icons";

export interface FeedEndProps {
  hasAnyCards: boolean;
  queueSize: number;
  today: TodayStats;
  aiConfigured: boolean;
  onGenerate: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onOpenLibrary: () => void;
  onImportSeed?: () => void;
  importingSeed?: boolean;
}

export function FeedEnd({
  hasAnyCards,
  queueSize,
  today,
  aiConfigured,
  onGenerate,
  onRefresh,
  onOpenSettings,
  onOpenLibrary,
  onImportSeed,
  importingSeed,
}: FeedEndProps) {
  if (!hasAnyCards) {
    return (
      <div className="feed-end" data-testid="queue-end">
        <div className="feed-end-icon" aria-hidden="true">
          <IconCards size={34} />
        </div>
        <p className="feed-end-kicker">本地题库为空</p>
        <h2 className="feed-end-title">还没有题目</h2>
        <p className="feed-end-copy">
          首次启动会自动导入预置题库。如果导入失败，可以重试；也可以配置自己的
          AI 接口，现场生成一组新题。
        </p>
        <div className="feed-end-actions">
          {onImportSeed ? (
            <button
              type="button"
              className="ct-btn ct-btn-primary"
              data-testid="end-import-seed"
              onClick={onImportSeed}
              disabled={importingSeed}
            >
              <IconRefresh />
              {importingSeed ? "导入中…" : "导入预置题库"}
            </button>
          ) : null}
          <button
            type="button"
            className="ct-btn ct-btn-ghost"
            data-testid="end-settings"
            onClick={onOpenSettings}
          >
            <IconSettings />
            打开设置
          </button>
        </div>
      </div>
    );
  }

  const title = queueSize > 0 ? "这一组刷完了" : "今天的队列已经清空";
  const copy =
    queueSize > 0
      ? "刷的目的不是无限滚动，而是记住。可以生成一组新题继续，也可以刷新队列看看有没有新的到期卡。"
      : "到期卡和新卡都处理完了。想继续，就生成一组新题，或刷新队列看看有没有新的到期卡。";

  return (
    <div className="feed-end" data-testid="queue-end">
      <div className="feed-end-icon" aria-hidden="true">
        <IconCheck size={34} />
      </div>
      <p className="feed-end-kicker">CodeTok · 今日</p>
      <h2 className="feed-end-title">{title}</h2>
      <p className="feed-end-copy">{copy}</p>

      <div className="feed-end-stats" aria-label="今日学习统计">
        <div>
          <span className="feed-end-stat-label">已复习</span>
          <strong>{today.reviewedToday}</strong>
        </div>
        <div>
          <span className="feed-end-stat-label">到期</span>
          <strong>{today.dueCount}</strong>
        </div>
        <div>
          <span className="feed-end-stat-label">新卡可用</span>
          <strong>{today.newAvailable}</strong>
        </div>
        <div>
          <span className="feed-end-stat-label">首答正确率</span>
          <strong>{accuracyLabel(today.firstTryAccuracy)}</strong>
        </div>
      </div>

      <div className="feed-end-actions">
        {aiConfigured ? (
          <button
            type="button"
            className="ct-btn ct-btn-primary"
            data-testid="end-generate"
            onClick={onGenerate}
          >
            <IconSparkles />
            生成一组新题
          </button>
        ) : (
          <button
            type="button"
            className="ct-btn ct-btn-primary"
            data-testid="end-settings"
            onClick={onOpenSettings}
          >
            <IconSparkles />
            配置 AI 后生成更多
          </button>
        )}
        <button
          type="button"
          className="ct-btn ct-btn-ghost"
          data-testid="end-refresh"
          onClick={onRefresh}
        >
          <IconRefresh />
          刷新今日队列
        </button>
        <button
          type="button"
          className="ct-btn ct-btn-ghost"
          data-testid="end-library"
          onClick={onOpenLibrary}
        >
          <IconLibrary />
          去卡库看看
        </button>
      </div>
      {today.streak > 0 ? (
        <p className="feed-end-streak">
          已连续学习 <strong>{today.streak}</strong> 天 · 已复习{" "}
          {today.attemptsToday} 次
        </p>
      ) : null}
    </div>
  );
}
