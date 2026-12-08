import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createStepSchema } from "@/lib/validators";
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
    const parsed = createStepSchema.parse(body);

    let dueDate: Date | null = null;
    if (parsed.dueDate) {
      dueDate = new Date(parsed.dueDate);
      if (Number.isNaN(dueDate.getTime())) {
        return jsonError("Invalid due date", 400);
      }
    }

    const maxOrder = await prisma.actionStep.aggregate({
      where: { goalId },
      _max: { sortOrder: true },
    });

    const step = await prisma.actionStep.create({
      data: {
        goalId,
        milestoneId: parsed.milestoneId || null,
        title: parsed.title,
        dueDate,
        isCompleted: parsed.isCompleted,
        completedAt: parsed.isCompleted ? new Date() : null,
        priority: parsed.priority,
        sortOrder: parsed.sortOrder ?? (maxOrder._max.sortOrder ?? -1) + 1,
      },
    });

    return jsonOk(step, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
