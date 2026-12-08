import { prisma } from "@/lib/prisma";
import { ensureDefaultLifeAreas } from "@/lib/defaults";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { handleApiError, jsonOk } from "@/lib/api";

export async function GET() {
  try {
    const [areas, settings, trashedGoals] = await Promise.all([
      ensureDefaultLifeAreas().then(() =>
        prisma.lifeArea.findMany({
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          include: {
            _count: {
              select: {
                goals: {
                  where: { deletedAt: null },
                },
              },
            },
          },
        })
      ),
      getAppSettings(),
      prisma.goal.findMany({
        where: { deletedAt: { not: null } },
        select: {
          id: true,
          title: true,
          deletedAt: true,
          lifeArea: true,
        },
        orderBy: { deletedAt: "desc" },
      }),
    ]);

    return jsonOk({
      timezone: settings.timezone,
      todayKey: getTodayKeyInTimeZone(settings.timezone),
      areas: areas.map((a) => ({
        id: a.id,
        name: a.name,
        color: a.color,
        icon: a.icon,
        sortOrder: a.sortOrder,
        createdAt: a.createdAt,
        goalCount: a._count.goals,
      })),
      trashedGoals,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
