import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateLifeAreaSchema } from "@/lib/validators";
import { handleApiError, jsonOk } from "@/lib/api";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateLifeAreaSchema.parse(body);
    const updated = await prisma.lifeArea.update({
      where: { id },
      data: parsed,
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
    await prisma.lifeArea.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
