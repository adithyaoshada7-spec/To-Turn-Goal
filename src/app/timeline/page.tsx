"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarClock, CheckCircle2, Circle, RotateCcw } from "lucide-react";
import { PacingBadge } from "@/components/PacingBadge";
import { useToast } from "@/components/ToastProvider";
import { diffCalendarDays, formatRelativeCountdown, formatShortDate, toDateKey } from "@/lib/dates";
import { getCache, invalidateRelatedCaches, setCache } from "@/lib/client-cache";
import type { GoalMetrics, LifeAreaDTO } from "@/lib/types";

interface TimelineMilestone {
  id: string;
  goalId: string;
  title: string;
  targetDate: string;
  isCompleted: boolean;
}

interface TimelineGoal {
  id: string;
  title: string;
  startDate: string;
  deadline: string;
  status: string;
  lifeArea: LifeAreaDTO | null;
  metrics: GoalMetrics;
  milestones: TimelineMilestone[];
}

interface TimelineCache {
  goals: TimelineGoal[];
  todayKey: string;
}

export default function TimelinePage() {
  const { toast } = useToast();
  const initialCache = getCache<TimelineCache>("timeline");

  const [goals, setGoals] = useState<TimelineGoal[]>(() => initialCache?.goals ?? []);
  const [todayKey, setTodayKey] = useState<string>(() => initialCache?.todayKey ?? toDateKey());
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadGoals = useCallback(async () => {
    setLoadError(null);
    const cached = getCache<TimelineCache>("timeline");
    if (cached) {
      setGoals(cached.goals);
      setTodayKey(cached.todayKey);
      setLoading(false);
    }
    try {
      const [gRes, sRes] = await Promise.all([
        fetch("/api/goals?status=ACTIVE", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      if (!gRes.ok) throw new Error("Failed");
      const nextGoals: TimelineGoal[] = await gRes.json();
      let nextToday = todayKey;
      if (sRes.ok) {
        const s = await sRes.json();
        if (s.todayKey) nextToday = s.todayKey;
      }
      setGoals(nextGoals);
      setTodayKey(nextToday);
      setCache("timeline", { goals: nextGoals, todayKey: nextToday });
    } catch {
      if (!cached) {
        setLoadError("Could not load timeline data. Please retry.");
      }
    } finally {
      setLoading(false);
    }
  }, [todayKey]);

  useEffect(() => {
    loadGoals();
    const handler = () => loadGoals();
    window.addEventListener("goal-data-changed", handler);
    return () => window.removeEventListener("goal-data-changed", handler);
  }, [loadGoals]);

  const toggleMilestone = async (m: TimelineMilestone) => {
    const prev = goals;
    const nextVal = !m.isCompleted;

    const nextGoals = goals.map((g) =>
      g.id === m.goalId
        ? {
            ...g,
            milestones: g.milestones.map((item) =>
              item.id === m.id ? { ...item, isCompleted: nextVal } : item
            ),
          }
        : g
    );

    setGoals(nextGoals);
    setCache("timeline", { goals: nextGoals, todayKey });
    invalidateRelatedCaches("dashboard", "goals", `goal:${m.goalId}`);

    try {
      const res = await fetch(`/api/milestones/${m.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: nextVal }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoals(prev);
      setCache("timeline", { goals: prev, todayKey });
      toast({
        title: "Could not update milestone",
        description: "Reverted change. Please try again.",
        variant: "error",
      });
    }
  };

  // Global window for relative timeline bars
  const { windowStart, windowTotalDays, todayOffsetPct } = useMemo(() => {
    if (goals.length === 0) {
      return { windowStart: todayKey, windowTotalDays: 90, todayOffsetPct: 0 };
    }
    let minMs = new Date(`${todayKey}T12:00:00`).getTime();
    let maxMs = minMs;
    for (const g of goals) {
      minMs = Math.min(minMs, new Date(g.startDate).getTime());
      maxMs = Math.max(maxMs, new Date(g.deadline).getTime());
    }
    const start = new Date(minMs);
    const end = new Date(maxMs);
    const total = Math.max(7, diffCalendarDays(start, end));
    const todayDays = Math.min(total, Math.max(0, diffCalendarDays(start, todayKey)));
    return {
      windowStart: start,
      windowTotalDays: total,
      todayOffsetPct: Math.round((todayDays / total) * 100),
    };
  }, [goals, todayKey]);

  const groupedMilestones = useMemo(() => {
    const all = goals.flatMap((g) =>
      g.milestones.map((m) => ({
        ...m,
        goalTitle: g.title,
        areaColor: g.lifeArea?.color ?? "#71717a",
        daysLeft: diffCalendarDays(todayKey, m.targetDate),
      }))
    );
    all.sort((a, b) => a.daysLeft - b.daysLeft);

    return {
      overdue: all.filter((m) => !m.isCompleted && m.daysLeft < 0),
      next14: all.filter((m) => m.daysLeft >= 0 && m.daysLeft <= 14),
      next30: all.filter((m) => m.daysLeft > 14 && m.daysLeft <= 30),
      later: all.filter((m) => m.daysLeft > 30),
    };
  }, [goals, todayKey]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Timeline & Deadlines
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          See where today sits across every active goal horizon and upcoming milestone.
        </p>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-400">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={loadGoals}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white"
          >
            <RotateCcw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]" />
      ) : goals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <CalendarClock className="mx-auto h-7 w-7 text-zinc-400" />
          <p className="mt-2 text-sm text-zinc-500">
            No active goals to display on the timeline yet.
          </p>
        </div>
      ) : (
        <>
          {/* Horizon Bars */}
          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Active Goal Horizons
              </h2>
              <span className="text-xs text-zinc-400">
                Vertical line = Today ({todayKey})
              </span>
            </div>

            <div className="space-y-4">
              {goals.map((goal) => {
                const startOffsetDays = Math.max(
                  0,
                  diffCalendarDays(windowStart, goal.startDate)
                );
                const durationDays = Math.max(
                  1,
                  diffCalendarDays(goal.startDate, goal.deadline)
                );
                const leftPct = Math.min(
                  95,
                  (startOffsetDays / windowTotalDays) * 100
                );
                const widthPct = Math.max(
                  4,
                  Math.min(100 - leftPct, (durationDays / windowTotalDays) * 100)
                );

                return (
                  <div key={goal.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: goal.lifeArea?.color ?? "#71717a",
                          }}
                        />
                        <Link
                          href={`/goals/${goal.id}`}
                          className="font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                        >
                          {goal.title}
                        </Link>
                        <PacingBadge status={goal.metrics.pacingStatus} />
                      </div>
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {formatShortDate(goal.startDate)} →{" "}
                        {formatShortDate(goal.deadline)} ·{" "}
                        {formatRelativeCountdown(goal.metrics.daysRemaining)}
                      </span>
                    </div>

                    <div className="relative h-5 w-full rounded-md bg-zinc-100 dark:bg-zinc-900">
                      {/* Today marker */}
                      <div
                        className="absolute bottom-0 top-0 z-10 w-0.5 bg-indigo-500/80"
                        style={{ left: `${todayOffsetPct}%` }}
                        title="Today"
                      />
                      {/* Goal span */}
                      <div
                        className="absolute bottom-1 top-1 overflow-hidden rounded bg-zinc-300/80 dark:bg-zinc-700"
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                        }}
                      >
                        <div
                          className="h-full rounded bg-emerald-500/85 transition-all duration-300 dark:bg-emerald-500"
                          style={{ width: `${goal.metrics.actualProgress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Upcoming Milestones */}
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Milestones Roadmap
            </h2>

            {[
              { title: "Overdue Milestones", items: groupedMilestones.overdue, accent: "text-rose-600 dark:text-rose-400" },
              { title: "Next 14 Days", items: groupedMilestones.next14, accent: "text-amber-600 dark:text-amber-400" },
              { title: "Next 30 Days", items: groupedMilestones.next30, accent: "text-zinc-900 dark:text-zinc-100" },
              { title: "Later", items: groupedMilestones.later, accent: "text-zinc-600 dark:text-zinc-400" },
            ].map((group) =>
              group.items.length === 0 ? null : (
                <div
                  key={group.title}
                  className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]"
                >
                  <h3 className={`mb-3 text-xs font-semibold uppercase tracking-wider ${group.accent}`}>
                    {group.title} ({group.items.length})
                  </h3>
                  <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                    {group.items.map((m) => (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <button
                          type="button"
                          onClick={() => toggleMilestone(m)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          {m.isCompleted ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-600" />
                          )}
                          <div className="min-w-0">
                            <div
                              className={`truncate text-sm ${
                                m.isCompleted
                                  ? "text-zinc-400 line-through"
                                  : "text-zinc-800 dark:text-zinc-200"
                              }`}
                            >
                              {m.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: m.areaColor }}
                              />
                              <span>{m.goalTitle}</span>
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-3 text-xs text-zinc-500">
                          <span>{formatShortDate(m.targetDate)}</span>
                          <Link
                            href={`/goals/${m.goalId}`}
                            className="rounded-md px-2 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            Goal →
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            )}
          </section>
        </>
      )}
    </div>
  );
}
