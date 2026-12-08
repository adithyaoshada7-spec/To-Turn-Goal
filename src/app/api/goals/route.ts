import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureDefaultLifeAreas } from "@/lib/defaults";
import { getAppSettings } from "@/lib/settings";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { createGoalSchema } from "@/lib/validators";
import { computeGoalMetrics } from "@/lib/strategy";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    await ensureDefaultLifeAreas();
    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const lifeAreaId = searchParams.get("lifeAreaId");
    const search = searchParams.get("search")?.trim();
    const trash = searchParams.get("trash") === "true";

    const goals = await prisma.goal.findMany({
      where: {
        deletedAt: trash ? { not: null } : null,
        ...(status && status !== "ALL" ? { status } : {}),
        ...(lifeAreaId && lifeAreaId !== "ALL" ? { lifeAreaId } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
                { why: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        lifeArea: true,
        milestones: {
          orderBy: [{ targetDate: "asc" }, { sortOrder: "asc" }],
        },
        steps: {
          orderBy: [{ isCompleted: "asc" }, { sortOrder: "asc" }],
        },
        _count: {
          select: { habits: true, checkIns: true },
        },
      },
      orderBy: trash
        ? [{ deletedAt: "desc" }]
        : [{ deadline: "asc" }, { createdAt: "desc" }],
    });

    const enriched = goals.map((goal) => ({
      ...goal,
      metrics: computeGoalMetrics(goal, todayKey),
    }));

    return jsonOk(enriched);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createGoalSchema.parse(body);

    const startDate = new Date(parsed.startDate);
    const deadline = new Date(parsed.deadline);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(deadline.getTime())) {
      return jsonError("Invalid start date or deadline", 400);
    }
    if (deadline < startDate) {
      return jsonError("Deadline must be on or after the start date", 400);
    }

    const goal = await prisma.goal.create({
      data: {
        lifeAreaId: parsed.lifeAreaId || null,
        title: parsed.title,
        description: parsed.description,
        why: parsed.why,
        strategyNotes: parsed.strategyNotes,
        startDate,
        deadline,
        progressMode: parsed.progressMode,
        currentValue: parsed.currentValue,
        targetValue: parsed.targetValue,
        unit: parsed.unit,
        status: parsed.status,
        priority: parsed.priority,
        completedAt: parsed.status === "COMPLETED" ? new Date() : null,
      },
      include: {
        lifeArea: true,
        milestones: true,
        steps: true,
      },
    });

    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    return jsonOk(
      {
        ...goal,
        metrics: computeGoalMetrics(goal, todayKey),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
