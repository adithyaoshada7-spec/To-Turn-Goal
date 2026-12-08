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
- `prisma/schema.prisma` — Relational schema (8 models: `AppSetting` + 7 core models) & datasource config.
- `prisma/seed.ts` — Idempotently seeds the 5 default Life Areas (`Health`, `Career`, `Finance`, `Learning`, `Personal`).
- `src/lib/` — Pure domain logic (`strategy.ts`, `habits.ts`, `dates.ts`, `settings.ts`, `validators.ts`, `defaults.ts`, `prisma.ts`, `api.ts`, `types.ts`).
- `src/app/api/` — RESTful JSON API routes, exports, and healthcheck using Next.js Route Handlers.
- `src/components/` — Reusable UI components (`AppShell`, `CommandPalette`, `ToastProvider`, `ConfirmModal`, `GoalFormModal`, `ProgressPaceBar`, `PacingBadge`, `ConsistencyHeatmap`, `ThemeProvider`).
- `src/app/` — App Router pages (`/`, `/goals`, `/goals/[id]`, `/timeline`, `/habits`, `/settings`), PWA manifest/icons, `robots.ts`, and error boundaries.

---

## 2. Database Schema (`prisma/schema.prisma`)

> **Schema Convention:** `datasource db` uses `provider = "postgresql"` with both `url = env("DATABASE_URL")` (Supabase transaction pooler for Vercel serverless runtime) and `directUrl = env("DIRECT_URL")` (direct Postgres connection for Prisma CLI migrations/push). All enum-like columns (`progressMode`, `status`, `priority`, `frequency`) are stored as `String` and enforced via TypeScript types (`src/lib/types.ts`) and Zod schemas (`src/lib/validators.ts`) for maximum portability and zero-friction `schemaVersion: 1` JSON backups.

### Models & Relations

0. **`AppSetting`** (singleton `id = "default"`)
   - `timezone` (`String`, IANA timezone, default `"Asia/Colombo"`), `updatedAt` (`DateTime`)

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
   - `completedAt` (`DateTime?`), `deletedAt` (`DateTime?` — soft-delete timestamp), `createdAt`, `updatedAt`
   - Relations (all `onDelete: Cascade`): `milestones Milestone[]`, `steps ActionStep[]`, `habits Habit[]`, `checkIns CheckIn[]`
   - **Soft-Delete Rule:** `DELETE /api/goals/[id]` sets `deletedAt = now()` so goals move to Trash (`GET /api/goals?trash=true`) and can be restored (`POST /api/goals/[id]/restore`). Only `DELETE /api/goals/[id]?permanent=true` hard-deletes a goal.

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

### A. Calendar Date & Timezone Normalization (`src/lib/dates.ts` & `src/lib/settings.ts`)
- Vercel serverless functions run in UTC, so all server routes resolve "today" using `getTodayKeyInTimeZone(settings.timezone)` (stored in `AppSetting`, defaulting to `"Asia/Colombo"` and configurable in `/settings`).
- All day-difference math uses `diffCalendarDays(from, to)`, which extracts `YYYY-MM-DD` directly from ISO/date strings and normalizes to UTC midnight so server vs client timezone never shifts deadline countdowns.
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
- `GET /api/health` — Live database connectivity check (`SELECT 1`).
- `GET/PATCH /api/settings` — Reads/updates singleton `AppSetting.timezone` and returns `todayKey`.
- `GET /api/settings/overview` — Single aggregated payload (`timezone`, `todayKey`, `areas`, `trashedGoals`) for `/settings`.
- `GET/POST /api/areas`, `PATCH/DELETE /api/areas/[id]`
- `GET/POST /api/goals` (supports `?trash=true`), `GET/PATCH/DELETE /api/goals/[id]` (soft-deletes by default; `?permanent=true` hard-deletes), `POST /api/goals/[id]/restore`
- `POST /api/goals/[id]/milestones`, `PATCH/DELETE /api/milestones/[id]`
- `POST /api/goals/[id]/steps`, `PATCH/DELETE /api/steps/[id]`
- `GET /api/habits` (returns `{ todayKey, habits }`), `POST /api/goals/[id]/habits`, `PATCH/DELETE /api/habits/[id]`, `POST /api/habits/[id]/log`
- `POST /api/goals/[id]/checkins`, `DELETE /api/checkins/[id]`
- `GET /api/dashboard` — Aggregated summary, active goals with metrics, today's habits, and prioritized pending steps.
- `GET /api/export/markdown` — Downloads human-readable Markdown Strategy Report.
- `GET /api/export/csv` — Downloads RFC-4180 CSV summary of all active/archived goals.
- `GET /api/backup/export` — Downloads versioned JSON backup (includes `settings` and `deletedAt`).
- `POST /api/backup/import` — Enforces 10 MB payload limit, validates JSON against `backupSchema`, and atomically restores all tables inside `prisma.$transaction`.
- `POST /api/sample` — Creates one realistic example goal (for onboarding/testing).

### Backup JSON Contract (`schemaVersion: 1`)
```json
{
  "schemaVersion": 1,
  "exportedAt": "ISO-8601 timestamp",
  "data": {
    "settings": { "timezone": "Asia/Colombo" },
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
> **Rule:** Never break `schemaVersion: 1` imports. Optional fields (`settings`, `goals[].deletedAt`) ensure older v1 backups import seamlessly.

---

## 5. Development & Maintenance Rules

1. **Next.js 15 Dynamic Params:** Always await `context.params` in Route Handlers (`const { id } = await context.params`) and use `useParams()` in Client Components.
2. **Prisma Singleton:** Always import `prisma` from `@/lib/prisma` (never instantiate `new PrismaClient()` inside route handlers).
3. **Theme Flicker Prevention:** `src/app/layout.tsx` injects an inline script before hydration to apply `.dark` to `<html>` from `localStorage` key `to-turn-goal-theme`. Keep that key in sync with `ThemeProvider.tsx`.
4. **Production UX & Privacy Rules:**
   - Never use `window.confirm` or `window.alert` — always use `ConfirmModal` (`src/components/ConfirmModal.tsx`) and `useToast()` (`src/components/ToastProvider.tsx`).
   - `CommandPalette` (`Ctrl+K` / `Cmd+K`) provides instant search across goals, routes, and actions.
   - `src/app/robots.ts` (`Disallow: /`) + `robots: { index: false, follow: false }` prevent search engines from indexing the personal Vercel deployment; `next.config.ts` attaches standard security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`).
   - `src/app/manifest.ts`, `src/app/icon.tsx`, `src/app/apple-icon.tsx`, and `public/icon.svg` power mobile PWA installation alongside the mobile bottom navigation bar in `AppShell.tsx`.
5. **Performance & Optimistic UI Architecture:**
   - **Single-Query Mutations:** Hot mutation routes (`/api/habits/[id]/log`, `/api/steps/[id]`, `/api/goals/[id]/steps`, `/api/goals/[id]/milestones`, `/api/goals/[id]/habits`, `/api/goals/[id]`) execute a single Prisma write and map `P2025`/`P2003` errors to `404` via `handleApiError` (`src/lib/api.ts`).
   - **0ms Optimistic Recomputation:** Client pages recompute `computeGoalMetrics()` and `computeHabitStats()` locally for instant UI feedback (with automatic rollback + error toast on failure), debouncing rapid numeric `+1`/`-1` updates (`350ms`).
   - **Client SWR Cache:** `src/lib/client-cache.ts` caches route payloads in memory (`dashboard`, `goals`, `timeline`, `habits`, `settings-overview`, `areas`, `goal:<id>`) for zero-flash tab transitions while revalidating in the background.
6. **Local Commands:**
   - Start dev server: `npm run dev` (or double-click `start-app.bat`)
   - Production build check: `npx tsc --noEmit && npm run build` (`build` runs `prisma generate && next build`)
   - Push schema changes to Postgres: `npx prisma db push`
   - Seed default Life Areas: `npm run db:seed`
   - Inspect database visually: `npm run db:studio`
7. **Vercel + Supabase Deployment Checklist:**
   - Create a Supabase project and copy both connection strings from **Project Settings → Database → Connection string**:
     - `DATABASE_URL`: Transaction pooler URL (port `6543`, `?pgbouncer=true`).
     - `DIRECT_URL`: Session / Direct URL (port `5432`).
   - Put both in your local `.env` (never commit `.env`), then push tables and seed starter Life Areas:
     - `npx prisma db push`
     - `npm run db:seed`
   - Push this repository to GitHub, import it into Vercel, and add `DATABASE_URL` and `DIRECT_URL` in **Vercel → Project Settings → Environment Variables**.
   - Deploy (`postinstall` and `build` automatically run `prisma generate`). If migrating prior local data, import your `.json` backup via `/settings`.
