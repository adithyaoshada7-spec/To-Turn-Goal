import { prisma } from "@/lib/prisma";
import { ensureDefaultLifeAreas } from "@/lib/defaults";
import { getAppSettings } from "@/lib/settings";
import { addDaysToKey, getTodayKeyInTimeZone, parseDateKey } from "@/lib/dates";
import { handleApiError, jsonOk } from "@/lib/api";

export async function POST() {
  try {
    await ensureDefaultLifeAreas();
    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    const learningArea = await prisma.lifeArea.findFirst({
      where: { name: "Learning" },
    });
    const fallbackArea = await prisma.lifeArea.findFirst();
    const areaId = learningArea?.id ?? fallbackArea?.id ?? null;

    const today = parseDateKey(todayKey);
    const start = parseDateKey(addDaysToKey(todayKey, -21));
    const deadline = parseDateKey(addDaysToKey(todayKey, 69));

    const m1Date = parseDateKey(addDaysToKey(todayKey, -5));
    const m2Date = parseDateKey(addDaysToKey(todayKey, 25));

    const goal = await prisma.goal.create({
      data: {
        lifeAreaId: areaId,
        title: "Build Fluency in System Design & Architecture",
        description: "Master core distributed systems patterns through deliberate study and real mini-projects.",
        why: "Stronger system design skills unlock senior engineering autonomy and long-term career leverage.",
        strategyNotes:
          "1. Protect 45 minutes every morning before checking messages.\n2. Pair every chapter with one hands-on diagram or prototype.\n3. Review progress every Sunday and adjust scope if pacing slips.",
        startDate: start,
        deadline,
        progressMode: "AUTO_TASKS",
        currentValue: 0,
        targetValue: 100,
        unit: "",
        status: "ACTIVE",
        priority: "HIGH",
      },
    });

    const m1 = await prisma.milestone.create({
      data: {
        goalId: goal.id,
        title: "Foundations & Core Trade-offs",
        targetDate: m1Date,
        isCompleted: true,
        sortOrder: 0,
      },
    });

    const m2 = await prisma.milestone.create({
      data: {
        goalId: goal.id,
        title: "Build 3 Case Study Prototypes",
        targetDate: m2Date,
        isCompleted: false,
        sortOrder: 1,
      },
    });

    await prisma.actionStep.createMany({
      data: [
        {
          goalId: goal.id,
          milestoneId: m1.id,
          title: "Summarize caching, sharding, and replication patterns",
          isCompleted: true,
          completedAt: start,
          priority: "HIGH",
          sortOrder: 0,
        },
        {
          goalId: goal.id,
          milestoneId: m1.id,
          title: "Complete 4 architecture breakdown sketches",
          isCompleted: true,
          completedAt: m1Date,
          priority: "MEDIUM",
          sortOrder: 1,
        },
        {
          goalId: goal.id,
          milestoneId: m2.id,
          title: "Design & implement rate limiter prototype",
          dueDate: new Date(today.getTime() + 5 * 86_400_000),
          isCompleted: false,
          priority: "HIGH",
          sortOrder: 2,
        },
        {
          goalId: goal.id,
          milestoneId: m2.id,
          title: "Design event-driven notification queue",
          dueDate: new Date(today.getTime() + 14 * 86_400_000),
          isCompleted: false,
          priority: "MEDIUM",
          sortOrder: 3,
        },
        {
          goalId: goal.id,
          milestoneId: null,
          title: "Write final personal reference playbook",
          isCompleted: false,
          priority: "LOW",
          sortOrder: 4,
        },
      ],
    });

    const habit = await prisma.habit.create({
      data: {
        goalId: goal.id,
        title: "45 min focused study & diagramming",
        frequency: "DAILY",
        targetPerWeek: 7,
        isActive: true,
      },
    });

    const logDays = [-6, -5, -4, -2, -1];
    for (const offset of logDays) {
      await prisma.habitLog.create({
        data: {
          habitId: habit.id,
          date: addDaysToKey(todayKey, offset),
          completed: true,
        },
      });
    }

    await prisma.checkIn.create({
      data: {
        goalId: goal.id,
        progressSnapshot: 40,
        confidence: 4,
        wins: "Finished foundations milestone ahead of schedule and built a solid morning study streak.",
        blockers: "Evening sessions get interrupted easily.",
        strategyAdjustment: "Shifted all deep study blocks strictly to 7:00 AM before work.",
      },
    });

    return jsonOk({ id: goal.id }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
