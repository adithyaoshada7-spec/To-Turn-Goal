import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { handleApiError } from "@/lib/api";

export async function GET() {
  try {
    const [settings, lifeAreas, goals, milestones, steps, habits, habitLogs, checkIns] =
      await Promise.all([
        getAppSettings(),
        prisma.lifeArea.findMany({ orderBy: { sortOrder: "asc" } }),
        prisma.goal.findMany({ orderBy: { createdAt: "asc" } }),
        prisma.milestone.findMany({ orderBy: { sortOrder: "asc" } }),
        prisma.actionStep.findMany({ orderBy: { sortOrder: "asc" } }),
        prisma.habit.findMany({ orderBy: { createdAt: "asc" } }),
        prisma.habitLog.findMany({ orderBy: { date: "asc" } }),
        prisma.checkIn.findMany({ orderBy: { date: "asc" } }),
      ]);

    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: {
        settings: {
          timezone: settings.timezone,
        },
        lifeAreas,
        goals,
        milestones,
        steps,
        habits,
        habitLogs,
        checkIns,
      },
    };

    const fileName = `to-turn-goal-backup-${todayKey}.json`;
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
