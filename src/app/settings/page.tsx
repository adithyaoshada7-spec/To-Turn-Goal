"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Database,
  Download,
  Monitor,
  Moon,
  Plus,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useTheme, type ThemeMode } from "@/components/ThemeProvider";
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

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [areas, setAreas] = useState<LifeAreaDTO[]>([]);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaColor, setNewAreaColor] = useState(COLOR_SWATCHES[0]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadAreas = useCallback(async () => {
    const res = await fetch("/api/areas", { cache: "no-store" });
    if (res.ok) setAreas(await res.json());
  }, []);

  useEffect(() => {
    loadAreas();
  }, [loadAreas]);

  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (!newAreaName.trim()) return;
    const res = await fetch("/api/areas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newAreaName.trim(),
        color: newAreaColor,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMessage(data.error || "Could not create Life Area");
      return;
    }
    setNewAreaName("");
    setStatusMessage(`Added Life Area "${data.name}".`);
    loadAreas();
  };

  const handleRenameArea = async (area: LifeAreaDTO, name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === area.name) return;
    const res = await fetch(`/api/areas/${area.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    if (res.ok) loadAreas();
  };

  const handleRecolorArea = async (area: LifeAreaDTO, color: string) => {
    const res = await fetch(`/api/areas/${area.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ color }),
    });
    if (res.ok) loadAreas();
  };

  const handleDeleteArea = async (area: LifeAreaDTO) => {
    if (
      !window.confirm(
        `Delete Life Area "${area.name}"? Any goals inside it will be kept as Uncategorized.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/areas/${area.id}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMessage(`Deleted Life Area "${area.name}".`);
      loadAreas();
    }
  };

  const handleExport = () => {
    window.location.href = "/api/backup/export";
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);

    if (
      !window.confirm(
        "Restoring a backup replaces your current local database with the contents of this file. Continue?"
      )
    ) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/backup/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Invalid backup file");
        return;
      }
      setStatusMessage(
        `Backup restored: ${data.counts.goals} goals, ${data.counts.steps} steps, ${data.counts.habits} habits, ${data.counts.checkIns} check-ins.`
      );
      loadAreas();
      window.dispatchEvent(new CustomEvent("goal-data-changed"));
    } catch {
      setErrorMessage("Could not parse backup JSON file.");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const themeOptions: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { value: "light", label: "Light", icon: <Sun className="h-4 w-4" /> },
    { value: "dark", label: "Dark", icon: <Moon className="h-4 w-4" /> },
    { value: "system", label: "System", icon: <Monitor className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Settings & Lifetime Backup
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Customize appearance, manage Life Areas, and keep portable backups of your lifetime data.
        </p>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-400">
          {errorMessage}
        </div>
      )}

      {/* Appearance */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Appearance
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Switch between Light, Dark, or follow your Windows theme.
        </p>
        <div className="mt-4 grid max-w-md grid-cols-3 gap-2">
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
          {areas.map((area) => (
            <div
              key={area.id}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5"
            >
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={area.color}
                  onChange={(e) => handleRecolorArea(area, e.target.value)}
                  className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  title="Change color"
                />
                <input
                  type="text"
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
                onClick={() => handleDeleteArea(area)}
                className="rounded-md p-1.5 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                title="Delete Life Area"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Lifetime Backup */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Lifetime Data Backup & Portability
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Export your complete history as standard JSON anytime, or restore from a previous backup.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export Full Backup (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5" />
            {importing ? "Restoring..." : "Import / Restore Backup (.json)"}
          </button>
        </div>

        <div className="mt-5 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          <div className="flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
            <Database className="h-3.5 w-3.5" />
            PostgreSQL Storage (Supabase & Vercel Ready)
          </div>
          <p className="mt-1.5 leading-relaxed">
            Your database uses PostgreSQL via Prisma (<code className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[11px] dark:bg-zinc-800">DATABASE_URL</code> and <code className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[11px] dark:bg-zinc-800">DIRECT_URL</code>). Export a full <code className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[11px] dark:bg-zinc-800">.json</code> backup anytime to keep a personal offline copy or move data between environments.
          </p>
        </div>
      </section>
    </div>
  );
}
