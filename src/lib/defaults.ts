import { prisma } from "@/lib/prisma";

export const DEFAULT_LIFE_AREAS = [
  { name: "Health", color: "#10b981", icon: "heart-pulse", sortOrder: 0 },
  { name: "Career", color: "#6366f1", icon: "briefcase", sortOrder: 1 },
  { name: "Finance", color: "#f59e0b", icon: "wallet", sortOrder: 2 },
  { name: "Learning", color: "#0ea5e9", icon: "book-open", sortOrder: 3 },
  { name: "Personal", color: "#ec4899", icon: "sparkles", sortOrder: 4 },
] as const;

let areasChecked = false;

export async function ensureDefaultLifeAreas() {
  if (areasChecked) return;

  const count = await prisma.lifeArea.count();
  if (count > 0) {
    areasChecked = true;
    return;
  }

  for (const area of DEFAULT_LIFE_AREAS) {
    await prisma.lifeArea.upsert({
      where: { name: area.name },
      update: {},
      create: {
        name: area.name,
        color: area.color,
        icon: area.icon,
        sortOrder: area.sortOrder,
      },
    });
  }
  areasChecked = true;
}
