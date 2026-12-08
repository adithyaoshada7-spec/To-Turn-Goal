import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHabitSchema } from "@/lib/validators";
import { computeHabitStats } from "@/lib/habits";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: goalId } = await context.params;
    const goal = await prisma.goal.findUnique({ where: { id: goalId } });
    if (!goal) return jsonError("Goal not found", 404);

    const body = await req.json();
    const parsed = createHabitSchema.parse(body);

    const targetPerWeek =
      parsed.frequency === "DAILY" ? 7 : Math.min(7, Math.max(1, parsed.targetPerWeek));

    const habit = await prisma.habit.create({
      data: {
        goalId,
        title: parsed.title,
        frequency: parsed.frequency,
        targetPerWeek,
        isActive: parsed.isActive,
      },
      include: { logs: true },
    });

    return jsonOk(
      {
        ...habit,
        stats: computeHabitStats(habit.logs, habit.frequency, habit.targetPerWeek),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
