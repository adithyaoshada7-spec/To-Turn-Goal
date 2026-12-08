import { PrismaClient } from "@prisma/client";
import { DEFAULT_LIFE_AREAS } from "../src/lib/defaults";

const prisma = new PrismaClient();

async function main() {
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
  console.log("Seeded default Life Areas.");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
