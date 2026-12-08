import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { createCheckInSchema } from "@/lib/validators";
import { computeGoalMetrics } from "@/lib/strategy";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: goalId } = await context.params;
    const goal = await prisma.goal.findUnique({
      where: { id: goalId },
      include: {
        steps: true,
        milestones: true,
      },
    });
    if (!goal) return jsonError("Goal not found", 404);

    const body = await req.json();
    const parsed = createCheckInSchema.parse(body);

    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);
    const metrics = computeGoalMetrics(goal, todayKey);
    const snapshot = parsed.progressSnapshot ?? metrics.actualProgress;

    const checkIn = await prisma.checkIn.create({
      data: {
        goalId,
        date: parsed.date ? new Date(parsed.date) : new Date(),
        progressSnapshot: snapshot,
        confidence: parsed.confidence,
        wins: parsed.wins,
        blockers: parsed.blockers,
        strategyAdjustment: parsed.strategyAdjustment,
      },
    });

    return jsonOk(checkIn, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
