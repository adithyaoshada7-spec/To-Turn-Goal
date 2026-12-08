import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { updateGoalSchema } from "@/lib/validators";
import { computeGoalMetrics } from "@/lib/strategy";
import { computeHabitStats } from "@/lib/habits";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

const GOAL_FULL_INCLUDE = {
  lifeArea: true,
  milestones: {
    orderBy: [{ targetDate: "asc" }, { sortOrder: "asc" }],
    include: {
      steps: {
        orderBy: [{ isCompleted: "asc" }, { sortOrder: "asc" }],
      },
    },
  },
  steps: {
    orderBy: [{ isCompleted: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
  },
  habits: {
    orderBy: { createdAt: "asc" },
    include: {
      logs: {
        orderBy: { date: "desc" },
      },
    },
  },
  checkIns: {
    orderBy: { date: "desc" },
  },
} satisfies Prisma.GoalInclude;

type FullGoalRecord = Prisma.GoalGetPayload<{ include: typeof GOAL_FULL_INCLUDE }>;

function enrichGoal(goal: FullGoalRecord, todayKey: string) {
  return {
    ...goal,
    todayKey,
    metrics: computeGoalMetrics(goal, todayKey),
    habits: goal.habits.map((h) => ({
      ...h,
      stats: computeHabitStats(h.logs, h.frequency, h.targetPerWeek, todayKey),
    })),
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const [goal, settings] = await Promise.all([
      prisma.goal.findFirst({
        where: { id, deletedAt: null },
        include: GOAL_FULL_INCLUDE,
      }),
      getAppSettings(),
    ]);
    if (!goal) return jsonError("Goal not found", 404);
    const todayKey = getTodayKeyInTimeZone(settings.timezone);
    return jsonOk(enrichGoal(goal, todayKey));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateGoalSchema.parse(body);

    const needsExisting =
      parsed.startDate !== undefined || parsed.deadline !== undefined;

    let startDate: Date | undefined = parsed.startDate
      ? new Date(parsed.startDate)
      : undefined;
    let deadline: Date | undefined = parsed.deadline
      ? new Date(parsed.deadline)
      : undefined;

    if (needsExisting) {
      const existing = await prisma.goal.findUnique({
        where: { id },
        select: { startDate: true, deadline: true },
      });
      if (!existing) return jsonError("Goal not found", 404);

      const effectiveStart = startDate ?? existing.startDate;
      const effectiveDeadline = deadline ?? existing.deadline;
      if (effectiveDeadline < effectiveStart) {
        return jsonError("Deadline must be on or after the start date", 400);
      }
      startDate = parsed.startDate ? effectiveStart : undefined;
      deadline = parsed.deadline ? effectiveDeadline : undefined;
    }

    const statusUpdate =
      parsed.status !== undefined
        ? {
            status: parsed.status,
            completedAt: parsed.status === "COMPLETED" ? new Date() : null,
          }
        : {};

    const [updated, settings] = await Promise.all([
      prisma.goal.update({
        where: { id },
        data: {
          ...(parsed.lifeAreaId !== undefined ? { lifeAreaId: parsed.lifeAreaId } : {}),
          ...(parsed.title !== undefined ? { title: parsed.title } : {}),
          ...(parsed.description !== undefined ? { description: parsed.description } : {}),
          ...(parsed.why !== undefined ? { why: parsed.why } : {}),
          ...(parsed.strategyNotes !== undefined ? { strategyNotes: parsed.strategyNotes } : {}),
          ...(startDate !== undefined ? { startDate } : {}),
          ...(deadline !== undefined ? { deadline } : {}),
          ...(parsed.progressMode !== undefined ? { progressMode: parsed.progressMode } : {}),
          ...(parsed.currentValue !== undefined ? { currentValue: parsed.currentValue } : {}),
          ...(parsed.targetValue !== undefined ? { targetValue: parsed.targetValue } : {}),
          ...(parsed.unit !== undefined ? { unit: parsed.unit } : {}),
          ...statusUpdate,
          ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
        },
        include: GOAL_FULL_INCLUDE,
      }),
      getAppSettings(),
    ]);

    const todayKey = getTodayKeyInTimeZone(settings.timezone);
    return jsonOk(enrichGoal(updated, todayKey));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const permanent = new URL(req.url).searchParams.get("permanent") === "true";

    if (permanent) {
      await prisma.goal.delete({ where: { id } });
      return jsonOk({ deleted: true, softDeleted: false, id });
    }

    await prisma.goal.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return jsonOk({ deleted: true, softDeleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
