import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { formatInputDate, getTodayKeyInTimeZone } from "@/lib/dates";
import { computeGoalMetrics } from "@/lib/strategy";
import { handleApiError } from "@/lib/api";

function csvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET() {
  try {
    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    const goals = await prisma.goal.findMany({
      where: { deletedAt: null },
      include: {
        lifeArea: true,
        milestones: true,
        steps: true,
        _count: { select: { habits: true, checkIns: true } },
      },
      orderBy: [{ status: "asc" }, { deadline: "asc" }],
    });

    const header = [
      "Life Area",
      "Title",
      "Status",
      "Priority",
      "Start Date",
      "Deadline",
      "Days Remaining",
      "Progress Mode",
      "Actual Progress %",
      "Expected Progress %",
      "Pacing Status",
      "Required Pace",
      "Steps Completed",
      "Steps Total",
      "Habits Count",
      "CheckIns Count",
    ];

    const rows = goals.map((g) => {
      const m = computeGoalMetrics(g, todayKey);
      return [
        g.lifeArea?.name ?? "Uncategorized",
        g.title,
        g.status,
        g.priority,
        formatInputDate(g.startDate),
        formatInputDate(g.deadline),
        m.daysRemaining,
        g.progressMode,
        m.actualProgress,
        m.expectedProgress,
        m.pacingStatus,
        m.requiredPaceLabel,
        m.stepsSummary.completed,
        m.stepsSummary.total,
        g._count.habits,
        g._count.checkIns,
      ]
        .map(csvCell)
        .join(",");
    });

    const csv = [header.map(csvCell).join(","), ...rows].join("\r\n");
    const filename = `to-turn-goal-goals-${todayKey}.csv`;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
