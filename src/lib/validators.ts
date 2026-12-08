import { z } from "zod";
import { isValidTimeZone } from "@/lib/dates";

export const progressModeSchema = z.enum(["AUTO_TASKS", "NUMERIC"]);
export const goalStatusSchema = z.enum(["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"]);
export const prioritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const habitFrequencySchema = z.enum(["DAILY", "WEEKLY"]);

export const createLifeAreaSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(40),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code")
    .default("#6366f1"),
  icon: z.string().trim().min(1).max(40).default("target"),
  sortOrder: z.number().int().min(0).optional(),
});

export const updateLifeAreaSchema = createLifeAreaSchema.partial();

export const createGoalSchema = z.object({
  lifeAreaId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1, "Goal title is required").max(160),
  description: z.string().trim().max(2000).optional().default(""),
  why: z.string().trim().max(2000).optional().default(""),
  strategyNotes: z.string().max(20000).optional().default(""),
  startDate: z.string().min(1, "Start date is required"),
  deadline: z.string().min(1, "Deadline is required"),
  progressMode: progressModeSchema.optional().default("AUTO_TASKS"),
  currentValue: z.number().min(0).optional().default(0),
  targetValue: z.number().positive("Target must be > 0").optional().default(100),
  unit: z.string().trim().max(30).optional().default(""),
  status: goalStatusSchema.optional().default("ACTIVE"),
  priority: prioritySchema.optional().default("MEDIUM"),
});

export const updateGoalSchema = createGoalSchema.partial();

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Milestone title is required").max(160),
  targetDate: z.string().min(1, "Target date is required"),
  isCompleted: z.boolean().optional().default(false),
  sortOrder: z.number().int().optional(),
});

export const updateMilestoneSchema = createMilestoneSchema.partial();

export const createStepSchema = z.object({
  milestoneId: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Step title is required").max(200),
  dueDate: z.string().nullable().optional(),
  isCompleted: z.boolean().optional().default(false),
  priority: prioritySchema.optional().default("MEDIUM"),
  sortOrder: z.number().int().optional(),
});

export const updateStepSchema = createStepSchema.partial();

export const createHabitSchema = z.object({
  title: z.string().trim().min(1, "Habit title is required").max(160),
  frequency: habitFrequencySchema.optional().default("DAILY"),
  targetPerWeek: z.number().int().min(1).max(7).optional().default(7),
  isActive: z.boolean().optional().default(true),
});

export const updateHabitSchema = createHabitSchema.partial();

export const habitLogSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  completed: z.boolean().default(true),
  note: z.string().max(500).optional().default(""),
});

export const createCheckInSchema = z.object({
  date: z.string().optional(),
  progressSnapshot: z.number().min(0).max(100).optional(),
  confidence: z.number().int().min(1).max(5).default(3),
  wins: z.string().max(4000).optional().default(""),
  blockers: z.string().max(4000).optional().default(""),
  strategyAdjustment: z.string().max(4000).optional().default(""),
});

export const updateSettingsSchema = z.object({
  timezone: z
    .string()
    .trim()
    .min(1)
    .refine(isValidTimeZone, "Invalid IANA timezone identifier"),
});

export const backupSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  data: z.object({
    settings: z
      .object({
        timezone: z.string(),
      })
      .optional(),
    lifeAreas: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        color: z.string(),
        icon: z.string(),
        sortOrder: z.number().int(),
        createdAt: z.string(),
      })
    ),
    goals: z.array(
      z.object({
        id: z.string(),
        lifeAreaId: z.string().nullable(),
        title: z.string(),
        description: z.string(),
        why: z.string(),
        strategyNotes: z.string(),
        startDate: z.string(),
        deadline: z.string(),
        progressMode: progressModeSchema,
        currentValue: z.number(),
        targetValue: z.number(),
        unit: z.string(),
        status: goalStatusSchema,
        priority: prioritySchema,
        completedAt: z.string().nullable(),
        deletedAt: z.string().nullable().optional(),
        createdAt: z.string(),
        updatedAt: z.string(),
      })
    ),
    milestones: z.array(
      z.object({
        id: z.string(),
        goalId: z.string(),
        title: z.string(),
        targetDate: z.string(),
        isCompleted: z.boolean(),
        sortOrder: z.number().int(),
        createdAt: z.string(),
      })
    ),
    steps: z.array(
      z.object({
        id: z.string(),
        goalId: z.string(),
        milestoneId: z.string().nullable(),
        title: z.string(),
        dueDate: z.string().nullable(),
        isCompleted: z.boolean(),
        completedAt: z.string().nullable(),
        priority: prioritySchema,
        sortOrder: z.number().int(),
        createdAt: z.string(),
      })
    ),
    habits: z.array(
      z.object({
        id: z.string(),
        goalId: z.string(),
        title: z.string(),
        frequency: habitFrequencySchema,
        targetPerWeek: z.number().int(),
        isActive: z.boolean(),
        createdAt: z.string(),
      })
    ),
    habitLogs: z.array(
      z.object({
        id: z.string(),
        habitId: z.string(),
        date: z.string(),
        completed: z.boolean(),
        note: z.string(),
        createdAt: z.string(),
      })
    ),
    checkIns: z.array(
      z.object({
        id: z.string(),
        goalId: z.string(),
        date: z.string(),
        progressSnapshot: z.number(),
        confidence: z.number().int(),
        wins: z.string(),
        blockers: z.string(),
        strategyAdjustment: z.string(),
        createdAt: z.string(),
      })
    ),
  }),
});
