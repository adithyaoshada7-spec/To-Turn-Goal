"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
} from "lucide-react";
import { PacingBadge } from "@/components/PacingBadge";
import { ProgressPaceBar } from "@/components/ProgressPaceBar";
import { GoalFormModal } from "@/components/GoalFormModal";
import { useToast } from "@/components/ToastProvider";
import { formatRelativeCountdown, formatShortDate } from "@/lib/dates";
import { computeGoalMetrics } from "@/lib/strategy";
import { computeHabitStats } from "@/lib/habits";
import {
  getCache,
  invalidateRelatedCaches,
  setCache,
} from "@/lib/client-cache";
import type { GoalMetrics, HabitStats, LifeAreaDTO } from "@/lib/types";

interface DashboardGoal {
  id: string;
  title: string;
  why: string;
  deadline: string;
  startDate: string;
  progressMode: "AUTO_TASKS" | "NUMERIC";
  currentValue: number;
  targetValue: number;
  unit: string;
  status: string;
  priority: string;
  lifeArea: LifeAreaDTO | null;
  steps?: { id: string; isCompleted: boolean }[];
  milestones?: { id: string; isCompleted: boolean }[];
  metrics: GoalMetrics;
  _count: { habits: number; checkIns: number };
}

interface DashboardHabit {
  id: string;
  title: string;
  frequency: string;
  targetPerWeek: number;
  goal: { id: string; title: string; lifeArea: LifeAreaDTO | null };
  logs?: { date: string; completed: boolean }[];
  stats: HabitStats;
}

interface FocusStep {
  id: string;
  title: string;
  dueDate: string | null;
  priority: string;
  isCompleted: boolean;
  goal: { id: string; title: string; lifeArea: LifeAreaDTO | null };
  milestone: { id: string; title: string } | null;
}

interface DashboardData {
  todayKey: string;
  summary: {
    activeGoals: number;
    totalGoals: number;
    completedGoals: number;
    onTrackCount: number;
    attentionCount: number;
    habitsDoneToday: number;
    habitsTotalToday: number;
    nearestDeadlineDays: number | null;
    nearestGoalTitle: string | null;
  };
  goals: DashboardGoal[];
  todayHabits: DashboardHabit[];
  focusSteps: FocusStep[];
}

export default function DashboardPage() {
  const { toast } = useToast();
  const [data, setData] = useState<DashboardData | null>(
    () => getCache<DashboardData>("dashboard") ?? null
  );
  const [loading, setLoading] = useState(() => !getCache<DashboardData>("dashboard"));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoadError(null);
    const cached = getCache<DashboardData>("dashboard");
    if (cached) {
      setData(cached);
      setLoading(false);
    }
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load dashboard");
      const json: DashboardData = await res.json();
      setData(json);
      setCache("dashboard", json);
    } catch {
      if (!cached) {
        setLoadError("Could not load dashboard data. Please check your connection.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const handler = () => loadDashboard();
    window.addEventListener("goal-data-changed", handler);
    return () => window.removeEventListener("goal-data-changed", handler);
  }, [loadDashboard]);

  const toggleHabitToday = async (habit: DashboardHabit) => {
    if (!data) return;
    const prev = data;
    const nextCompleted = !habit.stats.completedToday;

    const updatedHabits = data.todayHabits.map((h) => {
      if (h.id !== habit.id) return h;
      const baseLogs = (h.logs ?? []).filter((l) => l.date !== data.todayKey);
      const nextLogs = [...baseLogs, { date: data.todayKey, completed: nextCompleted }];
      const nextStats = h.logs
        ? computeHabitStats(nextLogs, h.frequency, h.targetPerWeek, data.todayKey)
        : {
            ...h.stats,
            completedToday: nextCompleted,
            currentStreak: Math.max(0, h.stats.currentStreak + (nextCompleted ? 1 : -1)),
          };
      return { ...h, logs: nextLogs, stats: nextStats };
    });

    const nextData: DashboardData = {
      ...data,
      summary: {
        ...data.summary,
        habitsDoneToday: updatedHabits.filter((h) => h.stats.completedToday).length,
      },
      todayHabits: updatedHabits,
    };

    setData(nextData);
    setCache("dashboard", nextData);
    invalidateRelatedCaches("habits", `goal:${habit.goal.id}`);

    try {
      const res = await fetch(`/api/habits/${habit.id}/log`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: data.todayKey,
          completed: nextCompleted,
        }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setData(prev);
      setCache("dashboard", prev);
      toast({
        title: "Could not update habit",
        description: "Reverted change. Please try again.",
        variant: "error",
      });
    }
  };

  const toggleStep = async (step: FocusStep) => {
    if (!data) return;
    const prev = data;
    const nextCompleted = !step.isCompleted;

    const updatedGoals = data.goals.map((g) => {
      if (g.id !== step.goal.id || !g.steps) return g;
      const nextSteps = g.steps.map((s) =>
        s.id === step.id ? { ...s, isCompleted: nextCompleted } : s
      );
      const nextGoal = { ...g, steps: nextSteps };
      return {
        ...nextGoal,
        metrics: computeGoalMetrics(nextGoal, data.todayKey),
      };
    });

    const onTrackCount = updatedGoals.filter(
      (g) => g.metrics.pacingStatus === "AHEAD" || g.metrics.pacingStatus === "ON_TRACK"
    ).length;
    const attentionCount = updatedGoals.filter(
      (g) =>
        g.metrics.pacingStatus === "AT_RISK" ||
        g.metrics.pacingStatus === "BEHIND" ||
        g.metrics.pacingStatus === "OVERDUE"
    ).length;

    const nextData: DashboardData = {
      ...data,
      summary: {
        ...data.summary,
        onTrackCount,
        attentionCount,
      },
      goals: updatedGoals,
      focusSteps: data.focusSteps.map((s) =>
        s.id === step.id ? { ...s, isCompleted: nextCompleted } : s
      ),
    };

    setData(nextData);
    setCache("dashboard", nextData);
    invalidateRelatedCaches("goals", `goal:${step.goal.id}`);

    try {
      const res = await fetch(`/api/steps/${step.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: nextCompleted }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setData(prev);
      setCache("dashboard", prev);
      toast({
        title: "Could not update action step",
        description: "Reverted change. Please try again.",
        variant: "error",
      });
    }
  };

  const loadSampleGoal = async () => {
    setSeedingSample(true);
    try {
      const res = await fetch("/api/sample", { method: "POST" });
      if (!res.ok) throw new Error("Failed");
      invalidateRelatedCaches("dashboard", "goals", "timeline", "habits");
      toast({
        title: "Example goal loaded",
        description: "Explore the pacing, milestones, habits, and check-ins.",
        variant: "success",
      });
      await loadDashboard();
    } catch {
      toast({
        title: "Could not create example goal",
        variant: "error",
      });
    } finally {
      setSeedingSample(false);
    }
  };

  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            {todayFormatted}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Strategy Dashboard
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Goal + Deadline + Plan = Strategy. Track your pace and today&apos;s execution.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Plus className="h-3.5 w-3.5" />
          New Goal
        </button>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-400">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700"
          >
            <RotateCcw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]"
            />
          ))}
        </div>
      ) : !data || data.summary.totalGoals === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            <Target className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Turn your first Goal into a Strategy
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
            Define a meaningful goal, set a real deadline, and break it into milestones, action steps, and recurring habits.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Your First Goal
            </button>
            <button
              type="button"
              onClick={loadSampleGoal}
              disabled={seedingSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {seedingSample ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
              )}
              {seedingSample ? "Creating Example..." : "Load Example Goal"}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Active Goals
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
                  {data.summary.activeGoals}
                </span>
                <span className="text-xs text-zinc-400">
                  {data.summary.completedGoals} completed
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Pacing Health
              </div>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
                  {data.summary.onTrackCount}
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  on track ·{" "}
                  <span
                    className={
                      data.summary.attentionCount > 0
                        ? "font-medium text-amber-600 dark:text-amber-400"
                        : ""
                    }
                  >
                    {data.summary.attentionCount} need attention
                  </span>
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Today&apos;s Habits
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
                  {data.summary.habitsDoneToday}
                  <span className="text-base font-normal text-zinc-400">
                    /{data.summary.habitsTotalToday}
                  </span>
                </span>
                <Link
                  href="/habits"
                  className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Habits Hub
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Nearest Deadline
              </div>
              <div className="mt-2">
                {data.summary.nearestDeadlineDays !== null ? (
                  <>
                    <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatRelativeCountdown(data.summary.nearestDeadlineDays)}
                    </div>
                    <div className="truncate text-xs text-zinc-400">
                      {data.summary.nearestGoalTitle}
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-zinc-400">No active deadlines</div>
                )}
              </div>
            </div>
          </div>

          {/* Today's Focus */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Habits today */}
            <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Today&apos;s Recurring Actions
                </h2>
                <Link
                  href="/habits"
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                >
                  View all →
                </Link>
              </div>

              {data.todayHabits.length === 0 ? (
                <p className="py-4 text-xs text-zinc-400">
                  No recurring habits yet. Open any goal to add daily or weekly habits.
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {data.todayHabits.map((habit) => (
                    <li
                      key={habit.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <button
                        type="button"
                        onClick={() => toggleHabitToday(habit)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        {habit.stats.completedToday ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-zinc-300 hover:text-zinc-500 dark:text-zinc-600" />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`truncate text-sm ${
                              habit.stats.completedToday
                                ? "text-zinc-400 line-through dark:text-zinc-500"
                                : "text-zinc-800 dark:text-zinc-200"
                            }`}
                          >
                            {habit.title}
                          </div>
                          <div className="truncate text-[11px] text-zinc-400">
                            {habit.goal.title} ·{" "}
                            {habit.frequency === "DAILY"
                              ? "Daily"
                              : `${habit.stats.completionsThisWeek}/${habit.targetPerWeek} this wk`}
                          </div>
                        </div>
                      </button>

                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        <Flame className="h-3 w-3 text-amber-500" />
                        {habit.stats.currentStreak}
                        {habit.frequency === "WEEKLY" ? "w" : "d"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Next Action Steps */}
            <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Next Action Steps
                </h2>
                <Link
                  href="/goals"
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                >
                  All goals →
                </Link>
              </div>

              {data.focusSteps.length === 0 ? (
                <p className="py-4 text-xs text-zinc-400">
                  No pending action steps across your active goals.
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {data.focusSteps.map((step) => (
                    <li
                      key={step.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <button
                        type="button"
                        onClick={() => toggleStep(step)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        {step.isCompleted ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-zinc-300 hover:text-zinc-500 dark:text-zinc-600" />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`truncate text-sm ${
                              step.isCompleted
                                ? "text-zinc-400 line-through"
                                : "text-zinc-800 dark:text-zinc-200"
                            }`}
                          >
                            {step.title}
                          </div>
                          <div className="truncate text-[11px] text-zinc-400">
                            {step.goal.title}
                            {step.dueDate ? ` · Due ${formatShortDate(step.dueDate)}` : ""}
                          </div>
                        </div>
                      </button>

                      <Link
                        href={`/goals/${step.goal.id}`}
                        className="shrink-0 rounded-md px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Active Goals Grid */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Active Goal Strategies
              </h2>
              <Link
                href="/goals"
                className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              >
                Manage all →
              </Link>
            </div>

            {data.goals.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-[#111113]">
                No active goals right now. View{" "}
                <Link href="/goals" className="underline">
                  All Goals
                </Link>{" "}
                or create a new one.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {data.goals.map((goal) => (
                  <Link
                    key={goal.id}
                    href={`/goals/${goal.id}`}
                    className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300 hover:shadow-sm dark:border-zinc-800 dark:bg-[#111113] dark:hover:border-zinc-700"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{
                              backgroundColor: goal.lifeArea?.color ?? "#71717a",
                            }}
                          />
                          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                            {goal.lifeArea?.name ?? "Uncategorized"}
                          </span>
                        </div>
                        <PacingBadge status={goal.metrics.pacingStatus} />
                      </div>

                      <h3 className="mt-2.5 text-base font-semibold text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-400">
                        {goal.title}
                      </h3>

                      {goal.why && (
                        <p className="mt-1 line-clamp-1 text-xs text-zinc-500 dark:text-zinc-400">
                          {goal.why}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 space-y-3">
                      <ProgressPaceBar
                        actualProgress={goal.metrics.actualProgress}
                        expectedProgress={goal.metrics.expectedProgress}
                        pacingStatus={goal.metrics.pacingStatus}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {formatRelativeCountdown(goal.metrics.daysRemaining)} (
                          {formatShortDate(goal.deadline)})
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
                          <Clock className="h-3.5 w-3.5 text-zinc-400" />
                          {goal.metrics.requiredPaceLabel}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>
                          {goal.progressMode === "NUMERIC"
                            ? `${goal.currentValue} / ${goal.targetValue} ${goal.unit}`
                            : `${goal.metrics.stepsSummary.completed}/${goal.metrics.stepsSummary.total} steps`}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-100">
                          Open workspace <ArrowRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <GoalFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => loadDashboard()}
      />
    </div>
  );
}
