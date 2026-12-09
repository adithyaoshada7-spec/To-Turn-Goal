"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  Filter,
  Flame,
  Flag,
  Loader2,
  MessageSquarePlus,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { PacingBadge } from "@/components/PacingBadge";
import { ProgressPaceBar } from "@/components/ProgressPaceBar";
import { ConsistencyHeatmap } from "@/components/ConsistencyHeatmap";
import { GoalFormModal } from "@/components/GoalFormModal";
import { ConfirmModal } from "@/components/ConfirmModal";
import { useToast } from "@/components/ToastProvider";
import {
  addDaysToKey,
  diffCalendarDays,
  formatRelativeCountdown,
  formatShortDate,
  toDateKey,
} from "@/lib/dates";
import { computeGoalMetrics } from "@/lib/strategy";
import { computeHabitStats } from "@/lib/habits";
import {
  getCache,
  invalidateRelatedCaches,
  setCache,
} from "@/lib/client-cache";
import type {
  GoalMetrics,
  GoalStatus,
  HabitFrequency,
  HabitStats,
  LifeAreaDTO,
  Priority,
  ProgressMode,
} from "@/lib/types";

interface StepItem {
  id: string;
  goalId: string;
  milestoneId: string | null;
  title: string;
  dueDate: string | null;
  isCompleted: boolean;
  priority: Priority;
}

interface MilestoneItem {
  id: string;
  goalId: string;
  title: string;
  targetDate: string;
  isCompleted: boolean;
  steps?: StepItem[];
}

interface HabitItem {
  id: string;
  goalId: string;
  title: string;
  frequency: HabitFrequency;
  targetPerWeek: number;
  isActive: boolean;
  logs: { id: string; date: string; completed: boolean }[];
  stats: HabitStats;
}

interface CheckInItem {
  id: string;
  date: string;
  progressSnapshot: number;
  confidence: number;
  wins: string;
  blockers: string;
  strategyAdjustment: string;
}

interface GoalWorkspaceData {
  id: string;
  lifeAreaId: string | null;
  lifeArea: LifeAreaDTO | null;
  title: string;
  description: string;
  why: string;
  strategyNotes: string;
  startDate: string;
  deadline: string;
  progressMode: ProgressMode;
  currentValue: number;
  targetValue: number;
  unit: string;
  status: GoalStatus;
  priority: Priority;
  todayKey?: string;
  milestones: MilestoneItem[];
  steps: StepItem[];
  habits: HabitItem[];
  checkIns: CheckInItem[];
  metrics: GoalMetrics;
}

type WorkspaceTab = "plan" | "habits" | "strategy";

function recomputeGoal(next: GoalWorkspaceData): GoalWorkspaceData {
  const refToday = next.todayKey || toDateKey();
  return {
    ...next,
    metrics: computeGoalMetrics(next, refToday),
    habits: next.habits.map((h) => ({
      ...h,
      stats: computeHabitStats(h.logs, h.frequency, h.targetPerWeek, refToday),
    })),
  };
}

export default function GoalWorkspacePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const goalId = params?.id;
  const cacheKey = goalId ? `goal:${goalId}` : "";

  const [goal, setGoal] = useState<GoalWorkspaceData | null>(() =>
    cacheKey ? getCache<GoalWorkspaceData>(cacheKey) ?? null : null
  );
  const [loading, setLoading] = useState(() =>
    cacheKey ? !getCache<GoalWorkspaceData>(cacheKey) : true
  );
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<WorkspaceTab>("plan");
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingGoal, setDeletingGoal] = useState(false);

  // Numeric quick editor
  const [numericInput, setNumericInput] = useState(() =>
    goal ? String(goal.currentValue) : ""
  );
  const numericDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Milestone form
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneDate, setMilestoneDate] = useState(addDaysToKey(toDateKey(), 30));

  // Step form
  const [stepTitle, setStepTitle] = useState("");
  const [stepMilestoneId, setStepMilestoneId] = useState("");
  const [stepDueDate, setStepDueDate] = useState("");
  const [stepPriority, setStepPriority] = useState<Priority>("MEDIUM");

  // Habit form
  const [habitTitle, setHabitTitle] = useState("");
  const [habitFrequency, setHabitFrequency] = useState<HabitFrequency>("DAILY");
  const [habitTargetPerWeek, setHabitTargetPerWeek] = useState(3);

  // Strategy Playbook
  const [playbook, setPlaybook] = useState(() => goal?.strategyNotes ?? "");
  const [savingPlaybook, setSavingPlaybook] = useState(false);
  const [playbookSavedAt, setPlaybookSavedAt] = useState<string | null>(null);

  // Check-in form
  const [confidence, setConfidence] = useState(4);
  const [wins, setWins] = useState("");
  const [blockers, setBlockers] = useState("");
  const [adjustment, setAdjustment] = useState("");
  const [savingCheckIn, setSavingCheckIn] = useState(false);

  // Action Steps filters
  const [stepStatusFilter, setStepStatusFilter] = useState<"ALL" | "TODO" | "DONE">("ALL");
  const [stepMilestoneFilter, setStepMilestoneFilter] = useState<string>("ALL");
  const [stepPriorityFilter, setStepPriorityFilter] = useState<"ALL" | Priority>("ALL");
  const [stepDueFilter, setStepDueFilter] = useState<
    "ALL" | "OVERDUE" | "TODAY" | "NEXT_7_DAYS" | "NO_DATE"
  >("ALL");

  const commitGoalState = useCallback(
    (updater: (prev: GoalWorkspaceData) => GoalWorkspaceData, invalidateOthers = true) => {
      setGoal((prev) => {
        if (!prev) return prev;
        const next = recomputeGoal(updater(prev));
        if (cacheKey) setCache(cacheKey, next);
        return next;
      });
      if (invalidateOthers) {
        invalidateRelatedCaches("dashboard", "goals", "timeline", "habits");
      }
    },
    [cacheKey]
  );

  const loadGoal = useCallback(async () => {
    if (!goalId) return;
    const cached = getCache<GoalWorkspaceData>(`goal:${goalId}`);
    if (cached) {
      setGoal(cached);
      setNumericInput(String(cached.currentValue));
      setPlaybook(cached.strategyNotes);
      setLoading(false);
    }
    try {
      const res = await fetch(`/api/goals/${goalId}`, { cache: "no-store" });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (res.ok) {
        const data: GoalWorkspaceData = await res.json();
        setGoal(data);
        setCache(`goal:${goalId}`, data);
        setNumericInput(String(data.currentValue));
        setPlaybook(data.strategyNotes);
      }
    } finally {
      setLoading(false);
    }
  }, [goalId]);

  useEffect(() => {
    loadGoal();
    return () => {
      if (numericDebounceRef.current) clearTimeout(numericDebounceRef.current);
    };
  }, [loadGoal]);

  const activeTodayKey = goal?.todayKey || toDateKey();

  const last7Days = useMemo(() => {
    const list: { key: string; label: string }[] = [];
    for (let i = -6; i <= 0; i++) {
      const key = addDaysToKey(activeTodayKey, i);
      const d = new Date(`${key}T12:00:00`);
      list.push({
        key,
        label: d.toLocaleDateString("en-US", { weekday: "short" }).slice(0, 2),
      });
    }
    return list;
  }, [activeTodayKey]);

  const goalHeatmapCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!goal) return counts;
    for (const h of goal.habits) {
      for (const l of h.logs) {
        if (l.completed) {
          counts[l.date] = (counts[l.date] ?? 0) + 1;
        }
      }
    }
    return counts;
  }, [goal]);

  const stepCounts = useMemo(() => {
    const all = goal?.steps ?? [];
    const done = all.filter((s) => s.isCompleted).length;
    return { total: all.length, todo: all.length - done, done };
  }, [goal]);

  const filteredSteps = useMemo(() => {
    if (!goal) return [];
    return goal.steps.filter((s) => {
      if (stepStatusFilter === "TODO" && s.isCompleted) return false;
      if (stepStatusFilter === "DONE" && !s.isCompleted) return false;

      if (stepMilestoneFilter === "NONE" && s.milestoneId) return false;
      if (
        stepMilestoneFilter !== "ALL" &&
        stepMilestoneFilter !== "NONE" &&
        s.milestoneId !== stepMilestoneFilter
      ) {
        return false;
      }

      if (stepPriorityFilter !== "ALL" && s.priority !== stepPriorityFilter) {
        return false;
      }

      if (stepDueFilter !== "ALL") {
        if (stepDueFilter === "NO_DATE") {
          if (s.dueDate) return false;
        } else {
          if (!s.dueDate) return false;
          const diff = diffCalendarDays(activeTodayKey, s.dueDate);
          if (stepDueFilter === "OVERDUE" && (s.isCompleted || diff >= 0)) return false;
          if (stepDueFilter === "TODAY" && diff !== 0) return false;
          if (stepDueFilter === "NEXT_7_DAYS" && (diff < 0 || diff > 7)) return false;
        }
      }

      return true;
    });
  }, [
    goal,
    stepStatusFilter,
    stepMilestoneFilter,
    stepPriorityFilter,
    stepDueFilter,
    activeTodayKey,
  ]);

  const hasActiveStepFilters =
    stepStatusFilter !== "ALL" ||
    stepMilestoneFilter !== "ALL" ||
    stepPriorityFilter !== "ALL" ||
    stepDueFilter !== "ALL";

  const resetStepFilters = () => {
    setStepStatusFilter("ALL");
    setStepMilestoneFilter("ALL");
    setStepPriorityFilter("ALL");
    setStepDueFilter("ALL");
  };

  const updateGoalField = async (
    patch: Record<string, unknown>,
    successTitle?: string
  ) => {
    if (!goal) return;
    const prevSnapshot = goal;

    // Instant optimistic update for local fields
    commitGoalState((curr) => ({
      ...curr,
      ...(patch as Partial<GoalWorkspaceData>),
    }));

    try {
      const res = await fetch(`/api/goals/${goal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed");
      const updated: GoalWorkspaceData = await res.json();
      setGoal(updated);
      if (cacheKey) setCache(cacheKey, updated);
      setNumericInput(String(updated.currentValue));
      if (successTitle) {
        toast({ title: successTitle, variant: "success" });
      }
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      setNumericInput(String(prevSnapshot.currentValue));
      toast({
        title: "Could not update goal",
        description: "Reverted change. Please try again.",
        variant: "error",
      });
    }
  };

  const handleNumericChangeInstant = (nextVal: number) => {
    if (!goal) return;
    const clamped = Math.max(0, nextVal);
    setNumericInput(String(clamped));
    commitGoalState((curr) => ({ ...curr, currentValue: clamped }));

    if (numericDebounceRef.current) clearTimeout(numericDebounceRef.current);
    const targetGoalId = goal.id;
    numericDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/goals/${targetGoalId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentValue: clamped }),
        });
        if (!res.ok) throw new Error("Failed");
        const updated: GoalWorkspaceData = await res.json();
        setGoal(updated);
        if (cacheKey) setCache(cacheKey, updated);
      } catch {
        toast({
          title: "Could not save numeric progress",
          description: "Please retry.",
          variant: "error",
        });
      }
    }, 350);
  };

  const handleConfirmDeleteGoal = async () => {
    if (!goal) return;
    const deletedId = goal.id;
    const deletedTitle = goal.title;
    setDeletingGoal(true);
    try {
      const res = await fetch(`/api/goals/${deletedId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
      invalidateRelatedCaches("dashboard", "goals", "timeline", "habits", "settings-overview", `goal:${deletedId}`);
      setConfirmDeleteOpen(false);
      router.push("/goals");
      toast({
        title: "Moved goal to Trash",
        description: deletedTitle,
        variant: "info",
        durationMs: 8000,
        action: {
          label: "Undo",
          onClick: async () => {
            const restoreRes = await fetch(`/api/goals/${deletedId}/restore`, {
              method: "POST",
            });
            if (restoreRes.ok) {
              invalidateRelatedCaches("dashboard", "goals", "timeline", "habits", "settings-overview", `goal:${deletedId}`);
              toast({ title: "Goal restored", variant: "success" });
              window.dispatchEvent(new CustomEvent("goal-data-changed"));
              router.push(`/goals/${deletedId}`);
            } else {
              toast({ title: "Could not restore goal", variant: "error" });
            }
          },
        },
      });
    } catch {
      toast({
        title: "Could not delete goal",
        variant: "error",
      });
    } finally {
      setDeletingGoal(false);
    }
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal || !milestoneTitle.trim()) return;
    const title = milestoneTitle.trim();
    const targetDate = milestoneDate;
    const tempId = `temp-ms-${Date.now()}`;
    const prevSnapshot = goal;

    setMilestoneTitle("");
    commitGoalState((curr) => ({
      ...curr,
      milestones: [
        ...curr.milestones,
        {
          id: tempId,
          goalId: curr.id,
          title,
          targetDate,
          isCompleted: false,
        },
      ].sort((a, b) => a.targetDate.localeCompare(b.targetDate)),
    }));

    try {
      const res = await fetch(`/api/goals/${goal.id}/milestones`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, targetDate }),
      });
      if (!res.ok) throw new Error("Failed");
      const created: MilestoneItem = await res.json();
      commitGoalState(
        (curr) => ({
          ...curr,
          milestones: curr.milestones.map((m) => (m.id === tempId ? created : m)),
        }),
        false
      );
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      setMilestoneTitle(title);
      toast({ title: "Could not add milestone", variant: "error" });
    }
  };

  const toggleMilestone = async (m: MilestoneItem) => {
    if (!goal || m.id.startsWith("temp-")) return;
    const prevSnapshot = goal;
    const nextVal = !m.isCompleted;

    commitGoalState((curr) => ({
      ...curr,
      milestones: curr.milestones.map((item) =>
        item.id === m.id ? { ...item, isCompleted: nextVal } : item
      ),
    }));

    try {
      const res = await fetch(`/api/milestones/${m.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: nextVal }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      toast({ title: "Could not update milestone", variant: "error" });
    }
  };

  const deleteMilestone = async (id: string) => {
    if (!goal || id.startsWith("temp-")) return;
    const prevSnapshot = goal;

    if (stepMilestoneFilter === id) {
      setStepMilestoneFilter("ALL");
    }

    commitGoalState((curr) => ({
      ...curr,
      milestones: curr.milestones.filter((m) => m.id !== id),
      steps: curr.steps.map((s) =>
        s.milestoneId === id ? { ...s, milestoneId: null } : s
      ),
    }));

    try {
      const res = await fetch(`/api/milestones/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      toast({ title: "Could not delete milestone", variant: "error" });
    }
  };

  const handleAddStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal || !stepTitle.trim()) return;
    const title = stepTitle.trim();
    const milestoneId = stepMilestoneId || null;
    const dueDate = stepDueDate || null;
    const priority = stepPriority;
    const tempId = `temp-step-${Date.now()}`;
    const prevSnapshot = goal;

    setStepTitle("");
    setStepDueDate("");

    commitGoalState((curr) => ({
      ...curr,
      steps: [
        ...curr.steps,
        {
          id: tempId,
          goalId: curr.id,
          milestoneId,
          title,
          dueDate,
          isCompleted: false,
          priority,
        },
      ],
    }));

    try {
      const res = await fetch(`/api/goals/${goal.id}/steps`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, milestoneId, dueDate, priority }),
      });
      if (!res.ok) throw new Error("Failed");
      const created: StepItem = await res.json();
      commitGoalState(
        (curr) => ({
          ...curr,
          steps: curr.steps.map((s) => (s.id === tempId ? created : s)),
        }),
        false
      );
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      setStepTitle(title);
      toast({ title: "Could not add action step", variant: "error" });
    }
  };

  const toggleStep = async (step: StepItem) => {
    if (!goal || step.id.startsWith("temp-")) return;
    const prevSnapshot = goal;
    const nextVal = !step.isCompleted;

    commitGoalState((curr) => ({
      ...curr,
      steps: curr.steps.map((s) =>
        s.id === step.id ? { ...s, isCompleted: nextVal } : s
      ),
    }));

    try {
      const res = await fetch(`/api/steps/${step.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: nextVal }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      toast({ title: "Could not update step", variant: "error" });
    }
  };

  const deleteStep = async (id: string) => {
    if (!goal || id.startsWith("temp-")) return;
    const prevSnapshot = goal;

    commitGoalState((curr) => ({
      ...curr,
      steps: curr.steps.filter((s) => s.id !== id),
    }));

    try {
      const res = await fetch(`/api/steps/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      toast({ title: "Could not delete step", variant: "error" });
    }
  };

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal || !habitTitle.trim()) return;
    const title = habitTitle.trim();
    const frequency = habitFrequency;
    const targetPerWeek = frequency === "DAILY" ? 7 : habitTargetPerWeek;
    const tempId = `temp-habit-${Date.now()}`;
    const prevSnapshot = goal;

    setHabitTitle("");
    commitGoalState((curr) => ({
      ...curr,
      habits: [
        ...curr.habits,
        {
          id: tempId,
          goalId: curr.id,
          title,
          frequency,
          targetPerWeek,
          isActive: true,
          logs: [],
          stats: {
            currentStreak: 0,
            longestStreak: 0,
            completedToday: false,
            completionsThisWeek: 0,
            totalCompletions: 0,
            consistency30d: 0,
          },
        },
      ],
    }));

    try {
      const res = await fetch(`/api/goals/${goal.id}/habits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, frequency, targetPerWeek }),
      });
      if (!res.ok) throw new Error("Failed");
      const created: HabitItem = await res.json();
      commitGoalState(
        (curr) => ({
          ...curr,
          habits: curr.habits.map((h) => (h.id === tempId ? created : h)),
        }),
        false
      );
      toast({ title: "Habit added", variant: "success" });
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      setHabitTitle(title);
      toast({ title: "Could not add habit", variant: "error" });
    }
  };

  const toggleHabitDate = async (
    habit: HabitItem,
    dateKey: string,
    currentlyDone: boolean
  ) => {
    if (!goal || habit.id.startsWith("temp-")) return;
    const prevSnapshot = goal;
    const nextVal = !currentlyDone;

    commitGoalState((curr) => ({
      ...curr,
      habits: curr.habits.map((h) => {
        if (h.id !== habit.id) return h;
        const filtered = h.logs.filter((l) => l.date !== dateKey);
        return {
          ...h,
          logs: [...filtered, { id: `opt-${dateKey}`, date: dateKey, completed: nextVal }],
        };
      }),
    }));

    try {
      const res = await fetch(`/api/habits/${habit.id}/log`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: dateKey, completed: nextVal }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      toast({ title: "Could not update habit log", variant: "error" });
    }
  };

  const deleteHabit = async (id: string) => {
    if (!goal || id.startsWith("temp-")) return;
    const prevSnapshot = goal;

    commitGoalState((curr) => ({
      ...curr,
      habits: curr.habits.filter((h) => h.id !== id),
    }));

    try {
      const res = await fetch(`/api/habits/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      toast({ title: "Could not delete habit", variant: "error" });
    }
  };

  const handleSavePlaybook = async () => {
    if (!goal) return;
    setSavingPlaybook(true);
    try {
      await updateGoalField(
        { strategyNotes: playbook },
        "Strategy playbook saved"
      );
      setPlaybookSavedAt(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      );
    } finally {
      setSavingPlaybook(false);
    }
  };

  const handleCreateCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal) return;
    setSavingCheckIn(true);
    try {
      const res = await fetch(`/api/goals/${goal.id}/checkins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confidence,
          wins: wins.trim(),
          blockers: blockers.trim(),
          strategyAdjustment: adjustment.trim(),
        }),
      });
      if (res.ok) {
        const created: CheckInItem = await res.json();
        setWins("");
        setBlockers("");
        setAdjustment("");
        commitGoalState((curr) => ({
          ...curr,
          checkIns: [created, ...curr.checkIns],
        }));
        toast({ title: "Check-in logged", variant: "success" });
      } else {
        toast({ title: "Could not save check-in", variant: "error" });
      }
    } finally {
      setSavingCheckIn(false);
    }
  };

  const deleteCheckIn = async (id: string) => {
    if (!goal) return;
    const prevSnapshot = goal;

    commitGoalState((curr) => ({
      ...curr,
      checkIns: curr.checkIns.filter((c) => c.id !== id),
    }));

    try {
      const res = await fetch(`/api/checkins/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setGoal(prevSnapshot);
      if (cacheKey) setCache(cacheKey, prevSnapshot);
      toast({ title: "Could not delete check-in", variant: "error" });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]" />
        <div className="h-64 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]" />
      </div>
    );
  }

  if (notFound || !goal) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-[#111113]">
        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Goal not found.
        </p>
        <Link
          href="/goals"
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to All Goals
        </Link>
      </div>
    );
  }

  const milestoneNameMap = new Map(goal.milestones.map((m) => [m.id, m.title]));

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Link
            href="/goals"
            className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Goals
          </Link>
          <span>/</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: goal.lifeArea?.color ?? "#71717a" }}
            />
            {goal.lifeArea?.name ?? "Uncategorized"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={goal.status}
            onChange={(e) =>
              updateGoalField(
                { status: e.target.value },
                `Status updated to ${e.target.value}`
              )
            }
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <option value="ACTIVE">Status: Active</option>
            <option value="PAUSED">Status: Paused</option>
            <option value="COMPLETED">Status: Completed</option>
            <option value="ARCHIVED">Status: Archived</option>
          </select>

          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            aria-label="Delete goal"
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:border-zinc-800 dark:bg-zinc-900 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Formula Header Card */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#111113]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <PacingBadge status={goal.metrics.pacingStatus} />
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                {goal.priority} PRIORITY
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {goal.title}
            </h1>
            {goal.why && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  Why:
                </span>{" "}
                {goal.why}
              </p>
            )}
          </div>

          {goal.progressMode === "NUMERIC" ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Numeric Progress ({goal.unit || "units"})
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleNumericChangeInstant(goal.currentValue - 1)
                  }
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  -1
                </button>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={numericInput}
                  onChange={(e) => setNumericInput(e.target.value)}
                  onBlur={() => {
                    const val = Math.max(0, Number(numericInput) || 0);
                    if (val !== goal.currentValue) {
                      handleNumericChangeInstant(val);
                    }
                  }}
                  className="w-20 rounded-md border border-zinc-200 bg-white px-2 py-1 text-center text-sm font-semibold dark:border-zinc-700 dark:bg-zinc-800"
                />
                <span className="text-xs text-zinc-500">
                  / {goal.targetValue} {goal.unit}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleNumericChangeInstant(goal.currentValue + 1)
                  }
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  +1
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-right dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Action Plan Completion
              </div>
              <div className="mt-0.5 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {goal.metrics.stepsSummary.completed} /{" "}
                {goal.metrics.stepsSummary.total} steps
              </div>
            </div>
          )}
        </div>

        <div className="mt-5">
          <ProgressPaceBar
            actualProgress={goal.metrics.actualProgress}
            expectedProgress={goal.metrics.expectedProgress}
            pacingStatus={goal.metrics.pacingStatus}
            heightClass="h-2.5"
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-zinc-100 pt-4 text-xs sm:grid-cols-3 dark:border-zinc-800/80">
          <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
            <Calendar className="h-4 w-4 text-zinc-400" />
            <span>
              {formatShortDate(goal.startDate)} →{" "}
              <strong className="text-zinc-900 dark:text-zinc-200">
                {formatShortDate(goal.deadline)}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
            <Clock className="h-4 w-4 text-zinc-400" />
            <span>
              {formatRelativeCountdown(
                goal.metrics.daysRemaining,
                goal.status === "COMPLETED"
              )}{" "}
              (Day {goal.metrics.elapsedDays} of {goal.metrics.totalDays})
            </span>
          </div>
          <div className="flex items-center gap-2 text-zinc-600 sm:justify-end dark:text-zinc-400">
            <Flag className="h-4 w-4 text-zinc-400" />
            <span>
              Required pace:{" "}
              <strong className="text-zinc-900 dark:text-zinc-200">
                {goal.metrics.requiredPaceLabel}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Workspace Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
        {(
          [
            { key: "plan", label: `Plan (${goal.milestones.length} milestones · ${goal.steps.length} steps)` },
            { key: "habits", label: `Habits & Consistency (${goal.habits.length})` },
            { key: "strategy", label: `Strategy & Check-ins (${goal.checkIns.length})` },
          ] as { key: WorkspaceTab; label: string }[]
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`shrink-0 border-b-2 px-4 py-2.5 text-xs font-medium transition ${
              tab === item.key
                ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PLAN */}
      {tab === "plan" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Milestones */}
          <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 lg:col-span-2 dark:border-zinc-800 dark:bg-[#111113]">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Milestones
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Break your deadline into intermediate checkpoints.
              </p>
            </div>

            <form onSubmit={handleAddMilestone} className="space-y-2">
              <input
                type="text"
                value={milestoneTitle}
                onChange={(e) => setMilestoneTitle(e.target.value)}
                placeholder="New milestone..."
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={milestoneDate}
                  onChange={(e) => setMilestoneDate(e.target.value)}
                  className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </form>

            {goal.milestones.length === 0 ? (
              <p className="py-4 text-xs text-zinc-400">
                No milestones yet. Add your first checkpoint above.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {goal.milestones.map((m) => {
                  const linkedSteps = goal.steps.filter((s) => s.milestoneId === m.id);
                  const doneSteps = linkedSteps.filter((s) => s.isCompleted).length;
                  const isTemp = m.id.startsWith("temp-");
                  return (
                    <li
                      key={m.id}
                      className="flex items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <button
                        type="button"
                        disabled={isTemp}
                        onClick={() => toggleMilestone(m)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left disabled:opacity-60"
                      >
                        {m.isCompleted ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-600" />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-medium ${
                              m.isCompleted
                                ? "text-zinc-400 line-through"
                                : "text-zinc-800 dark:text-zinc-200"
                            }`}
                          >
                            {m.title}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Target: {formatShortDate(m.targetDate)}
                            {linkedSteps.length > 0
                              ? ` · ${doneSteps}/${linkedSteps.length} steps`
                              : ""}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={isTemp}
                          onClick={() =>
                            setStepMilestoneFilter((curr) =>
                              curr === m.id ? "ALL" : m.id
                            )
                          }
                          aria-label={`Filter steps by ${m.title}`}
                          title={
                            stepMilestoneFilter === m.id
                              ? "Clear milestone filter"
                              : "Filter steps by this milestone"
                          }
                          className={`rounded p-1 transition disabled:opacity-40 ${
                            stepMilestoneFilter === m.id
                              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                              : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                          }`}
                        >
                          <Filter className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isTemp}
                          onClick={() => deleteMilestone(m.id)}
                          className="rounded p-1 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-40"
                          title="Delete milestone"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Action Steps */}
          <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 lg:col-span-3 dark:border-zinc-800 dark:bg-[#111113]">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Action Steps
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Concrete tasks that move this goal forward.
              </p>
            </div>

            <form
              onSubmit={handleAddStep}
              className="space-y-2.5 rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800/80 dark:bg-zinc-900/50"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={stepTitle}
                  onChange={(e) => setStepTitle(e.target.value)}
                  placeholder="Add an action step..."
                  className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Step
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                    Assign milestone
                  </label>
                  <select
                    aria-label="Assign milestone"
                    value={stepMilestoneId}
                    onChange={(e) => setStepMilestoneId(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="">No milestone</option>
                    {goal.milestones.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                    Due date
                  </label>
                  <input
                    aria-label="Step due date"
                    type="date"
                    value={stepDueDate}
                    onChange={(e) => setStepDueDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                    Priority
                  </label>
                  <select
                    aria-label="New step priority"
                    value={stepPriority}
                    onChange={(e) => setStepPriority(e.target.value as Priority)}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="HIGH">High Priority</option>
                    <option value="MEDIUM">Medium Priority</option>
                    <option value="LOW">Low Priority</option>
                  </select>
                </div>
              </div>
            </form>

            {/* Action Steps Filter Bar */}
            {goal.steps.length > 0 && (
              <div className="space-y-2 border-y border-zinc-100 py-3 dark:border-zinc-800/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900">
                    {(
                      [
                        { value: "ALL", label: `All (${stepCounts.total})` },
                        { value: "TODO", label: `To Do (${stepCounts.todo})` },
                        { value: "DONE", label: `Done (${stepCounts.done})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setStepStatusFilter(opt.value)}
                        className={`rounded-md px-2 py-1 font-medium transition ${
                          stepStatusFilter === opt.value
                            ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                            : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {hasActiveStepFilters && (
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span>
                        Showing {filteredSteps.length} of {goal.steps.length}
                      </span>
                      <button
                        type="button"
                        onClick={resetStepFilters}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-0.5 font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        <X className="h-3 w-3" /> Reset filters
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <select
                    aria-label="Filter by milestone"
                    value={stepMilestoneFilter}
                    onChange={(e) => setStepMilestoneFilter(e.target.value)}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ALL">Filter: All Milestones</option>
                    <option value="NONE">Filter: No Milestone</option>
                    {goal.milestones.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by priority"
                    value={stepPriorityFilter}
                    onChange={(e) =>
                      setStepPriorityFilter(e.target.value as "ALL" | Priority)
                    }
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ALL">Filter: All Priorities</option>
                    <option value="HIGH">High Priority</option>
                    <option value="MEDIUM">Medium Priority</option>
                    <option value="LOW">Low Priority</option>
                  </select>

                  <select
                    aria-label="Filter by due date"
                    value={stepDueFilter}
                    onChange={(e) =>
                      setStepDueFilter(
                        e.target.value as
                          | "ALL"
                          | "OVERDUE"
                          | "TODAY"
                          | "NEXT_7_DAYS"
                          | "NO_DATE"
                      )
                    }
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ALL">Filter: Any Due Date</option>
                    <option value="OVERDUE">Overdue</option>
                    <option value="TODAY">Due Today</option>
                    <option value="NEXT_7_DAYS">Next 7 Days</option>
                    <option value="NO_DATE">No Due Date</option>
                  </select>
                </div>
              </div>
            )}

            {goal.steps.length === 0 ? (
              <p className="py-4 text-xs text-zinc-400">
                No action steps yet. Add your next concrete step above.
              </p>
            ) : filteredSteps.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-200 py-6 text-center dark:border-zinc-800">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No action steps match these filters.
                </p>
                <button
                  type="button"
                  onClick={resetStepFilters}
                  className="mt-2 inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {filteredSteps.map((step) => {
                  const isTemp = step.id.startsWith("temp-");
                  return (
                    <li
                      key={step.id}
                      className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <button
                        type="button"
                        disabled={isTemp}
                        onClick={() => toggleStep(step)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left disabled:opacity-60"
                      >
                        {step.isCompleted ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300 hover:text-zinc-500 dark:text-zinc-600" />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`text-sm ${
                              step.isCompleted
                                ? "text-zinc-400 line-through"
                                : "text-zinc-800 dark:text-zinc-200"
                            }`}
                          >
                            {step.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                            {step.milestoneId && milestoneNameMap.has(step.milestoneId) && (
                              <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">
                                {milestoneNameMap.get(step.milestoneId)}
                              </span>
                            )}
                            {step.dueDate && (
                              <span>Due {formatShortDate(step.dueDate)}</span>
                            )}
                            <span
                              className={
                                step.priority === "HIGH"
                                  ? "font-medium text-amber-600 dark:text-amber-400"
                                  : step.priority === "MEDIUM"
                                  ? "text-zinc-500 dark:text-zinc-400"
                                  : "text-zinc-400 dark:text-zinc-500"
                              }
                            >
                              {step.priority === "HIGH"
                                ? "High"
                                : step.priority === "MEDIUM"
                                ? "Medium"
                                : "Low"}
                            </span>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={isTemp}
                        onClick={() => deleteStep(step.id)}
                        className="rounded p-1 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-40"
                        title="Delete step"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: HABITS & CONSISTENCY */}
      {tab === "habits" && (
        <div className="space-y-6">
          <ConsistencyHeatmap
            dateCounts={goalHeatmapCounts}
            title={`Habit Consistency — ${goal.title}`}
          />

          <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Recurring Actions & Routines
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Add daily or weekly habits that keep you consistently moving toward this goal.
              </p>
            </div>

            <form
              onSubmit={handleAddHabit}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={habitTitle}
                onChange={(e) => setHabitTitle(e.target.value)}
                placeholder="e.g., Practice 30 min daily, Weekly portfolio review..."
                className="min-w-[240px] flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
              />
              <select
                value={habitFrequency}
                onChange={(e) =>
                  setHabitFrequency(e.target.value as HabitFrequency)
                }
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly Target</option>
              </select>
              {habitFrequency === "WEEKLY" && (
                <select
                  value={habitTargetPerWeek}
                  onChange={(e) => setHabitTargetPerWeek(Number(e.target.value))}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}x / week
                    </option>
                  ))}
                </select>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
              >
                <Plus className="h-3.5 w-3.5" /> Add Habit
              </button>
            </form>

            {goal.habits.length === 0 ? (
              <p className="py-4 text-xs text-zinc-400">
                No habits linked to this goal yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {goal.habits.map((habit) => {
                  const completedSet = new Set(
                    habit.logs.filter((l) => l.completed).map((l) => l.date)
                  );
                  const isTemp = habit.id.startsWith("temp-");
                  return (
                    <div
                      key={habit.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {habit.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                          <span>
                            {habit.frequency === "DAILY"
                              ? "Daily"
                              : `${habit.stats.completionsThisWeek}/${habit.targetPerWeek} this week`}
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
                            <Flame className="h-3.5 w-3.5 text-amber-500" />
                            Streak: {habit.stats.currentStreak}
                            {habit.frequency === "WEEKLY" ? "w" : "d"} (best{" "}
                            {habit.stats.longestStreak}
                            {habit.frequency === "WEEKLY" ? "w" : "d"})
                          </span>
                          <span>30d: {habit.stats.consistency30d}%</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {last7Days.map((d) => {
                          const done = completedSet.has(d.key);
                          return (
                            <button
                              key={d.key}
                              type="button"
                              disabled={isTemp}
                              onClick={() => toggleHabitDate(habit, d.key, done)}
                              title={d.key}
                              className={`flex h-8 w-8 flex-col items-center justify-center rounded-lg border text-[10px] font-medium transition disabled:opacity-50 ${
                                done
                                  ? "border-emerald-500 bg-emerald-500 text-white"
                                  : "border-zinc-200 bg-zinc-50 text-zinc-500 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                              }`}
                            >
                              <span>{d.label}</span>
                              {done && <Check className="h-2.5 w-2.5" />}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          disabled={isTemp}
                          onClick={() => deleteHabit(habit.id)}
                          className="ml-2 rounded p-1.5 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-40"
                          title="Delete habit"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: STRATEGY & CHECK-INS */}
      {tab === "strategy" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Strategy Playbook */}
          <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 lg:col-span-2 dark:border-zinc-800 dark:bg-[#111113]">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Strategy Playbook
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Your living operating rules and key levers.
                </p>
              </div>
              {playbookSavedAt && (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  Saved {playbookSavedAt}
                </span>
              )}
            </div>

            <textarea
              rows={12}
              value={playbook}
              onChange={(e) => setPlaybook(e.target.value)}
              placeholder="Write your core strategy, non-negotiable rules, and adjustments..."
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm leading-relaxed text-zinc-800 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            />

            <button
              type="button"
              onClick={handleSavePlaybook}
              disabled={savingPlaybook}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {savingPlaybook ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {savingPlaybook ? "Saving..." : "Save Playbook"}
            </button>
          </section>

          {/* Check-ins & Strategy Log */}
          <section className="space-y-5 lg:col-span-3">
            <form
              onSubmit={handleCreateCheckIn}
              className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Log a Strategy Check-in
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Reflect on what worked, blockers, and how you are adapting your plan (snapshots {goal.metrics.actualProgress}%).
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Confidence in hitting deadline (1–5)
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setConfidence(n)}
                      className={`h-8 w-9 rounded-lg border text-xs font-semibold transition ${
                        confidence === n
                          ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                          : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Wins / What worked
                  </label>
                  <textarea
                    rows={2}
                    value={wins}
                    onChange={(e) => setWins(e.target.value)}
                    placeholder="Momentum, completed milestones..."
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Blockers / Friction
                  </label>
                  <textarea
                    rows={2}
                    value={blockers}
                    onChange={(e) => setBlockers(e.target.value)}
                    placeholder="What slowed you down?"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Strategy Adjustment (What changes next?)
                </label>
                <textarea
                  rows={2}
                  value={adjustment}
                  onChange={(e) => setAdjustment(e.target.value)}
                  placeholder="How are you tuning the plan?"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>

              <button
                type="submit"
                disabled={savingCheckIn}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {savingCheckIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                )}
                {savingCheckIn ? "Logging..." : "Save Check-in"}
              </button>
            </form>

            {/* History Feed */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Strategy Evolution Log
              </h3>
              {goal.checkIns.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-center text-xs text-zinc-400 dark:border-zinc-800 dark:bg-[#111113]">
                  No check-ins yet. Log your first reflection above to track how your strategy evolves over time.
                </div>
              ) : (
                goal.checkIns.map((ci) => (
                  <div
                    key={ci.id}
                    className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {formatShortDate(ci.date)}
                        </span>
                        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                          Progress: {ci.progressSnapshot}%
                        </span>
                        <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                          Confidence: {ci.confidence}/5
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteCheckIn(ci.id)}
                        className="rounded p-1 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                        title="Delete check-in"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-3 space-y-2 text-xs leading-relaxed">
                      {ci.wins && (
                        <div>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            Wins:{" "}
                          </span>
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {ci.wins}
                          </span>
                        </div>
                      )}
                      {ci.blockers && (
                        <div>
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            Blockers:{" "}
                          </span>
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {ci.blockers}
                          </span>
                        </div>
                      )}
                      {ci.strategyAdjustment && (
                        <div>
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                            Adjustment:{" "}
                          </span>
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {ci.strategyAdjustment}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      <GoalFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={() => loadGoal()}
        initialGoal={{
          id: goal.id,
          lifeAreaId: goal.lifeAreaId,
          title: goal.title,
          description: goal.description,
          why: goal.why,
          strategyNotes: goal.strategyNotes,
          startDate: goal.startDate,
          deadline: goal.deadline,
          progressMode: goal.progressMode,
          currentValue: goal.currentValue,
          targetValue: goal.targetValue,
          unit: goal.unit,
          priority: goal.priority,
        }}
      />

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Move goal to Trash?"
        description={`"${goal.title}" will be moved to Recently Deleted in Settings. You can undo right away or restore it anytime later.`}
        confirmLabel="Move to Trash"
        variant="danger"
        loading={deletingGoal}
        onConfirm={handleConfirmDeleteGoal}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
