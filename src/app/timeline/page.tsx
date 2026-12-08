"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, CheckCircle2, Circle } from "lucide-react";
import { PacingBadge } from "@/components/PacingBadge";
import { diffCalendarDays, formatRelativeCountdown, formatShortDate } from "@/lib/dates";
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

export default function TimelinePage() {
  const [goals, setGoals] = useState<TimelineGoal[]>([]);
  const [loading, setLoading] = useState(true);

  const loadGoals = useCallback(async () => {
    try {
      const res = await fetch("/api/goals?status=ACTIVE", { cache: "no-store" });
      if (res.ok) {
        setGoals(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGoals();
    const handler = () => loadGoals();
    window.addEventListener("goal-data-changed", handler);
    return () => window.removeEventListener("goal-data-changed", handler);
  }, [loadGoals]);

  const toggleMilestone = async (m: TimelineMilestone) => {
    await fetch(`/api/milestones/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isCompleted: !m.isCompleted }),
    });
    loadGoals();
  };

  // Global window for relative timeline bars
  const { windowStart, windowTotalDays, todayOffsetPct } = useMemo(() => {
    if (goals.length === 0) {
      return { windowStart: new Date(), windowTotalDays: 90, todayOffsetPct: 0 };
    }
    const today = new Date();
    let minMs = today.getTime();
    let maxMs = today.getTime();
    for (const g of goals) {
      minMs = Math.min(minMs, new Date(g.startDate).getTime());
      maxMs = Math.max(maxMs, new Date(g.deadline).getTime());
    }
    const start = new Date(minMs);
    const end = new Date(maxMs);
    const total = Math.max(7, diffCalendarDays(start, end));
    const todayDays = Math.min(total, Math.max(0, diffCalendarDays(start, today)));
    return {
      windowStart: start,
      windowTotalDays: total,
      todayOffsetPct: Math.round((todayDays / total) * 100),
    };
  }, [goals]);

  const groupedMilestones = useMemo(() => {
    const today = new Date();
    const all = goals.flatMap((g) =>
      g.milestones.map((m) => ({
        ...m,
        goalTitle: g.title,
        areaColor: g.lifeArea?.color ?? "#71717a",
        daysLeft: diffCalendarDays(today, m.targetDate),
      }))
    );
    all.sort((a, b) => a.daysLeft - b.daysLeft);

    return {
      overdue: all.filter((m) => !m.isCompleted && m.daysLeft < 0),
      next14: all.filter((m) => m.daysLeft >= 0 && m.daysLeft <= 14),
      next30: all.filter((m) => m.daysLeft > 14 && m.daysLeft <= 30),
      later: all.filter((m) => m.daysLeft > 30),
    };
  }, [goals]);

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
                Vertical line = Today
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
                          className="h-full rounded bg-emerald-500/85 dark:bg-emerald-500"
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
