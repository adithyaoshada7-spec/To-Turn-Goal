import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateHabitSchema } from "@/lib/validators";
import { computeHabitStats } from "@/lib/habits";
import { handleApiError, jsonOk } from "@/lib/api";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateHabitSchema.parse(body);

    const updated = await prisma.habit.update({
      where: { id },
      data: parsed,
      include: { logs: true },
    });

    return jsonOk({
      ...updated,
      stats: computeHabitStats(updated.logs, updated.frequency, updated.targetPerWeek),
    });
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
    await prisma.habit.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
