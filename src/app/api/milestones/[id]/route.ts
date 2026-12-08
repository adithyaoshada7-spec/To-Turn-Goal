import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateMilestoneSchema } from "@/lib/validators";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateMilestoneSchema.parse(body);

    let targetDate: Date | undefined;
    if (parsed.targetDate !== undefined) {
      targetDate = new Date(parsed.targetDate);
      if (Number.isNaN(targetDate.getTime())) {
        return jsonError("Invalid target date", 400);
      }
    }

    const updated = await prisma.milestone.update({
      where: { id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(targetDate !== undefined ? { targetDate } : {}),
        ...(parsed.isCompleted !== undefined ? { isCompleted: parsed.isCompleted } : {}),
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
    await prisma.milestone.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
