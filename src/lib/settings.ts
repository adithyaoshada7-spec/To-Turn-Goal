import { prisma } from "@/lib/prisma";
import { isValidTimeZone } from "@/lib/dates";

export const DEFAULT_TIMEZONE = "Asia/Colombo";

let cachedSettings: {
  id: string;
  timezone: string;
  updatedAt: Date;
} | null = null;
let cachedAt = 0;
const SETTINGS_TTL_MS = 10_000;

export async function getAppSettings() {
  if (cachedSettings && Date.now() - cachedAt < SETTINGS_TTL_MS) {
    return cachedSettings;
  }

  try {
    let settings = await prisma.appSetting.findUnique({
      where: { id: "default" },
    });
    if (!settings) {
      settings = await prisma.appSetting.upsert({
        where: { id: "default" },
        update: {},
        create: {
          id: "default",
          timezone: DEFAULT_TIMEZONE,
        },
      });
    }
    cachedSettings = settings;
    cachedAt = Date.now();
    return settings;
  } catch {
    return (
      cachedSettings ?? {
        id: "default",
        timezone: DEFAULT_TIMEZONE,
        updatedAt: new Date(),
      }
    );
  }
}

export async function updateAppSettings(data: { timezone: string }) {
  const timezone = isValidTimeZone(data.timezone)
    ? data.timezone
    : DEFAULT_TIMEZONE;
  const updated = await prisma.appSetting.upsert({
    where: { id: "default" },
    update: { timezone },
    create: { id: "default", timezone },
  });
  cachedSettings = updated;
  cachedAt = Date.now();
  return updated;
}
