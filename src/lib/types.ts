export type ProgressMode = "AUTO_TASKS" | "NUMERIC";
export type GoalStatus = "ACTIVE" | "PAUSED" | "COMPLETED" | "ARCHIVED";
export type Priority = "LOW" | "MEDIUM" | "HIGH";
export type HabitFrequency = "DAILY" | "WEEKLY";
export type PacingStatus =
  | "AHEAD"
  | "ON_TRACK"
  | "AT_RISK"
  | "BEHIND"
  | "OVERDUE"
  | "COMPLETED"
  | "PAUSED"
  | "ARCHIVED";

export interface LifeAreaDTO {
  id: string;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  goalCount?: number;
}

export interface GoalMetrics {
  actualProgress: number;
  expectedProgress: number;
  paceDelta: number;
  pacingStatus: PacingStatus;
  totalDays: number;
  elapsedDays: number;
  daysRemaining: number;
  requiredPaceLabel: string;
  stepsSummary: { completed: number; total: number };
  milestonesSummary: { completed: number; total: number };
}

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  completedToday: boolean;
  completionsThisWeek: number;
  totalCompletions: number;
  consistency30d: number;
}

export interface HeatmapCell {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}
