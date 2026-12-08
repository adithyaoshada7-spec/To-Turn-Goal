"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarRange,
  CheckSquare,
  Download,
  FileText,
  LayoutDashboard,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Target,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { getCache, setCache } from "@/lib/client-cache";
import type { GoalMetrics, LifeAreaDTO } from "@/lib/types";

interface PaletteGoal {
  id: string;
  title: string;
  status: string;
  lifeArea: LifeAreaDTO | null;
  metrics: GoalMetrics;
}

interface PaletteEntry {
  id: string;
  group: "Goals" | "Navigate" | "Actions";
  title: string;
  subtitle?: string;
  dotColor?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onCreateGoal: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onCreateGoal,
}: CommandPaletteProps) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [goals, setGoals] = useState<PaletteGoal[]>(() => getCache<PaletteGoal[]>("goals") ?? []);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const cached = getCache<PaletteGoal[]>("goals");
    if (cached) setGoals(cached);
    setTimeout(() => inputRef.current?.focus(), 10);

    fetch("/api/goals", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) {
          setGoals(data);
          setCache("goals", data);
        }
      })
      .catch(() => {});
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const go = (href: string) => () => {
      onClose();
      router.push(href);
    };

    const goalEntries: PaletteEntry[] = goals.map((g) => ({
      id: `goal-${g.id}`,
      group: "Goals",
      title: g.title,
      subtitle: `${g.lifeArea?.name ?? "Uncategorized"} · ${g.metrics.actualProgress}% · ${g.metrics.pacingStatus.replace("_", " ")}`,
      dotColor: g.lifeArea?.color ?? "#71717a",
      icon: <Target className="h-4 w-4 text-zinc-400" />,
      onSelect: go(`/goals/${g.id}`),
    }));

    const navEntries: PaletteEntry[] = [
      {
        id: "nav-dashboard",
        group: "Navigate",
        title: "Strategy Dashboard",
        subtitle: "Today's focus and active goal pacing",
        icon: <LayoutDashboard className="h-4 w-4 text-zinc-400" />,
        onSelect: go("/"),
      },
      {
        id: "nav-goals",
        group: "Navigate",
        title: "All Goals & Life Areas",
        subtitle: "Filter and manage all goals",
        icon: <Target className="h-4 w-4 text-zinc-400" />,
        onSelect: go("/goals"),
      },
      {
        id: "nav-timeline",
        group: "Navigate",
        title: "Timeline & Deadlines",
        subtitle: "Goal horizons and milestones roadmap",
        icon: <CalendarRange className="h-4 w-4 text-zinc-400" />,
        onSelect: go("/timeline"),
      },
      {
        id: "nav-habits",
        group: "Navigate",
        title: "Habits Hub",
        subtitle: "7-day matrix and consistency heatmap",
        icon: <CheckSquare className="h-4 w-4 text-zinc-400" />,
        onSelect: go("/habits"),
      },
      {
        id: "nav-settings",
        group: "Navigate",
        title: "Settings, Timezone & Backup",
        subtitle: "Trash restore, JSON/Markdown/CSV exports, Life Areas",
        icon: <Settings className="h-4 w-4 text-zinc-400" />,
        onSelect: go("/settings"),
      },
    ];

    const actionEntries: PaletteEntry[] = [
      {
        id: "act-new-goal",
        group: "Actions",
        title: "Create New Goal",
        subtitle: "Define a goal, deadline, and strategy",
        icon: <Plus className="h-4 w-4 text-emerald-500" />,
        onSelect: () => {
          onClose();
          onCreateGoal();
        },
      },
      {
        id: "act-theme",
        group: "Actions",
        title:
          resolvedTheme === "dark"
            ? "Switch to Light Mode"
            : "Switch to Dark Mode",
        subtitle: "Toggle interface theme",
        icon:
          resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-500" />
          ) : (
            <Moon className="h-4 w-4 text-indigo-500" />
          ),
        onSelect: () => {
          setTheme(resolvedTheme === "dark" ? "light" : "dark");
          onClose();
        },
      },
      {
        id: "act-export-json",
        group: "Actions",
        title: "Export Full Backup (.json)",
        subtitle: "Download complete portable backup",
        icon: <Download className="h-4 w-4 text-zinc-400" />,
        onSelect: () => {
          onClose();
          window.location.href = "/api/backup/export";
        },
      },
      {
        id: "act-export-md",
        group: "Actions",
        title: "Export Strategy Report (.md)",
        subtitle: "Download Markdown summary of all goals",
        icon: <FileText className="h-4 w-4 text-zinc-400" />,
        onSelect: () => {
          onClose();
          window.location.href = "/api/export/markdown";
        },
      },
    ];

    const q = query.trim().toLowerCase();
    const combined = [...goalEntries, ...actionEntries, ...navEntries];
    if (!q) return combined;
    return combined.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        (item.subtitle?.toLowerCase().includes(q) ?? false)
    );
  }, [goals, query, resolvedTheme, router, onClose, onCreateGoal, setTheme]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        entries.length === 0 ? 0 : (prev + 1) % entries.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        entries.length === 0 ? 0 : (prev - 1 + entries.length) % entries.length
      );
    } else if (e.key === "Enter" && entries[activeIndex]) {
      e.preventDefault();
      entries[activeIndex].onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111113]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a goal, page, or action..."
            className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
          />
          <kbd className="hidden rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-400 sm:inline-block dark:border-zinc-700">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {entries.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              No matching goals, pages, or actions.
            </div>
          ) : (
            entries.map((entry, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={entry.onSelect}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active
                      ? "bg-zinc-100 dark:bg-zinc-800/90"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {entry.dotColor ? (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: entry.dotColor }}
                      />
                    ) : (
                      <span className="shrink-0">{entry.icon}</span>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {entry.title}
                      </div>
                      {entry.subtitle && (
                        <div className="truncate text-[11px] text-zinc-400">
                          {entry.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                    {entry.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
