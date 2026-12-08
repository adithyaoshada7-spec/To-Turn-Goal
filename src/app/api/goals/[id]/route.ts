import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { updateGoalSchema } from "@/lib/validators";
import { computeGoalMetrics } from "@/lib/strategy";
import { computeHabitStats } from "@/lib/habits";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

async function getEnrichedGoal(id: string) {
  const goal = await prisma.goal.findFirst({
    where: { id, deletedAt: null },
    include: {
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
    },
  });

  if (!goal) return null;

  const settings = await getAppSettings();
  const todayKey = getTodayKeyInTimeZone(settings.timezone);

  return {
    ...goal,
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
    const goal = await getEnrichedGoal(id);
    if (!goal) return jsonError("Goal not found", 404);
    return jsonOk(goal);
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
    const existing = await prisma.goal.findUnique({ where: { id } });
    if (!existing) return jsonError("Goal not found", 404);

    const body = await req.json();
    const parsed = updateGoalSchema.parse(body);

    const startDate = parsed.startDate ? new Date(parsed.startDate) : existing.startDate;
    const deadline = parsed.deadline ? new Date(parsed.deadline) : existing.deadline;
    if (deadline < startDate) {
      return jsonError("Deadline must be on or after the start date", 400);
    }

    let completedAt = existing.completedAt;
    if (parsed.status === "COMPLETED" && existing.status !== "COMPLETED") {
      completedAt = new Date();
    } else if (parsed.status && parsed.status !== "COMPLETED") {
      completedAt = null;
    }

    await prisma.goal.update({
      where: { id },
      data: {
        ...(parsed.lifeAreaId !== undefined ? { lifeAreaId: parsed.lifeAreaId } : {}),
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description } : {}),
        ...(parsed.why !== undefined ? { why: parsed.why } : {}),
        ...(parsed.strategyNotes !== undefined ? { strategyNotes: parsed.strategyNotes } : {}),
        ...(parsed.startDate !== undefined ? { startDate } : {}),
        ...(parsed.deadline !== undefined ? { deadline } : {}),
        ...(parsed.progressMode !== undefined ? { progressMode: parsed.progressMode } : {}),
        ...(parsed.currentValue !== undefined ? { currentValue: parsed.currentValue } : {}),
        ...(parsed.targetValue !== undefined ? { targetValue: parsed.targetValue } : {}),
        ...(parsed.unit !== undefined ? { unit: parsed.unit } : {}),
        ...(parsed.status !== undefined ? { status: parsed.status, completedAt } : {}),
        ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
      },
    });

    const enriched = await getEnrichedGoal(id);
    return jsonOk(enriched);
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
