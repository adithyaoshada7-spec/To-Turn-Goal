import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createMilestoneSchema } from "@/lib/validators";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: goalId } = await context.params;
    const body = await req.json();
    const parsed = createMilestoneSchema.parse(body);

    const targetDate = new Date(parsed.targetDate);
    if (Number.isNaN(targetDate.getTime())) {
      return jsonError("Invalid target date", 400);
    }

    const milestone = await prisma.milestone.create({
      data: {
        goalId,
        title: parsed.title,
        targetDate,
        isCompleted: parsed.isCompleted,
        sortOrder: parsed.sortOrder ?? 0,
      },
      include: { steps: true },
    });

    return jsonOk(milestone, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
