"use client";

import React, { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { addDaysToKey, formatInputDate, toDateKey } from "@/lib/dates";
import { getCache, invalidateRelatedCaches, setCache } from "@/lib/client-cache";
import { useToast } from "@/components/ToastProvider";
import type { LifeAreaDTO, Priority, ProgressMode } from "@/lib/types";

export interface EditableGoal {
  id: string;
  lifeAreaId: string | null;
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
  priority: Priority;
}

interface GoalFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (goalId?: string) => void;
  initialGoal?: EditableGoal | null;
}

export function GoalFormModal({
  open,
  onClose,
  onSaved,
  initialGoal,
}: GoalFormModalProps) {
  const { toast } = useToast();
  const [areas, setAreas] = useState<LifeAreaDTO[]>(() => getCache<LifeAreaDTO[]>("areas") ?? []);
  const [lifeAreaId, setLifeAreaId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [why, setWhy] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(toDateKey());
  const [deadline, setDeadline] = useState(addDaysToKey(toDateKey(), 90));
  const [progressMode, setProgressMode] = useState<ProgressMode>("AUTO_TASKS");
  const [currentValue, setCurrentValue] = useState("0");
  const [targetValue, setTargetValue] = useState("100");
  const [unit, setUnit] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [strategyNotes, setStrategyNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const cached = getCache<LifeAreaDTO[]>("areas");
    if (cached) {
      setAreas(cached);
      if (!initialGoal && cached.length > 0) {
        setLifeAreaId((prev) => prev || cached[0].id);
      }
    }
    fetch("/api/areas")
      .then((r) => r.json())
      .then((data: LifeAreaDTO[]) => {
        if (Array.isArray(data)) {
          setAreas(data);
          setCache("areas", data);
          if (!initialGoal && data.length > 0) {
            setLifeAreaId((prev) => prev || data[0].id);
          }
        }
      })
      .catch(() => {});
  }, [open, initialGoal]);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (initialGoal) {
      setLifeAreaId(initialGoal.lifeAreaId ?? "");
      setTitle(initialGoal.title);
      setWhy(initialGoal.why);
      setDescription(initialGoal.description);
      setStartDate(formatInputDate(initialGoal.startDate));
      setDeadline(formatInputDate(initialGoal.deadline));
      setProgressMode(initialGoal.progressMode);
      setCurrentValue(String(initialGoal.currentValue));
      setTargetValue(String(initialGoal.targetValue));
      setUnit(initialGoal.unit);
      setPriority(initialGoal.priority);
      setStrategyNotes(initialGoal.strategyNotes);
    } else {
      const today = toDateKey();
      setTitle("");
      setWhy("");
      setDescription("");
      setStartDate(today);
      setDeadline(addDaysToKey(today, 90));
      setProgressMode("AUTO_TASKS");
      setCurrentValue("0");
      setTargetValue("100");
      setUnit("");
      setPriority("MEDIUM");
      setStrategyNotes("");
    }
  }, [open, initialGoal]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!title.trim()) {
      setError("Please enter a goal title.");
      return;
    }
    if (deadline < startDate) {
      setError("Deadline must be on or after the start date.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        lifeAreaId: lifeAreaId || null,
        title: title.trim(),
        why: why.trim(),
        description: description.trim(),
        startDate,
        deadline,
        progressMode,
        currentValue: progressMode === "NUMERIC" ? Number(currentValue) || 0 : 0,
        targetValue:
          progressMode === "NUMERIC"
            ? Math.max(0.01, Number(targetValue) || 100)
            : 100,
        unit: progressMode === "NUMERIC" ? unit.trim() : "",
        priority,
        strategyNotes,
      };

      const res = await fetch(
        initialGoal ? `/api/goals/${initialGoal.id}` : "/api/goals",
        {
          method: initialGoal ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save goal");
        return;
      }

      invalidateRelatedCaches("dashboard", "goals", "timeline", `goal:${data.id}`);
      toast({
        title: initialGoal ? "Goal updated" : "Goal created",
        description: data.title,
        variant: "success",
      });
      onSaved(data.id);
      onClose();
    } catch {
      setError("Network error while saving goal");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="animate-modal-in max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-[#111113]">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              {initialGoal ? "Edit Goal" : "Create New Goal"}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Define your Goal + Deadline to shape your Strategy.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Life Area
              </label>
              <select
                value={lifeAreaId}
                onChange={(e) => setLifeAreaId(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="">Uncategorized</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="HIGH">High Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="LOW">Low Priority</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Goal Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Save $20,000 Emergency Fund or Run Half Marathon"
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Why It Matters (Your Motivation)
            </label>
            <input
              type="text"
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder="Why are you committing to this?"
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Start Date *
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Deadline *
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Progress Tracking Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setProgressMode("AUTO_TASKS")}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  progressMode === "AUTO_TASKS"
                    ? "border-zinc-900 bg-zinc-900/5 font-medium text-zinc-900 dark:border-zinc-100 dark:bg-zinc-100/10 dark:text-zinc-100"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
                }`}
              >
                <div className="font-medium">Auto from Steps</div>
                <div className="mt-0.5 text-[11px] opacity-75">
                  % updates as you check off action steps
                </div>
              </button>
              <button
                type="button"
                onClick={() => setProgressMode("NUMERIC")}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  progressMode === "NUMERIC"
                    ? "border-zinc-900 bg-zinc-900/5 font-medium text-zinc-900 dark:border-zinc-100 dark:bg-zinc-100/10 dark:text-zinc-100"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
                }`}
              >
                <div className="font-medium">Numeric Target</div>
                <div className="mt-0.5 text-[11px] opacity-75">
                  Track hours, money, pages, reps, etc.
                </div>
              </button>
            </div>
          </div>

          {progressMode === "NUMERIC" && (
            <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Current
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={currentValue}
                  onChange={(e) => setCurrentValue(e.target.value)}
                  className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Target *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Unit
                </label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="hours, USD..."
                  className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Initial Strategy Notes
            </label>
            <textarea
              rows={3}
              value={strategyNotes}
              onChange={(e) => setStrategyNotes(e.target.value)}
              placeholder="Core rules, weekly rhythm, key levers..."
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {saving
                ? "Saving..."
                : initialGoal
                ? "Save Changes"
                : "Create Goal"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
