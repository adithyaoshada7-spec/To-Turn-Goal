# GEMINI.md — To Turn Goal Rulebook

> **Core Formula:** `Goal + Deadline + Plan = Strategy`
> A lifetime, private personal goal & strategy tracker built to remain simple to run, debug, back up, and deploy on Vercel + Supabase PostgreSQL.

---

## 1. Tech Stack & Architecture

| Layer | Technology | Notes |
| :--- | :--- | :--- |
| **Framework** | Next.js 15 (App Router) + React 19 + TypeScript | Single full-stack codebase (`src/app/`) |
| **Styling** | Tailwind CSS v3 (`darkMode: "class"`) + Lucide Icons | Clean Linear/Notion minimalist UI, Light/Dark/System theme |
| **Database & ORM** | Prisma ORM v6 + PostgreSQL (Supabase) | Serverless-ready via `DATABASE_URL` (pooler) & `DIRECT_URL` |
| **Validation** | Zod (`src/lib/validators.ts`) | Runtime validation for all API payloads and JSON backup imports |

### Key Directories
- `prisma/schema.prisma` — Relational schema (7 models) & datasource config.
- `prisma/seed.ts` — Idempotently seeds the 5 default Life Areas (`Health`, `Career`, `Finance`, `Learning`, `Personal`).
- `src/lib/` — Pure domain logic (`strategy.ts`, `habits.ts`, `dates.ts`, `validators.ts`, `defaults.ts`, `prisma.ts`, `api.ts`, `types.ts`).
- `src/app/api/` — RESTful JSON API routes using Next.js Route Handlers.
- `src/components/` — Reusable UI components (`AppShell`, `GoalFormModal`, `ProgressPaceBar`, `PacingBadge`, `ConsistencyHeatmap`, `ThemeProvider`).
- `src/app/` — App Router pages (`/`, `/goals`, `/goals/[id]`, `/timeline`, `/habits`, `/settings`).

---

## 2. Database Schema (`prisma/schema.prisma`)

> **Schema Convention:** `datasource db` uses `provider = "postgresql"` with both `url = env("DATABASE_URL")` (Supabase transaction pooler for Vercel serverless runtime) and `directUrl = env("DIRECT_URL")` (direct Postgres connection for Prisma CLI migrations/push). All enum-like columns (`progressMode`, `status`, `priority`, `frequency`) are stored as `String` and enforced via TypeScript types (`src/lib/types.ts`) and Zod schemas (`src/lib/validators.ts`) for maximum portability and zero-friction `schemaVersion: 1` JSON backups.

### Models & Relations

1. **`LifeArea`**
   - `id` (`String @id @default(cuid())`)
   - `name` (`String @unique`)
   - `color` (`String`, hex `#RRGGBB`, default `#6366f1`)
   - `icon` (`String`, Lucide icon key, default `target`)
   - `sortOrder` (`Int`, default `0`)
   - `createdAt` (`DateTime`)
   - Relation: `goals Goal[]`

2. **`Goal`**
   - `id` (`String @id @default(cuid())`)
   - `lifeAreaId` (`String?`, relation `onDelete: SetNull` — deleting a Life Area never deletes goals)
   - `title`, `description`, `why` (*motivation*), `strategyNotes` (*living playbook*)
   - `startDate` (`DateTime`), `deadline` (`DateTime`)
   - `progressMode` (`"AUTO_TASKS" | "NUMERIC"`, default `"AUTO_TASKS"`)
   - `currentValue` (`Float`, default `0`), `targetValue` (`Float`, default `100`), `unit` (`String`)
   - `status` (`"ACTIVE" | "PAUSED" | "COMPLETED" | "ARCHIVED"`, default `"ACTIVE"`)
   - `priority` (`"LOW" | "MEDIUM" | "HIGH"`, default `"MEDIUM"`)
   - `completedAt` (`DateTime?`), `createdAt`, `updatedAt`
   - Relations (all `onDelete: Cascade`): `milestones Milestone[]`, `steps ActionStep[]`, `habits Habit[]`, `checkIns CheckIn[]`

3. **`Milestone`**
   - `id`, `goalId` (`onDelete: Cascade`), `title`, `targetDate` (`DateTime`), `isCompleted` (`Boolean`), `sortOrder` (`Int`), `createdAt`
   - Relation: `steps ActionStep[]`

4. **`ActionStep`**
   - `id`, `goalId` (`onDelete: Cascade`), `milestoneId` (`String?`, `onDelete: SetNull`)
   - `title`, `dueDate` (`DateTime?`), `isCompleted` (`Boolean`), `completedAt` (`DateTime?`)
   - `priority` (`"LOW" | "MEDIUM" | "HIGH"`), `sortOrder` (`Int`), `createdAt`

5. **`Habit`**
   - `id`, `goalId` (`onDelete: Cascade`), `title`
   - `frequency` (`"DAILY" | "WEEKLY"`, default `"DAILY"`)
   - `targetPerWeek` (`Int`, `1..7`, default `7`)
   - `isActive` (`Boolean`, default `true`), `createdAt`
   - Relation: `logs HabitLog[]` (`onDelete: Cascade`)

6. **`HabitLog`**
   - `id`, `habitId` (`onDelete: Cascade`)
   - `date` (`String` in `YYYY-MM-DD` local calendar format)
   - `completed` (`Boolean`, default `true`), `note` (`String`), `createdAt`
   - Unique constraint: `@@unique([habitId, date])`

7. **`CheckIn`**
   - `id`, `goalId` (`onDelete: Cascade`), `date` (`DateTime`)
   - `progressSnapshot` (`Float`, `0..100` captured at check-in time)
   - `confidence` (`Int`, `1..5`)
   - `wins`, `blockers`, `strategyAdjustment` (`String`)
   - `createdAt` (`DateTime`)

---

## 3. Core Business Logic & Formulas

### A. Calendar Date Normalization (`src/lib/dates.ts`)
- All day-difference math uses `diffCalendarDays(from, to)`, which normalizes inputs to UTC midnight for their calendar date (`YYYY-MM-DD` or local `Y/M/D`) so time-of-day and daylight savings never skew deadline countdowns.
- Habit log dates are always stored as `"YYYY-MM-DD"` strings (`toDateKey(date)`).

### B. Strategy & Pacing Engine (`src/lib/strategy.ts` -> `computeGoalMetrics`)
1. **Actual Progress (`0..100`, 1 decimal):**
   - If `status === "COMPLETED"`: `100`
   - Else if `progressMode === "NUMERIC"`: `clamp((currentValue / targetValue) * 100, 0, 100)`
   - Else (`AUTO_TASKS`):
     - If `steps.length > 0`: `(completedSteps / totalSteps) * 100`
     - Else if `milestones.length > 0`: `(completedMilestones / totalMilestones) * 100`
     - Else `0`
2. **Time Horizon & Expected Progress:**
   - `totalDays = max(1, diffCalendarDays(startDate, deadline))`
   - `elapsedDays = clamp(diffCalendarDays(startDate, today), 0, totalDays)`
   - `daysRemaining = diffCalendarDays(today, deadline)`
   - `expectedProgress`: `0` if `today <= startDate`, `100` if `today >= deadline`, else `round((elapsedDays / totalDays) * 100)`.
3. **Pace Delta & Status:**
   - `paceDelta = roundOneDecimal(actualProgress - expectedProgress)`
   - `COMPLETED` / `PAUSED` / `ARCHIVED`: mirrors `goal.status`
   - `OVERDUE`: `daysRemaining < 0 && actualProgress < 100`
   - `AHEAD`: `paceDelta >= +10`
   - `ON_TRACK`: `-10 <= paceDelta < +10`
   - `AT_RISK`: `-25 <= paceDelta < -10`
   - `BEHIND`: `paceDelta < -25`
4. **Required Pace Label:**
   - `NUMERIC`: remaining units divided by `daysRemaining` (`X unit / day` if `>= 1/day`, else `X unit / week`).
   - `AUTO_TASKS`: remaining steps divided by `max(1/7, daysRemaining / 7)` (`X steps / week`).

### C. Habit Streaks & Heatmap (`src/lib/habits.ts`)
- **Daily Streak (`computeHabitStats`):** Counts consecutive completed calendar days walking backward from `todayKey` if completed today, otherwise starting from `yesterday` (so checking morning status doesn't erase an active streak).
- **Weekly Streak:** Groups completions by Monday-start week (`getMondayWeekKey`). Counts consecutive weeks meeting `completions >= targetPerWeek`, checking the current week if already met or starting from the previous week.
- **30-Day Consistency:** Percentage of completed days vs. expected hits in the trailing 30-day window (capped at `100%`).
- **Heatmap (`buildHeatmapCells`):** Generates a 7-row (Mon–Sun) × `20` or `52` week grid with intensity levels `0..4` scaled against the maximum daily completions in the window.

---

## 4. API Routes & Backup Contract

### Endpoints (`src/app/api/`)
- `GET/POST /api/areas`, `PATCH/DELETE /api/areas/[id]`
- `GET/POST /api/goals`, `GET/PATCH/DELETE /api/goals/[id]`
- `POST /api/goals/[id]/milestones`, `PATCH/DELETE /api/milestones/[id]`
- `POST /api/goals/[id]/steps`, `PATCH/DELETE /api/steps/[id]`
- `GET /api/habits`, `POST /api/goals/[id]/habits`, `PATCH/DELETE /api/habits/[id]`, `POST /api/habits/[id]/log`
- `POST /api/goals/[id]/checkins`, `DELETE /api/checkins/[id]`
- `GET /api/dashboard` — Aggregated summary, active goals with metrics, today's habits, and prioritized pending steps.
- `GET /api/backup/export` — Downloads versioned JSON backup.
- `POST /api/backup/import` — Validates JSON against `backupSchema` and atomically replaces all tables inside `prisma.$transaction`.
- `POST /api/sample` — Creates one realistic example goal (for onboarding/testing).

### Backup JSON Contract (`schemaVersion: 1`)
```json
{
  "schemaVersion": 1,
  "exportedAt": "ISO-8601 timestamp",
  "data": {
    "lifeAreas": [],
    "goals": [],
    "milestones": [],
    "steps": [],
    "habits": [],
    "habitLogs": [],
    "checkIns": []
  }
}
```
> **Rule:** Never break `schemaVersion: 1` imports. If adding fields in the future, either give them defaults in `backupSchema` or bump `schemaVersion` while keeping a v1 migration path.

---

## 5. Development & Maintenance Rules

1. **Next.js 15 Dynamic Params:** Always await `context.params` in Route Handlers (`const { id } = await context.params`) and use `useParams()` in Client Components.
2. **Prisma Singleton:** Always import `prisma` from `@/lib/prisma` (never instantiate `new PrismaClient()` inside route handlers).
3. **Theme Flicker Prevention:** `src/app/layout.tsx` injects an inline script before hydration to apply `.dark` to `<html>` from `localStorage` key `to-turn-goal-theme`. Keep that key in sync with `ThemeProvider.tsx`.
4. **Local Commands:**
   - Start dev server: `npm run dev` (or double-click `start-app.bat`)
   - Production build check: `npx tsc --noEmit && npm run build` (`build` runs `prisma generate && next build`)
   - Push schema changes to Postgres: `npx prisma db push`
   - Seed default Life Areas: `npm run db:seed`
   - Inspect database visually: `npm run db:studio`
5. **Vercel + Supabase Deployment Checklist:**
   - Create a Supabase project and copy both connection strings from **Project Settings → Database → Connection string**:
     - `DATABASE_URL`: Transaction pooler URL (port `6543`, `?pgbouncer=true`).
     - `DIRECT_URL`: Session / Direct URL (port `5432`).
   - Put both in your local `.env` (never commit `.env`), then push tables and seed starter Life Areas:
     - `npx prisma db push`
     - `npm run db:seed`
   - Push this repository to GitHub, import it into Vercel, and add `DATABASE_URL` and `DIRECT_URL` in **Vercel → Project Settings → Environment Variables**.
   - Deploy (`postinstall` and `build` automatically run `prisma generate`). If migrating prior local data, import your `.json` backup via `/settings`.
