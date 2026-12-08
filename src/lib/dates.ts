const MS_PER_DAY = 86_400_000;

/**
 * Checks whether a string is a valid IANA timezone identifier.
 */
export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== "string") return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the YYYY-MM-DD calendar date key for `now` in the specified IANA timezone.
 */
export function getTodayKeyInTimeZone(
  timeZone = "Asia/Colombo",
  now: Date = new Date()
): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  // en-CA formats reliably as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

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
 * Normalizes a Date or YYYY-MM-DD string into a YYYY-MM-DD key.
 */
export function resolveDateKey(input: Date | string = new Date()): string {
  if (typeof input === "string") {
    const match = input.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
    return toDateKey(new Date(input));
  }
  return toDateKey(input);
}

/**
 * Parses a YYYY-MM-DD key into a local Date at midday (avoids DST midnight edges).
 */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

/**
 * Normalizes a Date or ISO/YYYY-MM-DD string to UTC midnight for its calendar date
 * so server UTC vs client local timezone never shifts day counts.
 */
function toUtcMidnightMs(input: Date | string): number {
  if (typeof input === "string") {
    const isoDateMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoDateMatch) {
      const y = Number(isoDateMatch[1]);
      const m = Number(isoDateMatch[2]);
      const d = Number(isoDateMatch[3]);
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
  const d =
    typeof date === "string"
      ? parseDateKey(date)
      : new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return toDateKey(d);
}

export function formatShortDate(input: Date | string): string {
  const d =
    typeof input === "string"
      ? /^\d{4}-\d{2}-\d{2}/.test(input)
        ? parseDateKey(input)
        : new Date(input)
      : input;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatInputDate(input: Date | string): string {
  return resolveDateKey(input);
}

export function formatRelativeCountdown(
  daysRemaining: number,
  isCompleted = false
): string {
  if (isCompleted) return "Completed";
  if (daysRemaining === 0) return "Due today";
  if (daysRemaining === 1) return "1 day left";
  if (daysRemaining > 1) return `${daysRemaining} days left`;
  const overdue = Math.abs(daysRemaining);
  return overdue === 1 ? "1 day overdue" : `${overdue} days overdue`;
}
