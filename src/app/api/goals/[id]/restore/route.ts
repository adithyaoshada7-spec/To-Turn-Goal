import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { computeGoalMetrics } from "@/lib/strategy";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.goal.findUnique({ where: { id } });
    if (!existing) return jsonError("Goal not found", 404);

    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    const restored = await prisma.goal.update({
      where: { id },
      data: { deletedAt: null },
      include: {
        lifeArea: true,
        milestones: true,
        steps: true,
      },
    });

    return jsonOk({
      ...restored,
      metrics: computeGoalMetrics(restored, todayKey),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
