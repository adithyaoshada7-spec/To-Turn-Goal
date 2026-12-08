import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { formatShortDate, getTodayKeyInTimeZone } from "@/lib/dates";
import { computeGoalMetrics } from "@/lib/strategy";
import { computeHabitStats } from "@/lib/habits";
import { handleApiError } from "@/lib/api";

export async function GET() {
  try {
    const settings = await getAppSettings();
    const todayKey = getTodayKeyInTimeZone(settings.timezone);

    const goals = await prisma.goal.findMany({
      where: { deletedAt: null },
      include: {
        lifeArea: true,
        milestones: { orderBy: [{ targetDate: "asc" }, { sortOrder: "asc" }] },
        steps: { orderBy: [{ isCompleted: "asc" }, { sortOrder: "asc" }] },
        habits: {
          include: { logs: { orderBy: { date: "desc" } } },
          orderBy: { createdAt: "asc" },
        },
        checkIns: { orderBy: { date: "desc" } },
      },
      orderBy: [{ status: "asc" }, { deadline: "asc" }],
    });

    const lines: string[] = [
      `# To Turn Goal — Strategy Report`,
      ``,
      `- **Exported:** ${todayKey} (${settings.timezone})`,
      `- **Total Goals:** ${goals.length}`,
      ``,
      `---`,
      ``,
    ];

    if (goals.length === 0) {
      lines.push(`No active or archived goals yet.`);
    }

    for (const goal of goals) {
      const m = computeGoalMetrics(goal, todayKey);
      lines.push(`## ${goal.title}`);
      lines.push(``);
      lines.push(
        `- **Life Area:** ${goal.lifeArea?.name ?? "Uncategorized"} | **Status:** ${goal.status} | **Priority:** ${goal.priority}`
      );
      lines.push(
        `- **Timeline:** ${formatShortDate(goal.startDate)} → ${formatShortDate(goal.deadline)} (${m.daysRemaining >= 0 ? `${m.daysRemaining} days left` : `${Math.abs(m.daysRemaining)} days overdue`})`
      );
      lines.push(
        `- **Pacing:** ${m.actualProgress}% actual vs ${m.expectedProgress}% expected (**${m.pacingStatus}**) · Required pace: ${m.requiredPaceLabel}`
      );
      if (goal.progressMode === "NUMERIC") {
        lines.push(
          `- **Numeric Target:** ${goal.currentValue} / ${goal.targetValue} ${goal.unit}`
        );
      }
      if (goal.why) {
        lines.push(`- **Why It Matters:** ${goal.why}`);
      }
      if (goal.strategyNotes) {
        lines.push(``);
        lines.push(`### Strategy Playbook`);
        lines.push(``);
        lines.push(goal.strategyNotes);
      }
      if (goal.milestones.length > 0) {
        lines.push(``);
        lines.push(`### Milestones`);
        for (const ms of goal.milestones) {
          lines.push(
            `- [${ms.isCompleted ? "x" : " "}] ${ms.title} *(Target: ${formatShortDate(ms.targetDate)})*`
          );
        }
      }
      if (goal.steps.length > 0) {
        lines.push(``);
        lines.push(`### Action Steps`);
        for (const st of goal.steps) {
          lines.push(
            `- [${st.isCompleted ? "x" : " "}] ${st.title}${st.dueDate ? ` *(Due: ${formatShortDate(st.dueDate)})*` : ""}`
          );
        }
      }
      if (goal.habits.length > 0) {
        lines.push(``);
        lines.push(`### Recurring Habits`);
        for (const h of goal.habits) {
          const stats = computeHabitStats(
            h.logs,
            h.frequency,
            h.targetPerWeek,
            todayKey
          );
          lines.push(
            `- **${h.title}** (${h.frequency}) — Streak: ${stats.currentStreak}${h.frequency === "WEEKLY" ? "w" : "d"}, Best: ${stats.longestStreak}${h.frequency === "WEEKLY" ? "w" : "d"}, 30d: ${stats.consistency30d}%`
          );
        }
      }
      if (goal.checkIns.length > 0) {
        lines.push(``);
        lines.push(`### Check-ins & Strategy Log`);
        for (const ci of goal.checkIns) {
          lines.push(
            `- **${formatShortDate(ci.date)}** (${ci.progressSnapshot}% · Confidence ${ci.confidence}/5)`
          );
          if (ci.wins) lines.push(`  - *Wins:* ${ci.wins}`);
          if (ci.blockers) lines.push(`  - *Blockers:* ${ci.blockers}`);
          if (ci.strategyAdjustment)
            lines.push(`  - *Adjustment:* ${ci.strategyAdjustment}`);
        }
      }
      lines.push(``);
      lines.push(`---`);
      lines.push(``);
    }

    const filename = `to-turn-goal-report-${todayKey}.md`;
    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
