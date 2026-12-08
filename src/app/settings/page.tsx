"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useTheme, type ThemeMode } from "@/components/ThemeProvider";
import { useToast } from "@/components/ToastProvider";
import { ConfirmModal } from "@/components/ConfirmModal";
import { formatShortDate } from "@/lib/dates";
import { getCache, invalidateRelatedCaches, setCache } from "@/lib/client-cache";
import type { LifeAreaDTO } from "@/lib/types";

const COLOR_SWATCHES = [
  "#10b981",
  "#6366f1",
  "#f59e0b",
  "#0ea5e9",
  "#ec4899",
  "#8b5cf6",
  "#ef4444",
  "#14b8a6",
];

const COMMON_TIMEZONES = [
  "Asia/Colombo",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Dubai",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
];

interface TrashedGoal {
  id: string;
  title: string;
  deletedAt: string | null;
  lifeArea: LifeAreaDTO | null;
}

interface SettingsOverviewCache {
  timezone: string;
  todayKey: string;
  areas: LifeAreaDTO[];
  trashedGoals: TrashedGoal[];
}

type ConfirmActionState =
  | { type: "delete-area"; area: LifeAreaDTO }
  | { type: "import-backup"; payload: unknown; fileName: string }
  | { type: "permanent-delete-goal"; goal: TrashedGoal }
  | null;

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const initialCache = getCache<SettingsOverviewCache>("settings-overview");

  const [areas, setAreas] = useState<LifeAreaDTO[]>(() => initialCache?.areas ?? []);
  const [trashedGoals, setTrashedGoals] = useState<TrashedGoal[]>(
    () => initialCache?.trashedGoals ?? []
  );
  const [timezone, setTimezone] = useState(() => initialCache?.timezone ?? "Asia/Colombo");
  const [todayKey, setTodayKey] = useState(() => initialCache?.todayKey ?? "");
  const [savingTimezone, setSavingTimezone] = useState(false);

  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaColor, setNewAreaColor] = useState(COLOR_SWATCHES[0]);
  const [importing, setImporting] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmActionState>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const syncOverviewCache = useCallback(
    (patch: Partial<SettingsOverviewCache>) => {
      const curr = getCache<SettingsOverviewCache>("settings-overview") ?? {
        timezone,
        todayKey,
        areas,
        trashedGoals,
      };
      setCache("settings-overview", { ...curr, ...patch });
    },
    [timezone, todayKey, areas, trashedGoals]
  );

  const loadAll = useCallback(async () => {
    const cached = getCache<SettingsOverviewCache>("settings-overview");
    if (cached) {
      setAreas(cached.areas);
      setTrashedGoals(cached.trashedGoals);
      setTimezone(cached.timezone);
      setTodayKey(cached.todayKey);
    }
    try {
      const res = await fetch("/api/settings/overview", { cache: "no-store" });
      if (res.ok) {
        const data: SettingsOverviewCache = await res.json();
        setAreas(data.areas);
        setTrashedGoals(data.trashedGoals);
        setTimezone(data.timezone);
        setTodayKey(data.todayKey);
        setCache("settings-overview", data);
        setCache("areas", data.areas);
      }
    } catch {
      // keep cached view
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveTimezone = async (nextTz: string) => {
    setSavingTimezone(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: nextTz.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Invalid timezone",
          description: data.error || "Please enter a valid IANA timezone.",
          variant: "error",
        });
        return;
      }
      setTimezone(data.timezone);
      setTodayKey(data.todayKey);
      syncOverviewCache({ timezone: data.timezone, todayKey: data.todayKey });
      invalidateRelatedCaches("dashboard", "goals", "timeline", "habits");
      toast({
        title: "Timezone updated",
        description: `${data.timezone} (Today: ${data.todayKey})`,
        variant: "success",
      });
      window.dispatchEvent(new CustomEvent("goal-data-changed"));
    } finally {
      setSavingTimezone(false);
    }
  };

  const handleUseDeviceTimezone = () => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected) {
      setTimezone(detected);
      handleSaveTimezone(detected);
    }
  };

  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newAreaName.trim();
    if (!name) return;
    const tempId = `temp-area-${Date.now()}`;
    const prevAreas = areas;

    const optimisticArea: LifeAreaDTO = {
      id: tempId,
      name,
      color: newAreaColor,
      icon: "target",
      sortOrder: areas.length,
      goalCount: 0,
    };

    const nextAreas = [...areas, optimisticArea];
    setNewAreaName("");
    setAreas(nextAreas);
    syncOverviewCache({ areas: nextAreas });

    try {
      const res = await fetch("/api/areas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color: newAreaColor }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not create Life Area");
      }
      const finalized = nextAreas.map((a) =>
        a.id === tempId ? { ...data, goalCount: 0 } : a
      );
      setAreas(finalized);
      syncOverviewCache({ areas: finalized });
      setCache("areas", finalized);
      toast({ title: `Added Life Area "${data.name}"`, variant: "success" });
    } catch (err) {
      setAreas(prevAreas);
      syncOverviewCache({ areas: prevAreas });
      setNewAreaName(name);
      toast({
        title: "Could not create Life Area",
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handleRenameArea = async (area: LifeAreaDTO, name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === area.name || area.id.startsWith("temp-")) return;
    const prevAreas = areas;
    const nextAreas = areas.map((a) =>
      a.id === area.id ? { ...a, name: trimmed } : a
    );
    setAreas(nextAreas);
    syncOverviewCache({ areas: nextAreas });
    setCache("areas", nextAreas);

    const res = await fetch(`/api/areas/${area.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    if (res.ok) {
      invalidateRelatedCaches("dashboard", "goals", "timeline");
      toast({ title: "Life Area renamed", variant: "success" });
    } else {
      setAreas(prevAreas);
      syncOverviewCache({ areas: prevAreas });
      toast({ title: "Could not rename Life Area", variant: "error" });
    }
  };

  const handleRecolorArea = async (area: LifeAreaDTO, color: string) => {
    if (area.id.startsWith("temp-")) return;
    const nextAreas = areas.map((a) => (a.id === area.id ? { ...a, color } : a));
    setAreas(nextAreas);
    syncOverviewCache({ areas: nextAreas });
    setCache("areas", nextAreas);

    const res = await fetch(`/api/areas/${area.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ color }),
    });
    if (res.ok) {
      invalidateRelatedCaches("dashboard", "goals", "timeline");
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setConfirmState({
        type: "import-backup",
        payload: parsed,
        fileName: file.name,
      });
    } catch {
      toast({
        title: "Invalid JSON file",
        description: "Could not parse the selected backup file.",
        variant: "error",
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRestoreTrashedGoal = async (goal: TrashedGoal) => {
    const prevTrashed = trashedGoals;
    const nextTrashed = trashedGoals.filter((g) => g.id !== goal.id);
    setTrashedGoals(nextTrashed);
    syncOverviewCache({ trashedGoals: nextTrashed });

    const res = await fetch(`/api/goals/${goal.id}/restore`, {
      method: "POST",
    });
    if (res.ok) {
      invalidateRelatedCaches("dashboard", "goals", "timeline", "habits", `goal:${goal.id}`);
      toast({
        title: "Goal restored",
        description: goal.title,
        variant: "success",
      });
      window.dispatchEvent(new CustomEvent("goal-data-changed"));
    } else {
      setTrashedGoals(prevTrashed);
      syncOverviewCache({ trashedGoals: prevTrashed });
      toast({ title: "Could not restore goal", variant: "error" });
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      if (confirmState.type === "delete-area") {
        const target = confirmState.area;
        const prevAreas = areas;
        const nextAreas = areas.filter((a) => a.id !== target.id);
        setAreas(nextAreas);
        syncOverviewCache({ areas: nextAreas });
        setCache("areas", nextAreas);

        const res = await fetch(`/api/areas/${target.id}`, {
          method: "DELETE",
        });
        if (res.ok) {
          invalidateRelatedCaches("dashboard", "goals", "timeline");
          toast({
            title: `Deleted "${target.name}"`,
            variant: "info",
          });
        } else {
          setAreas(prevAreas);
          syncOverviewCache({ areas: prevAreas });
          toast({ title: "Could not delete Life Area", variant: "error" });
        }
      } else if (confirmState.type === "import-backup") {
        setImporting(true);
        const res = await fetch("/api/backup/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(confirmState.payload),
        });
        const data = await res.json();
        if (!res.ok) {
          toast({
            title: "Backup restore failed",
            description: data.error || "Invalid backup structure",
            variant: "error",
          });
        } else {
          invalidateRelatedCaches();
          toast({
            title: "Backup restored",
            description: `${data.counts.goals} goals, ${data.counts.steps} steps, ${data.counts.habits} habits`,
            variant: "success",
          });
          await loadAll();
          window.dispatchEvent(new CustomEvent("goal-data-changed"));
        }
        setImporting(false);
      } else if (confirmState.type === "permanent-delete-goal") {
        const target = confirmState.goal;
        const prevTrashed = trashedGoals;
        const nextTrashed = trashedGoals.filter((g) => g.id !== target.id);
        setTrashedGoals(nextTrashed);
        syncOverviewCache({ trashedGoals: nextTrashed });

        const res = await fetch(`/api/goals/${target.id}?permanent=true`, {
          method: "DELETE",
        });
        if (res.ok) {
          toast({
            title: "Permanently deleted goal",
            description: target.title,
            variant: "info",
          });
        } else {
          setTrashedGoals(prevTrashed);
          syncOverviewCache({ trashedGoals: prevTrashed });
          toast({ title: "Could not delete goal", variant: "error" });
        }
      }
    } finally {
      setConfirmLoading(false);
      setConfirmState(null);
    }
  };

  const themeOptions: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { value: "light", label: "Light", icon: <Sun className="h-4 w-4" /> },
    { value: "dark", label: "Dark", icon: <Moon className="h-4 w-4" /> },
    { value: "system", label: "System", icon: <Monitor className="h-4 w-4" /> },
  ];

  const confirmModalCopy =
    confirmState?.type === "delete-area"
      ? {
          title: `Delete Life Area "${confirmState.area.name}"?`,
          description:
            "Any goals inside this area will be preserved as Uncategorized.",
          confirmLabel: "Delete Area",
          variant: "danger" as const,
        }
      : confirmState?.type === "import-backup"
      ? {
          title: `Restore backup "${confirmState.fileName}"?`,
          description:
            "This replaces your current database with the contents of this backup file. Export a backup first if you want to keep your current state.",
          confirmLabel: "Restore Backup",
          variant: "danger" as const,
        }
      : confirmState?.type === "permanent-delete-goal"
      ? {
          title: `Permanently delete "${confirmState.goal.title}"?`,
          description:
            "This cannot be undone. All milestones, action steps, habits, and check-ins for this goal will be removed forever.",
          confirmLabel: "Delete Forever",
          variant: "danger" as const,
        }
      : null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Settings & Lifetime Backup
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Configure appearance, timezone accuracy, Life Areas, portable exports, and deleted goals.
        </p>
      </div>

      {/* Appearance & Timezone */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Appearance
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Switch between Light, Dark, or follow your device theme.
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {themeOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTheme(opt.value)}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  theme === opt.value
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
                }`}
              >
                {opt.icon}
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Timezone (Deadline & Streak Accuracy)
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Current calendar day: <strong className="text-zinc-800 dark:text-zinc-200">{todayKey || "—"}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseDeviceTimezone}
              disabled={savingTimezone}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Clock className="h-3 w-3" />
              Use Device TZ
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <select
              value={COMMON_TIMEZONES.includes(timezone) ? timezone : "CUSTOM"}
              onChange={(e) => {
                if (e.target.value !== "CUSTOM") {
                  setTimezone(e.target.value);
                  handleSaveTimezone(e.target.value);
                }
              }}
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs outline-none dark:border-zinc-800 dark:bg-zinc-900"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
              {!COMMON_TIMEZONES.includes(timezone) && (
                <option value="CUSTOM">Custom ({timezone})</option>
              )}
            </select>

            <input
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="IANA timezone (e.g. Asia/Colombo)"
              className="min-w-[160px] flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
            />

            <button
              type="button"
              onClick={() => handleSaveTimezone(timezone)}
              disabled={savingTimezone}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {savingTimezone && <Loader2 className="h-3 w-3 animate-spin" />}
              {savingTimezone ? "Saving..." : "Save"}
            </button>
          </div>
        </section>
      </div>

      {/* Life Areas */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Life Areas
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Categorize your goals across Health, Career, Finance, Learning, Personal, or custom areas.
        </p>

        <form onSubmit={handleAddArea} className="mt-4 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newAreaName}
            onChange={(e) => setNewAreaName(e.target.value)}
            placeholder="New area name..."
            className="w-56 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
          />
          <div className="flex items-center gap-1">
            {COLOR_SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setNewAreaColor(color)}
                className={`h-5 w-5 rounded-full transition ${
                  newAreaColor === color
                    ? "ring-2 ring-zinc-900 ring-offset-2 dark:ring-zinc-100 dark:ring-offset-zinc-900"
                    : ""
                }`}
                style={{ backgroundColor: color }}
                aria-label={`Select color ${color}`}
              />
            ))}
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Area
          </button>
        </form>

        <div className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800/80">
          {areas.map((area) => {
            const isTemp = area.id.startsWith("temp-");
            return (
              <div
                key={area.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    disabled={isTemp}
                    value={area.color}
                    onChange={(e) => handleRecolorArea(area, e.target.value)}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                    title="Change color"
                  />
                  <input
                    type="text"
                    disabled={isTemp}
                    defaultValue={area.name}
                    onBlur={(e) => handleRenameArea(area, e.target.value)}
                    className="rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-medium text-zinc-900 hover:border-zinc-200 focus:border-zinc-400 focus:bg-white focus:outline-none dark:text-zinc-100 dark:hover:border-zinc-800 dark:focus:bg-zinc-900"
                  />
                  <span className="text-xs text-zinc-400">
                    {area.goalCount ?? 0} goal{area.goalCount === 1 ? "" : "s"}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isTemp}
                  onClick={() => setConfirmState({ type: "delete-area", area })}
                  className="rounded-md p-1.5 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-40 dark:hover:text-rose-400"
                  title="Delete Life Area"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Lifetime Exports & Backup */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Lifetime Exports & Portable Backup
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Download full JSON backups (restorable anytime), human-readable Markdown strategy reports, or CSV goal spreadsheets.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              window.location.href = "/api/backup/export";
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export Full Backup (.json)
          </button>

          <button
            type="button"
            onClick={() => {
              window.location.href = "/api/export/markdown";
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <FileText className="h-3.5 w-3.5" />
            Export Strategy Report (.md)
          </button>

          <button
            type="button"
            onClick={() => {
              window.location.href = "/api/export/csv";
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Goals (.csv)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {importing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {importing ? "Restoring..." : "Import / Restore (.json)"}
          </button>
        </div>

        <div className="mt-5 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          <div className="flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
            <Database className="h-3.5 w-3.5" />
            PostgreSQL Storage (Supabase & Vercel Ready)
          </div>
          <p className="mt-1.5 leading-relaxed">
            Your database uses PostgreSQL via Prisma (
            <code className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[11px] dark:bg-zinc-800">
              DATABASE_URL
            </code>{" "}
            and{" "}
            <code className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[11px] dark:bg-zinc-800">
              DIRECT_URL
            </code>
            ). Export a full{" "}
            <code className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[11px] dark:bg-zinc-800">
              .json
            </code>{" "}
            backup anytime to keep a personal offline copy or move data between environments.
          </p>
        </div>
      </section>

      {/* Recently Deleted (Trash) */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Recently Deleted (Trash)
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Deleted goals stay here safely until you restore them or delete them forever.
        </p>

        {trashedGoals.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-400">Trash is empty.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {trashedGoals.map((g) => (
              <li
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: g.lifeArea?.color ?? "#71717a" }}
                    />
                    <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {g.title}
                    </span>
                  </div>
                  {g.deletedAt && (
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      Deleted {formatShortDate(g.deletedAt)}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRestoreTrashedGoal(g)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        type: "permanent-delete-goal",
                        goal: g,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Forever
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmModal
        open={Boolean(confirmModalCopy)}
        title={confirmModalCopy?.title ?? ""}
        description={confirmModalCopy?.description ?? ""}
        confirmLabel={confirmModalCopy?.confirmLabel}
        variant={confirmModalCopy?.variant ?? "default"}
        loading={confirmLoading}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
