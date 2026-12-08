import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateStepSchema } from "@/lib/validators";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.actionStep.findUnique({ where: { id } });
    if (!existing) return jsonError("Step not found", 404);

    const body = await req.json();
    const parsed = updateStepSchema.parse(body);

    let dueDate: Date | null | undefined = undefined;
    if (parsed.dueDate !== undefined) {
      if (parsed.dueDate === null || parsed.dueDate === "") {
        dueDate = null;
      } else {
        dueDate = new Date(parsed.dueDate);
        if (Number.isNaN(dueDate.getTime())) {
          return jsonError("Invalid due date", 400);
        }
      }
    }

    let completedAt = existing.completedAt;
    if (parsed.isCompleted === true && !existing.isCompleted) {
      completedAt = new Date();
    } else if (parsed.isCompleted === false) {
      completedAt = null;
    }

    const updated = await prisma.actionStep.update({
      where: { id },
      data: {
        ...(parsed.milestoneId !== undefined ? { milestoneId: parsed.milestoneId || null } : {}),
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(parsed.isCompleted !== undefined
          ? { isCompleted: parsed.isCompleted, completedAt }
          : {}),
        ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
        ...(parsed.sortOrder !== undefined ? { sortOrder: parsed.sortOrder } : {}),
      },
    });

    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.actionStep.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
