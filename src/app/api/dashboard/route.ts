import { prisma } from "@/lib/prisma";
import { ensureDefaultLifeAreas } from "@/lib/defaults";
import { computeGoalMetrics } from "@/lib/strategy";
import { computeHabitStats } from "@/lib/habits";
import { toDateKey } from "@/lib/dates";
import { handleApiError, jsonOk } from "@/lib/api";

export async function GET() {
  try {
    await ensureDefaultLifeAreas();
    const today = new Date();
    const todayKey = toDateKey(today);

    const [activeGoals, totalGoalsCount, completedGoalsCount, habits, pendingSteps] =
      await Promise.all([
        prisma.goal.findMany({
          where: { status: "ACTIVE" },
          include: {
            lifeArea: true,
            milestones: { orderBy: { targetDate: "asc" } },
            steps: { orderBy: [{ isCompleted: "asc" }, { sortOrder: "asc" }] },
            _count: { select: { habits: true, checkIns: true } },
          },
          orderBy: { deadline: "asc" },
        }),
        prisma.goal.count(),
        prisma.goal.count({ where: { status: "COMPLETED" } }),
        prisma.habit.findMany({
          where: {
            isActive: true,
            goal: { status: "ACTIVE" },
          },
          include: {
            goal: {
              select: { id: true, title: true, lifeArea: true },
            },
            logs: true,
          },
          orderBy: { createdAt: "asc" },
        }),
        prisma.actionStep.findMany({
          where: {
            isCompleted: false,
            goal: { status: "ACTIVE" },
          },
          include: {
            goal: {
              select: { id: true, title: true, lifeArea: true },
            },
            milestone: {
              select: { id: true, title: true },
            },
          },
          orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
          take: 40,
        }),
      ]);

    const enrichedGoals = activeGoals.map((g) => ({
      ...g,
      metrics: computeGoalMetrics(g, today),
    }));

    const onTrackCount = enrichedGoals.filter(
      (g) =>
        g.metrics.pacingStatus === "AHEAD" ||
        g.metrics.pacingStatus === "ON_TRACK"
    ).length;

    const attentionCount = enrichedGoals.filter(
      (g) =>
        g.metrics.pacingStatus === "AT_RISK" ||
        g.metrics.pacingStatus === "BEHIND" ||
        g.metrics.pacingStatus === "OVERDUE"
    ).length;

    const enrichedHabits = habits.map((h) => ({
      ...h,
      stats: computeHabitStats(h.logs, h.frequency, h.targetPerWeek, today),
    }));

    const habitsDoneToday = enrichedHabits.filter(
      (h) => h.stats.completedToday
    ).length;

    // Sort pending steps: overdue/due soon first, then HIGH priority
    const priorityRank: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    const focusSteps = [...pendingSteps]
      .sort((a, b) => {
        if (a.dueDate && b.dueDate) {
          return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        }
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1);
      })
      .slice(0, 8);

    const nearestGoal = enrichedGoals[0] ?? null;

    return jsonOk({
      todayKey,
      summary: {
        activeGoals: enrichedGoals.length,
        totalGoals: totalGoalsCount,
        completedGoals: completedGoalsCount,
        onTrackCount,
        attentionCount,
        habitsDoneToday,
        habitsTotalToday: enrichedHabits.length,
        nearestDeadlineDays: nearestGoal ? nearestGoal.metrics.daysRemaining : null,
        nearestGoalTitle: nearestGoal ? nearestGoal.title : null,
      },
      goals: enrichedGoals,
      todayHabits: enrichedHabits,
      focusSteps,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
