"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Search, Target } from "lucide-react";
import { PacingBadge } from "@/components/PacingBadge";
import { ProgressPaceBar } from "@/components/ProgressPaceBar";
import { GoalFormModal } from "@/components/GoalFormModal";
import { formatRelativeCountdown, formatShortDate } from "@/lib/dates";
import { getCache, setCache } from "@/lib/client-cache";
import type { GoalMetrics, GoalStatus, LifeAreaDTO } from "@/lib/types";

interface GoalListItem {
  id: string;
  lifeAreaId: string | null;
  lifeArea: LifeAreaDTO | null;
  title: string;
  why: string;
  startDate: string;
  deadline: string;
  progressMode: "AUTO_TASKS" | "NUMERIC";
  currentValue: number;
  targetValue: number;
  unit: string;
  status: GoalStatus;
  priority: string;
  metrics: GoalMetrics;
}

const STATUS_TABS: { value: string; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "PAUSED", label: "Paused" },
  { value: "COMPLETED", label: "Completed" },
  { value: "ARCHIVED", label: "Archived" },
  { value: "ALL", label: "All" },
];

export default function GoalsPage() {
  const [goals, setGoals] = useState<GoalListItem[]>(() => getCache<GoalListItem[]>("goals") ?? []);
  const [areas, setAreas] = useState<LifeAreaDTO[]>(() => getCache<LifeAreaDTO[]>("areas") ?? []);
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [areaFilter, setAreaFilter] = useState("ALL");
  const [pacingFilter, setPacingFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(() => !getCache<GoalListItem[]>("goals"));
  const [createOpen, setCreateOpen] = useState(false);

  const loadData = useCallback(async () => {
    const cachedGoals = getCache<GoalListItem[]>("goals");
    const cachedAreas = getCache<LifeAreaDTO[]>("areas");
    if (cachedGoals) {
      setGoals(cachedGoals);
      setLoading(false);
    }
    if (cachedAreas) setAreas(cachedAreas);

    try {
      const [gRes, aRes] = await Promise.all([
        fetch("/api/goals", { cache: "no-store" }),
        fetch("/api/areas", { cache: "no-store" }),
      ]);
      if (gRes.ok) {
        const gData = await gRes.json();
        setGoals(gData);
        setCache("goals", gData);
      }
      if (aRes.ok) {
        const aData = await aRes.json();
        setAreas(aData);
        setCache("areas", aData);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const handler = () => loadData();
    window.addEventListener("goal-data-changed", handler);
    return () => window.removeEventListener("goal-data-changed", handler);
  }, [loadData]);

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((g) => {
      if (statusFilter !== "ALL" && g.status !== statusFilter) return false;
      if (areaFilter !== "ALL" && g.lifeAreaId !== areaFilter) return false;
      if (pacingFilter === "ON_TRACK_OR_AHEAD") {
        if (
          g.metrics.pacingStatus !== "ON_TRACK" &&
          g.metrics.pacingStatus !== "AHEAD"
        )
          return false;
      } else if (pacingFilter === "NEEDS_ATTENTION") {
        if (
          g.metrics.pacingStatus !== "AT_RISK" &&
          g.metrics.pacingStatus !== "BEHIND" &&
          g.metrics.pacingStatus !== "OVERDUE"
        )
          return false;
      }
      if (
        q &&
        !g.title.toLowerCase().includes(q) &&
        !g.why.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [goals, statusFilter, areaFilter, pacingFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            All Goals & Life Areas
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Organize your lifetime goals across every area of life.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Plus className="h-3.5 w-3.5" />
          New Goal
        </button>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  statusFilter === tab.value
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search goals..."
                className="w-48 rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
              />
            </div>

            <select
              value={pacingFilter}
              onChange={(e) => setPacingFilter(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
            >
              <option value="ALL">All Pacing</option>
              <option value="ON_TRACK_OR_AHEAD">Ahead / On Track</option>
              <option value="NEEDS_ATTENTION">At Risk / Behind / Overdue</option>
            </select>
          </div>
        </div>

        {/* Life Area Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setAreaFilter("ALL")}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              areaFilter === "ALL"
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
            }`}
          >
            All Areas
          </button>
          {areas.map((area) => (
            <button
              key={area.id}
              type="button"
              onClick={() => setAreaFilter(area.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                areaFilter === area.id
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: area.color }}
              />
              {area.name}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]"
            />
          ))}
        </div>
      ) : filteredGoals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <Target className="mx-auto h-7 w-7 text-zinc-400" />
          <p className="mt-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            No goals match the current filters
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Try switching tabs or create a new goal.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGoals.map((goal) => (
            <Link
              key={goal.id}
              href={`/goals/${goal.id}`}
              className="group block rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300 hover:shadow-sm dark:border-zinc-800 dark:bg-[#111113] dark:hover:border-zinc-700"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: goal.lifeArea?.color ?? "#71717a",
                      }}
                    />
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {goal.lifeArea?.name ?? "Uncategorized"}
                    </span>
                    <span className="text-xs text-zinc-300 dark:text-zinc-700">•</span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {formatShortDate(goal.startDate)} → {formatShortDate(goal.deadline)}
                    </span>
                    <PacingBadge status={goal.metrics.pacingStatus} />
                  </div>

                  <h3 className="text-base font-semibold text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-400">
                    {goal.title}
                  </h3>
                  {goal.why && (
                    <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {goal.why}
                    </p>
                  )}
                </div>

                <div className="w-full shrink-0 space-y-2 sm:w-64">
                  <ProgressPaceBar
                    actualProgress={goal.metrics.actualProgress}
                    expectedProgress={goal.metrics.expectedProgress}
                    pacingStatus={goal.metrics.pacingStatus}
                  />
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>
                      {formatRelativeCountdown(
                        goal.metrics.daysRemaining,
                        goal.status === "COMPLETED"
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-100">
                      Workspace <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <GoalFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => loadData()}
      />
    </div>
  );
}
