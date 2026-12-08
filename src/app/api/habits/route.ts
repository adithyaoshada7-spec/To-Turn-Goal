import { prisma } from "@/lib/prisma";
import { computeHabitStats } from "@/lib/habits";
import { handleApiError, jsonOk } from "@/lib/api";

export async function GET() {
  try {
    const habits = await prisma.habit.findMany({
      where: {
        isActive: true,
        goal: { status: { in: ["ACTIVE", "PAUSED"] } },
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

    const today = new Date();
    return jsonOk(
      habits.map((h) => ({
        ...h,
        stats: computeHabitStats(h.logs, h.frequency, h.targetPerWeek, today),
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}
