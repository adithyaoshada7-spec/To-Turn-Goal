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
    const body = await req.json();
    const parsed = createStepSchema.parse(body);

    let dueDate: Date | null = null;
    if (parsed.dueDate) {
      dueDate = new Date(parsed.dueDate);
      if (Number.isNaN(dueDate.getTime())) {
        return jsonError("Invalid due date", 400);
      }
    }

    const step = await prisma.actionStep.create({
      data: {
        goalId,
        milestoneId: parsed.milestoneId || null,
        title: parsed.title,
        dueDate,
        isCompleted: parsed.isCompleted,
        completedAt: parsed.isCompleted ? new Date() : null,
        priority: parsed.priority,
        sortOrder: parsed.sortOrder ?? 0,
      },
    });

    return jsonOk(step, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
