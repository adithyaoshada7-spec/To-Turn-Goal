"use client";

import { cn } from "@/lib/utils";
import type { PacingStatus } from "@/lib/types";

interface ProgressPaceBarProps {
  actualProgress: number;
  expectedProgress: number;
  pacingStatus: PacingStatus;
  showLabels?: boolean;
  heightClass?: string;
}

export function ProgressPaceBar({
  actualProgress,
  expectedProgress,
  pacingStatus,
  showLabels = true,
  heightClass = "h-2",
}: ProgressPaceBarProps) {
  const fillColor =
    pacingStatus === "BEHIND" || pacingStatus === "OVERDUE"
      ? "bg-rose-500"
      : pacingStatus === "AT_RISK"
      ? "bg-amber-500"
      : pacingStatus === "COMPLETED"
      ? "bg-indigo-500"
      : pacingStatus === "PAUSED" || pacingStatus === "ARCHIVED"
      ? "bg-zinc-400"
      : "bg-emerald-500";

  const clampedActual = Math.min(100, Math.max(0, actualProgress));
  const clampedExpected = Math.min(100, Math.max(0, expectedProgress));

  return (
    <div className="space-y-1.5">
      {showLabels && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            {clampedActual}% done
          </span>
          <span className="text-zinc-500 dark:text-zinc-400">
            Expected {clampedExpected}%
          </span>
        </div>
      )}
      <div
        className={cn(
          "relative w-full overflow-visible rounded-full bg-zinc-200/80 dark:bg-zinc-800",
          heightClass
        )}
        title={`Actual: ${clampedActual}% | Expected by today: ${clampedExpected}%`}
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300",
            fillColor
          )}
          style={{ width: `${clampedActual}%` }}
        />
        {clampedExpected > 0 && clampedExpected < 100 && (
          <div
            className="absolute -top-0.5 bottom-[-2px] w-0.5 rounded-full bg-zinc-900/70 dark:bg-white/80"
            style={{ left: `${clampedExpected}%` }}
            title={`Expected progress today: ${clampedExpected}%`}
          />
        )}
      </div>
    </div>
  );
}
