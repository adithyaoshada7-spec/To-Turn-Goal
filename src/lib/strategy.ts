import { diffCalendarDays } from "@/lib/dates";
import type { GoalMetrics, GoalStatus, PacingStatus, ProgressMode } from "@/lib/types";

export interface GoalMetricInput {
  startDate: Date | string;
  deadline: Date | string;
  progressMode: ProgressMode | string;
  currentValue: number;
  targetValue: number;
  unit: string;
  status: GoalStatus | string;
  steps?: { isCompleted: boolean }[];
  milestones?: { isCompleted: boolean }[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatPaceNumber(value: number): string {
  if (value >= 10) return String(Math.round(value));
  return String(roundOneDecimal(value));
}

/**
 * Core engine for: Goal + Deadline + Plan = Strategy
 */
export function computeGoalMetrics(
  goal: GoalMetricInput,
  today: Date | string = new Date()
): GoalMetrics {
  const steps = goal.steps ?? [];
  const milestones = goal.milestones ?? [];

  const stepsCompleted = steps.filter((s) => s.isCompleted).length;
  const stepsTotal = steps.length;
  const milestonesCompleted = milestones.filter((m) => m.isCompleted).length;
  const milestonesTotal = milestones.length;

  let actualProgress = 0;
  if (goal.status === "COMPLETED") {
    actualProgress = 100;
  } else if (goal.progressMode === "NUMERIC") {
    const target = goal.targetValue > 0 ? goal.targetValue : 100;
    actualProgress = roundOneDecimal(clamp((goal.currentValue / target) * 100, 0, 100));
  } else {
    if (stepsTotal > 0) {
      actualProgress = roundOneDecimal((stepsCompleted / stepsTotal) * 100);
    } else if (milestonesTotal > 0) {
      actualProgress = roundOneDecimal((milestonesCompleted / milestonesTotal) * 100);
    } else {
      actualProgress = 0;
    }
  }

  const totalDays = Math.max(1, diffCalendarDays(goal.startDate, goal.deadline));
  const rawElapsed = diffCalendarDays(goal.startDate, today);
  const elapsedDays = clamp(rawElapsed, 0, totalDays);
  const daysRemaining = diffCalendarDays(today, goal.deadline);

  let expectedProgress = 0;
  if (rawElapsed <= 0) {
    expectedProgress = 0;
  } else if (daysRemaining <= 0) {
    expectedProgress = 100;
  } else {
    expectedProgress = Math.round((elapsedDays / totalDays) * 100);
  }

  const paceDelta = roundOneDecimal(actualProgress - expectedProgress);

  let pacingStatus: PacingStatus;
  if (goal.status === "COMPLETED") {
    pacingStatus = "COMPLETED";
  } else if (goal.status === "PAUSED") {
    pacingStatus = "PAUSED";
  } else if (goal.status === "ARCHIVED") {
    pacingStatus = "ARCHIVED";
  } else if (daysRemaining < 0 && actualProgress < 100) {
    pacingStatus = "OVERDUE";
  } else if (paceDelta >= 10) {
    pacingStatus = "AHEAD";
  } else if (paceDelta >= -10) {
    pacingStatus = "ON_TRACK";
  } else if (paceDelta >= -25) {
    pacingStatus = "AT_RISK";
  } else {
    pacingStatus = "BEHIND";
  }

  let requiredPaceLabel = "On target";
  if (goal.status === "COMPLETED" || actualProgress >= 100) {
    requiredPaceLabel = "Completed";
  } else if (goal.status === "PAUSED") {
    requiredPaceLabel = "Paused";
  } else if (goal.status === "ARCHIVED") {
    requiredPaceLabel = "Archived";
  } else if (daysRemaining <= 0) {
    requiredPaceLabel = "Deadline passed";
  } else if (goal.progressMode === "NUMERIC") {
    const remainingUnits = Math.max(0, goal.targetValue - goal.currentValue);
    const unitLabel = goal.unit.trim() || "units";
    const perDay = remainingUnits / daysRemaining;
    if (perDay >= 1) {
      requiredPaceLabel = `${formatPaceNumber(perDay)} ${unitLabel} / day`;
    } else {
      const perWeek = perDay * 7;
      requiredPaceLabel = `${formatPaceNumber(perWeek)} ${unitLabel} / week`;
    }
  } else if (stepsTotal > 0) {
    const remainingSteps = Math.max(0, stepsTotal - stepsCompleted);
    const weeksRemaining = Math.max(1 / 7, daysRemaining / 7);
    const perWeek = remainingSteps / weeksRemaining;
    requiredPaceLabel =
      remainingSteps === 0
        ? "All steps done"
        : `${formatPaceNumber(perWeek)} steps / week`;
  } else {
    const remainingPct = Math.max(0, 100 - actualProgress);
    const perWeek = (remainingPct / daysRemaining) * 7;
    requiredPaceLabel = `${formatPaceNumber(perWeek)}% / week`;
  }

  return {
    actualProgress,
    expectedProgress,
    paceDelta,
    pacingStatus,
    totalDays,
    elapsedDays,
    daysRemaining,
    requiredPaceLabel,
    stepsSummary: { completed: stepsCompleted, total: stepsTotal },
    milestonesSummary: { completed: milestonesCompleted, total: milestonesTotal },
  };
}
