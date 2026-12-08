import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { habitLogSchema } from "@/lib/validators";
import { handleApiError, jsonOk } from "@/lib/api";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: habitId } = await context.params;
    const body = await req.json();
    const parsed = habitLogSchema.parse(body);

    const log = await prisma.habitLog.upsert({
      where: {
        habitId_date: {
          habitId,
          date: parsed.date,
        },
      },
      update: {
        completed: parsed.completed,
        note: parsed.note,
      },
      create: {
        habitId,
        date: parsed.date,
        completed: parsed.completed,
        note: parsed.note,
      },
    });

    return jsonOk(log);
  } catch (error) {
    return handleApiError(error);
  }
}
