import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { backupSchema } from "@/lib/validators";
import { isValidTimeZone } from "@/lib/dates";
import { handleApiError, jsonError, jsonOk } from "@/lib/api";

const MAX_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(req: NextRequest) {
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BACKUP_BYTES) {
      return jsonError("Backup file exceeds the 10 MB limit", 413);
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return jsonError("Invalid JSON file", 400);
    }

    const parsed = backupSchema.parse(body);
    const {
      settings,
      lifeAreas,
      goals,
      milestones,
      steps,
      habits,
      habitLogs,
      checkIns,
    } = parsed.data;

    await prisma.$transaction(async (tx) => {
      // Clear child tables first, then parents
      await tx.checkIn.deleteMany();
      await tx.habitLog.deleteMany();
      await tx.habit.deleteMany();
      await tx.actionStep.deleteMany();
      await tx.milestone.deleteMany();
      await tx.goal.deleteMany();
      await tx.lifeArea.deleteMany();

      if (settings && isValidTimeZone(settings.timezone)) {
        await tx.appSetting.upsert({
          where: { id: "default" },
          update: { timezone: settings.timezone },
          create: { id: "default", timezone: settings.timezone },
        });
      }

      if (lifeAreas.length > 0) {
        await tx.lifeArea.createMany({
          data: lifeAreas.map((a) => ({
            id: a.id,
            name: a.name,
            color: a.color,
            icon: a.icon,
            sortOrder: a.sortOrder,
            createdAt: new Date(a.createdAt),
          })),
        });
      }

      if (goals.length > 0) {
        await tx.goal.createMany({
          data: goals.map((g) => ({
            id: g.id,
            lifeAreaId: g.lifeAreaId,
            title: g.title,
            description: g.description,
            why: g.why,
            strategyNotes: g.strategyNotes,
            startDate: new Date(g.startDate),
            deadline: new Date(g.deadline),
            progressMode: g.progressMode,
            currentValue: g.currentValue,
            targetValue: g.targetValue,
            unit: g.unit,
            status: g.status,
            priority: g.priority,
            completedAt: g.completedAt ? new Date(g.completedAt) : null,
            deletedAt: g.deletedAt ? new Date(g.deletedAt) : null,
            createdAt: new Date(g.createdAt),
            updatedAt: new Date(g.updatedAt),
          })),
        });
      }

      if (milestones.length > 0) {
        await tx.milestone.createMany({
          data: milestones.map((m) => ({
            id: m.id,
            goalId: m.goalId,
            title: m.title,
            targetDate: new Date(m.targetDate),
            isCompleted: m.isCompleted,
            sortOrder: m.sortOrder,
            createdAt: new Date(m.createdAt),
          })),
        });
      }

      if (steps.length > 0) {
        await tx.actionStep.createMany({
          data: steps.map((s) => ({
            id: s.id,
            goalId: s.goalId,
            milestoneId: s.milestoneId,
            title: s.title,
            dueDate: s.dueDate ? new Date(s.dueDate) : null,
            isCompleted: s.isCompleted,
            completedAt: s.completedAt ? new Date(s.completedAt) : null,
            priority: s.priority,
            sortOrder: s.sortOrder,
            createdAt: new Date(s.createdAt),
          })),
        });
      }

      if (habits.length > 0) {
        await tx.habit.createMany({
          data: habits.map((h) => ({
            id: h.id,
            goalId: h.goalId,
            title: h.title,
            frequency: h.frequency,
            targetPerWeek: h.targetPerWeek,
            isActive: h.isActive,
            createdAt: new Date(h.createdAt),
          })),
        });
      }

      if (habitLogs.length > 0) {
        await tx.habitLog.createMany({
          data: habitLogs.map((l) => ({
            id: l.id,
            habitId: l.habitId,
            date: l.date,
            completed: l.completed,
            note: l.note,
            createdAt: new Date(l.createdAt),
          })),
        });
      }

      if (checkIns.length > 0) {
        await tx.checkIn.createMany({
          data: checkIns.map((c) => ({
            id: c.id,
            goalId: c.goalId,
            date: new Date(c.date),
            progressSnapshot: c.progressSnapshot,
            confidence: c.confidence,
            wins: c.wins,
            blockers: c.blockers,
            strategyAdjustment: c.strategyAdjustment,
            createdAt: new Date(c.createdAt),
          })),
        });
      }
    });

    return jsonOk({
      restored: true,
      counts: {
        lifeAreas: lifeAreas.length,
        goals: goals.length,
        milestones: milestones.length,
        steps: steps.length,
        habits: habits.length,
        habitLogs: habitLogs.length,
        checkIns: checkIns.length,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
