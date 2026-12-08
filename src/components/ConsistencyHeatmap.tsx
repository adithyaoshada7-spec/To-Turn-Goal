"use client";

import { useMemo, useState } from "react";
import { buildHeatmapCells } from "@/lib/habits";
import { formatShortDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

interface ConsistencyHeatmapProps {
  dateCounts: Record<string, number>;
  title?: string;
  defaultWeeks?: 20 | 52;
}

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-zinc-100 dark:bg-zinc-800/80",
  1: "bg-emerald-200 dark:bg-emerald-950/90",
  2: "bg-emerald-300 dark:bg-emerald-800",
  3: "bg-emerald-500 dark:bg-emerald-600",
  4: "bg-emerald-600 dark:bg-emerald-400",
};

const DAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

export function ConsistencyHeatmap({
  dateCounts,
  title = "Consistency Heatmap",
  defaultWeeks = 20,
}: ConsistencyHeatmapProps) {
  const [weeks, setWeeks] = useState<20 | 52>(defaultWeeks);

  const columns = useMemo(
    () => buildHeatmapCells(dateCounts, weeks),
    [dateCounts, weeks]
  );

  const totalHits = useMemo(
    () =>
      columns.reduce(
        (sum, col) => sum + col.reduce((s, cell) => s + cell.count, 0),
        0
      ),
    [columns]
  );

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {title}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {totalHits} check-off{totalHits === 1 ? "" : "s"} in the last {weeks} weeks
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setWeeks(20)}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors",
              weeks === 20
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            )}
          >
            20w
          </button>
          <button
            type="button"
            onClick={() => setWeeks(52)}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors",
              weeks === 52
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            )}
          >
            52w
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-start gap-1.5">
          <div className="grid grid-rows-7 gap-1 pr-1 text-[10px] leading-none text-zinc-400 dark:text-zinc-500">
            {DAY_LABELS.map((lbl, idx) => (
              <div key={idx} className="flex h-3 items-center">
                {lbl}
              </div>
            ))}
          </div>

          <div className="flex gap-1">
            {columns.map((col, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1">
                {col.map((cell) => (
                  <div
                    key={cell.date}
                    title={`${formatShortDate(cell.date)}: ${cell.count} completion${
                      cell.count === 1 ? "" : "s"
                    }`}
                    className={cn(
                      "h-3 w-3 rounded-[3px] transition-colors",
                      LEVEL_CLASSES[cell.level]
                    )}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-end gap-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
        <span>Less</span>
        {([0, 1, 2, 3, 4] as const).map((lvl) => (
          <span
            key={lvl}
            className={cn("h-2.5 w-2.5 rounded-[2px]", LEVEL_CLASSES[lvl])}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
