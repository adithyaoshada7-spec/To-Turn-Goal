import { addDaysToKey, getMondayWeekKey, resolveDateKey } from "@/lib/dates";
import type { HabitFrequency, HabitStats, HeatmapCell } from "@/lib/types";

export interface HabitLogInput {
  date: string;
  completed: boolean;
}

/**
 * Computes current & longest streaks, 7-day/this-week progress, and 30-day consistency.
 */
export function computeHabitStats(
  logs: HabitLogInput[],
  frequency: HabitFrequency | string,
  targetPerWeek: number,
  today: Date | string = new Date()
): HabitStats {
  const todayKey = resolveDateKey(today);
  const completedDates = new Set(
    logs.filter((l) => l.completed).map((l) => l.date)
  );

  const completedToday = completedDates.has(todayKey);
  const totalCompletions = completedDates.size;

  // This week (Mon..Sun)
  const currentMondayKey = getMondayWeekKey(todayKey);
  let completionsThisWeek = 0;
  for (let i = 0; i < 7; i++) {
    const dayKey = addDaysToKey(currentMondayKey, i);
    if (completedDates.has(dayKey)) completionsThisWeek++;
  }

  // Last 30 days consistency
  let hitsLast30 = 0;
  for (let i = 0; i < 30; i++) {
    const dayKey = addDaysToKey(todayKey, -i);
    if (completedDates.has(dayKey)) hitsLast30++;
  }
  const targetIn30Days =
    frequency === "WEEKLY"
      ? Math.max(1, Math.round((Math.max(1, targetPerWeek) * 30) / 7))
      : 30;
  const consistency30d = Math.min(
    100,
    Math.round((hitsLast30 / targetIn30Days) * 100)
  );

  let currentStreak = 0;
  let longestStreak = 0;

  if (frequency === "WEEKLY") {
    const weekCounts = new Map<string, number>();
    for (const dateKey of completedDates) {
      const monday = getMondayWeekKey(dateKey);
      weekCounts.set(monday, (weekCounts.get(monday) ?? 0) + 1);
    }

    const goal = Math.max(1, targetPerWeek);
    // Current weekly streak: start on current week if already met, else previous week
    let cursorMonday =
      (weekCounts.get(currentMondayKey) ?? 0) >= goal
        ? currentMondayKey
        : addDaysToKey(currentMondayKey, -7);

    while ((weekCounts.get(cursorMonday) ?? 0) >= goal) {
      currentStreak++;
      cursorMonday = addDaysToKey(cursorMonday, -7);
    }

    // Longest weekly streak across sorted qualifying weeks
    const qualifyingWeeks = Array.from(weekCounts.entries())
      .filter(([, count]) => count >= goal)
      .map(([w]) => w)
      .sort();

    let run = 0;
    let prevWeek: string | null = null;
    for (const week of qualifyingWeeks) {
      if (prevWeek && addDaysToKey(prevWeek, 7) === week) {
        run++;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevWeek = week;
    }
  } else {
    // DAILY streak: start from today if completed today, else yesterday
    let cursor = completedToday ? todayKey : addDaysToKey(todayKey, -1);
    while (completedDates.has(cursor)) {
      currentStreak++;
      cursor = addDaysToKey(cursor, -1);
    }

    // Longest daily streak
    const sorted = Array.from(completedDates).sort();
    let run = 0;
    let prevDate: string | null = null;
    for (const dateKey of sorted) {
      if (prevDate && addDaysToKey(prevDate, 1) === dateKey) {
        run++;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevDate = dateKey;
    }
  }

  longestStreak = Math.max(longestStreak, currentStreak);

  return {
    currentStreak,
    longestStreak,
    completedToday,
    completionsThisWeek,
    totalCompletions,
    consistency30d,
  };
}

/**
 * Builds a 7-row (Mon..Sun) x `weeks` grid ending at the current week's Sunday.
 */
export function buildHeatmapCells(
  dateCounts: Record<string, number>,
  weeks = 20,
  today: Date | string = new Date()
): HeatmapCell[][] {
  const todayKey = resolveDateKey(today);
  const currentMonday = getMondayWeekKey(todayKey);
  const startMonday = addDaysToKey(currentMonday, -(weeks - 1) * 7);

  let maxCount = 0;
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const dateKey = addDaysToKey(startMonday, w * 7 + d);
      const count = dateCounts[dateKey] ?? 0;
      if (count > maxCount) maxCount = count;
    }
  }

  const columns: HeatmapCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const dateKey = addDaysToKey(startMonday, w * 7 + d);
      const count = dateCounts[dateKey] ?? 0;
      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (count > 0) {
        if (maxCount <= 1) {
          level = 4;
        } else {
          const ratio = count / maxCount;
          if (ratio <= 0.25) level = 1;
          else if (ratio <= 0.5) level = 2;
          else if (ratio <= 0.75) level = 3;
          else level = 4;
        }
      }
      col.push({ date: dateKey, count, level });
    }
    columns.push(col);
  }

  return columns;
}
