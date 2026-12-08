"use client";

import { cn } from "@/lib/utils";
import type { PacingStatus } from "@/lib/types";

const CONFIG: Record<
  PacingStatus,
  { label: string; className: string }
> = {
  AHEAD: {
    label: "Ahead",
    className:
      "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400",
  },
  ON_TRACK: {
    label: "On Track",
    className:
      "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400",
  },
  AT_RISK: {
    label: "At Risk",
    className:
      "bg-amber-500/10 text-amber-700 border-amber-500/25 dark:text-amber-400",
  },
  BEHIND: {
    label: "Behind",
    className:
      "bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-400",
  },
  OVERDUE: {
    label: "Overdue",
    className:
      "bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-400",
  },
  COMPLETED: {
    label: "Completed",
    className:
      "bg-indigo-500/10 text-indigo-700 border-indigo-500/20 dark:text-indigo-400",
  },
  PAUSED: {
    label: "Paused",
    className:
      "bg-zinc-500/10 text-zinc-600 border-zinc-500/20 dark:text-zinc-400",
  },
  ARCHIVED: {
    label: "Archived",
    className:
      "bg-zinc-500/10 text-zinc-500 border-zinc-500/20 dark:text-zinc-500",
  },
};

export function PacingBadge({
  status,
  className,
}: {
  status: PacingStatus;
  className?: string;
}) {
  const item = CONFIG[status] ?? CONFIG.ON_TRACK;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium tracking-tight",
        item.className,
        className
      )}
    >
      {item.label}
    </span>
  );
}
