import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKey } from "@/lib/dates";
import { handleApiError } from "@/lib/api";

export async function GET() {
  try {
    const [lifeAreas, goals, milestones, steps, habits, habitLogs, checkIns] =
      await Promise.all([
        prisma.lifeArea.findMany({ orderBy: { sortOrder: "asc" } }),
        prisma.goal.findMany({ orderBy: { createdAt: "asc" } }),
        prisma.milestone.findMany({ orderBy: { sortOrder: "asc" } }),
        prisma.actionStep.findMany({ orderBy: { sortOrder: "asc" } }),
        prisma.habit.findMany({ orderBy: { createdAt: "asc" } }),
        prisma.habitLog.findMany({ orderBy: { date: "asc" } }),
        prisma.checkIn.findMany({ orderBy: { date: "asc" } }),
      ]);

    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: {
        lifeAreas,
        goals,
        milestones,
        steps,
        habits,
        habitLogs,
        checkIns,
      },
    };

    const fileName = `to-turn-goal-backup-${toDateKey()}.json`;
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
