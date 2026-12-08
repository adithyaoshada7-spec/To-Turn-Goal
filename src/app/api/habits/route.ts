import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { computeHabitStats } from "@/lib/habits";
import { handleApiError, jsonOk } from "@/lib/api";

export async function GET() {
  try {
    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    const habits = await prisma.habit.findMany({
      where: {
        isActive: true,
        goal: { status: { in: ["ACTIVE", "PAUSED"] }, deletedAt: null },
      },
      include: {
        goal: {
          select: {
            id: true,
            title: true,
            status: true,
            lifeArea: true,
          },
        },
        logs: {
          orderBy: { date: "desc" },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return jsonOk({
      todayKey,
      habits: habits.map((h) => ({
        ...h,
        stats: computeHabitStats(h.logs, h.frequency, h.targetPerWeek, todayKey),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
