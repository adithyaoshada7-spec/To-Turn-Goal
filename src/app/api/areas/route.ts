import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureDefaultLifeAreas } from "@/lib/defaults";
import { createLifeAreaSchema } from "@/lib/validators";
import { handleApiError, jsonOk } from "@/lib/api";

export async function GET() {
  try {
    await ensureDefaultLifeAreas();
    const areas = await prisma.lifeArea.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        _count: { select: { goals: true } },
      },
    });
    return jsonOk(
      areas.map((a) => ({
        id: a.id,
        name: a.name,
        color: a.color,
        icon: a.icon,
        sortOrder: a.sortOrder,
        createdAt: a.createdAt,
        goalCount: a._count.goals,
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createLifeAreaSchema.parse(body);
    const maxOrder = await prisma.lifeArea.aggregate({
      _max: { sortOrder: true },
    });
    const area = await prisma.lifeArea.create({
      data: {
        name: parsed.name,
        color: parsed.color,
        icon: parsed.icon,
        sortOrder: parsed.sortOrder ?? (maxOrder._max.sortOrder ?? -1) + 1,
      },
    });
    return jsonOk(area, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
