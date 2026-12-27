"use client";

import { useMemo } from "react";
import type { Attempt, CodeCard } from "@/lib/schema";
import { accuracyLabel, computeStats } from "@/lib/stats";
import { IconStats } from "./icons";

export interface StatsViewProps {
  cards: CodeCard[];
  attempts: Attempt[];
  dailyNewLimit: number;
}

function heatLevel(count: number): number {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

export function StatsView({ cards, attempts, dailyNewLimit }: StatsViewProps) {
  const stats = useMemo(
    () => computeStats(cards, attempts, Date.now(), dailyNewLimit),
    [cards, attempts, dailyNewLimit],
  );
  const hasAttempts = attempts.length > 0;
  const maxTopicRows = 8;

  return (
    <div className="ct-stats-view" data-testid="stats-view">
      <div className="ct-view-heading">
        <div>
          <p className="ct-view-kicker">Stats</p>
          <h1 className="ct-view-title">统计</h1>
        </div>
        <span className="ct-view-badge">
          <IconStats size={16} />
          本地记录
        </span>
      </div>

      <section className="ct-today-grid" aria-label="今日学习">
        <div className="ct-today-card" data-testid="stats-due">
          <span>到期复习</span>
          <strong>{stats.today.dueCount}</strong>
          <small>现在应该复习的卡片</small>
        </div>
        <div className="ct-today-card" data-testid="stats-new">
          <span>新卡可用</span>
          <strong>{stats.today.newAvailable}</strong>
          <small>受每日上限约束后</small>
        </div>
        <div className="ct-today-card" data-testid="stats-reviewed">
          <span>今日已复习</span>
          <strong>{stats.today.reviewedToday}</strong>
          <small>今日作答 {stats.today.attemptsToday} 次</small>
        </div>
        <div className="ct-today-card" data-testid="stats-accuracy">
          <span>首答正确率</span>
          <strong>{accuracyLabel(stats.today.firstTryAccuracy)}</strong>
          <small>新卡首次作答</small>
        </div>
        <div className="ct-today-card" data-testid="stats-streak">
          <span>连续学习</span>
          <strong>{stats.today.streak}</strong>
          <small>天</small>
        </div>
      </section>

      <section className="ct-panel" aria-label="复习热力图">
        <div className="ct-panel-head">
          <h2>复习热力图</h2>
          <span className="ct-panel-meta">近 12 周 · 每日作答次数</span>
        </div>
        <div className="ct-heatmap-wrap">
          <div className="ct-heatmap" data-testid="stats-heatmap">
            {stats.heatmap.map((cell) => (
              <span
                key={cell.date}
                className={`ct-heat-cell heat-${heatLevel(cell.count)}`}
                title={`${cell.date}：${cell.count} 次作答`}
                aria-label={`${cell.date}，${cell.count} 次作答`}
              />
            ))}
          </div>
          <div className="ct-heatmap-legend" aria-hidden="true">
            <span>少</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <span key={level} className={`ct-heat-cell heat-${level}`} />
            ))}
            <span>多</span>
          </div>
        </div>
      </section>

      <div className="ct-stats-columns">
        <section className="ct-panel" aria-label="按语言正确率">
          <div className="ct-panel-head">
            <h2>按语言</h2>
            <span className="ct-panel-meta">正确 / 作答</span>
          </div>
          {stats.byLanguage.length > 0 ? (
            <div className="ct-accuracy-list" data-testid="stats-language">
              {stats.byLanguage.map((row) => (
                <div className="ct-accuracy-row" key={row.id}>
                  <span className="ct-accuracy-label">{row.label}</span>
                  <div
                    className="ct-accuracy-bar"
                    role="img"
                    aria-label={`${row.label} 正确率 ${Math.round(row.accuracy * 100)}%`}
                  >
                    <span style={{ width: `${Math.round(row.accuracy * 100)}%` }} />
                  </div>
                  <span className="ct-accuracy-value">
                    {Math.round(row.accuracy * 100)}%
                  </span>
                  <span className="ct-accuracy-count">
                    {row.correct}/{row.attempts}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="ct-panel-empty">还没有作答记录。先刷几题吧。</p>
          )}
        </section>

        <section className="ct-panel" aria-label="按主题正确率">
          <div className="ct-panel-head">
            <h2>按主题</h2>
            <span className="ct-panel-meta">作答最多的前 {maxTopicRows} 个</span>
          </div>
          {stats.byTopic.length > 0 ? (
            <div className="ct-accuracy-list">
              {stats.byTopic.slice(0, maxTopicRows).map((row) => (
                <div className="ct-accuracy-row" key={row.id}>
                  <span className="ct-accuracy-label" title={row.label}>
                    {row.label}
                  </span>
                  <div
                    className="ct-accuracy-bar"
                    role="img"
                    aria-label={`${row.label} 正确率 ${Math.round(row.accuracy * 100)}%`}
                  >
                    <span style={{ width: `${Math.round(row.accuracy * 100)}%` }} />
                  </div>
                  <span className="ct-accuracy-value">
                    {Math.round(row.accuracy * 100)}%
                  </span>
                  <span className="ct-accuracy-count">
                    {row.correct}/{row.attempts}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="ct-panel-empty">还没有主题数据。</p>
          )}
        </section>
      </div>

      <div className="ct-stats-columns">
        <section className="ct-panel" aria-label="最常错的标签">
          <div className="ct-panel-head">
            <h2>最常错的标签</h2>
            <span className="ct-panel-meta">来自答错的作答记录</span>
          </div>
          {stats.wrongTags.length > 0 ? (
            <div className="ct-wrong-tags" data-testid="stats-wrong-tags">
              {stats.wrongTags.map((item) => (
                <span key={item.tag} className="ct-wrong-tag">
                  {item.tag}
                  <strong>{item.count}</strong>
                </span>
              ))}
            </div>
          ) : (
            <p className="ct-panel-empty">
              {hasAttempts ? "还没有错题，保持住。" : "作答后这里会统计高频错点。"}
            </p>
          )}
        </section>

        <section className="ct-panel" aria-label="总体数据">
          <div className="ct-panel-head">
            <h2>总体数据</h2>
            <span className="ct-panel-meta">保存在本机</span>
          </div>
          <dl className="ct-overview">
            <div>
              <dt>题库卡片</dt>
              <dd>{stats.totalCards}</dd>
            </div>
            <div>
              <dt>收藏</dt>
              <dd>{stats.starredCards}</dd>
            </div>
            <div>
              <dt>已暂停</dt>
              <dd>{stats.pausedCards}</dd>
            </div>
            <div>
              <dt>总作答</dt>
              <dd>{stats.totalAttempts}</dd>
            </div>
            <div>
              <dt>首答正确率</dt>
              <dd>{accuracyLabel(stats.firstTryAccuracy)}</dd>
            </div>
            <div>
              <dt>记得率</dt>
              <dd>{accuracyLabel(stats.recallRate)}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
