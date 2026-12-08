"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, CheckSquare, Flame, RotateCcw } from "lucide-react";
import { ConsistencyHeatmap } from "@/components/ConsistencyHeatmap";
import { useToast } from "@/components/ToastProvider";
import { addDaysToKey, toDateKey } from "@/lib/dates";
import { computeHabitStats } from "@/lib/habits";
import { getCache, invalidateRelatedCaches, setCache } from "@/lib/client-cache";
import type { HabitStats, LifeAreaDTO } from "@/lib/types";

interface HabitItem {
  id: string;
  title: string;
  frequency: "DAILY" | "WEEKLY";
  targetPerWeek: number;
  goal: {
    id: string;
    title: string;
    lifeArea: LifeAreaDTO | null;
  };
  logs: { id: string; date: string; completed: boolean }[];
  stats: HabitStats;
}

interface HabitsCache {
  habits: HabitItem[];
  todayKey: string;
}

export default function HabitsHubPage() {
  const { toast } = useToast();
  const initialCache = getCache<HabitsCache>("habits");

  const [habits, setHabits] = useState<HabitItem[]>(() => initialCache?.habits ?? []);
  const [todayKey, setTodayKey] = useState<string>(() => initialCache?.todayKey ?? toDateKey());
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadHabits = useCallback(async () => {
    setLoadError(null);
    const cached = getCache<HabitsCache>("habits");
    if (cached) {
      setHabits(cached.habits);
      setTodayKey(cached.todayKey);
      setLoading(false);
    }
    try {
      const res = await fetch("/api/habits", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed");
      const json = await res.json();
      const nextHabits: HabitItem[] = Array.isArray(json) ? json : json.habits ?? [];
      const nextToday = Array.isArray(json) ? todayKey : json.todayKey ?? todayKey;
      setHabits(nextHabits);
      setTodayKey(nextToday);
      setCache("habits", { habits: nextHabits, todayKey: nextToday });
    } catch {
      if (!cached) {
        setLoadError("Could not load habits. Please retry.");
      }
    } finally {
      setLoading(false);
    }
  }, [todayKey]);

  useEffect(() => {
    loadHabits();
    const handler = () => loadHabits();
    window.addEventListener("goal-data-changed", handler);
    return () => window.removeEventListener("goal-data-changed", handler);
  }, [loadHabits]);

  const last7Days = useMemo(() => {
    const days: { key: string; label: string; shortNum: string }[] = [];
    for (let i = -6; i <= 0; i++) {
      const key = addDaysToKey(todayKey, i);
      const d = new Date(`${key}T12:00:00`);
      days.push({
        key,
        label: d.toLocaleDateString("en-US", { weekday: "short" }).slice(0, 2),
        shortNum: String(d.getDate()),
      });
    }
    return days;
  }, [todayKey]);

  const combinedDateCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const h of habits) {
      for (const log of h.logs) {
        if (log.completed) {
          counts[log.date] = (counts[log.date] ?? 0) + 1;
        }
      }
    }
    return counts;
  }, [habits]);

  const toggleDay = async (habit: HabitItem, dateKey: string, currentVal: boolean) => {
    const prev = habits;
    const nextVal = !currentVal;

    const nextHabits = habits.map((h) => {
      if (h.id !== habit.id) return h;
      const withoutDate = h.logs.filter((l) => l.date !== dateKey);
      const nextLogs = [
        ...withoutDate,
        { id: `opt-${dateKey}`, date: dateKey, completed: nextVal },
      ];
      return {
        ...h,
        logs: nextLogs,
        stats: computeHabitStats(nextLogs, h.frequency, h.targetPerWeek, todayKey),
      };
    });

    setHabits(nextHabits);
    setCache("habits", { habits: nextHabits, todayKey });
    invalidateRelatedCaches("dashboard", `goal:${habit.goal.id}`);

    try {
      const res = await fetch(`/api/habits/${habit.id}/log`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: dateKey,
          completed: nextVal,
        }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setHabits(prev);
      setCache("habits", { habits: prev, todayKey });
      toast({
        title: "Could not update habit log",
        description: "Reverted change. Please try again.",
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Habits Hub
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Consistent recurring actions power long-term goals. Check off your last 7 days across every active goal.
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
            onClick={loadHabits}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white"
          >
            <RotateCcw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      <ConsistencyHeatmap
        dateCounts={combinedDateCounts}
        title="All Habits Consistency"
      />

      {loading ? (
        <div className="h-40 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]" />
      ) : habits.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <CheckSquare className="mx-auto h-7 w-7 text-zinc-400" />
          <p className="mt-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            No recurring habits yet
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Open any Goal Workspace and add recurring actions under the Habits tab.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-zinc-200 text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:border-zinc-800">
                <th className="px-4 py-3">Habit / Goal</th>
                <th className="px-3 py-3 text-center">Streak</th>
                <th className="px-3 py-3 text-center">30d</th>
                {last7Days.map((d) => (
                  <th key={d.key} className="px-2 py-3 text-center">
                    <div>{d.label}</div>
                    <div className="text-[10px] font-normal text-zinc-400">
                      {d.shortNum}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {habits.map((habit) => {
                const completedSet = new Set(
                  habit.logs.filter((l) => l.completed).map((l) => l.date)
                );
                return (
                  <tr key={habit.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40">
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {habit.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-400">
                        <Link
                          href={`/goals/${habit.goal.id}`}
                          className="hover:text-zinc-700 hover:underline dark:hover:text-zinc-200"
                        >
                          {habit.goal.title}
                        </Link>
                        <span>·</span>
                        <span>
                          {habit.frequency === "DAILY"
                            ? "Daily"
                            : `${habit.stats.completionsThisWeek}/${habit.targetPerWeek} this wk`}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-3 text-center">
                      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        <Flame className="h-3 w-3 text-amber-500" />
                        {habit.stats.currentStreak}
                        {habit.frequency === "WEEKLY" ? "w" : "d"}
                      </span>
                    </td>

                    <td className="px-3 py-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      {habit.stats.consistency30d}%
                    </td>

                    {last7Days.map((d) => {
                      const done = completedSet.has(d.key);
                      return (
                        <td key={d.key} className="px-2 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => toggleDay(habit, d.key, done)}
                            aria-label={`Toggle ${habit.title} for ${d.key}`}
                            className={`mx-auto flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                              done
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : "border-zinc-200 bg-zinc-50 text-transparent hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
