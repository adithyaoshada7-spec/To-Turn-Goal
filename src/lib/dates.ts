const MS_PER_DAY = 86_400_000;

/**
 * Formats a Date as a local calendar date key: YYYY-MM-DD.
 */
export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Parses a YYYY-MM-DD key into a local Date at midnight.
 */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * Normalizes a Date or ISO string to UTC midnight based on its local calendar date
 * (or UTC date when constructed from a pure YYYY-MM-DD string) so daylight savings
 * or time-of-day never shifts day counts.
 */
function toUtcMidnightMs(input: Date | string): number {
  if (typeof input === "string") {
    // Handle pure YYYY-MM-DD strings cleanly
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
      const [y, m, d] = input.split("-").map(Number);
      return Date.UTC(y, m - 1, d);
    }
    const parsed = new Date(input);
    return Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return Date.UTC(input.getFullYear(), input.getMonth(), input.getDate());
}

/**
 * Returns whole calendar days from `from` to `to` (positive when `to` is in the future).
 */
export function diffCalendarDays(from: Date | string, to: Date | string): number {
  return Math.round((toUtcMidnightMs(to) - toUtcMidnightMs(from)) / MS_PER_DAY);
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD key.
 */
export function addDaysToKey(key: string, days: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

/**
 * Returns YYYY-MM-DD of the Monday for the week containing `date`.
 */
export function getMondayWeekKey(date: Date | string): string {
  const d = typeof date === "string" ? parseDateKey(date) : new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return toDateKey(d);
}

export function formatShortDate(input: Date | string): string {
  const d = typeof input === "string" ? ( /^\d{4}-\d{2}-\d{2}$/.test(input) ? parseDateKey(input) : new Date(input) ) : input;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatInputDate(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  return toDateKey(d);
}

export function formatRelativeCountdown(daysRemaining: number, isCompleted = false): string {
  if (isCompleted) return "Completed";
  if (daysRemaining === 0) return "Due today";
  if (daysRemaining === 1) return "1 day left";
  if (daysRemaining > 1) return `${daysRemaining} days left`;
  const overdue = Math.abs(daysRemaining);
  return overdue === 1 ? "1 day overdue" : `${overdue} days overdue`;
}
