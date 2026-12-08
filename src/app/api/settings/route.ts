import { NextRequest } from "next/server";
import { getAppSettings, updateAppSettings } from "@/lib/settings";
import { updateSettingsSchema } from "@/lib/validators";
import { getTodayKeyInTimeZone } from "@/lib/dates";
import { handleApiError, jsonOk } from "@/lib/api";

export async function GET() {
  try {
    const settings = await getAppSettings();
    return jsonOk({
      timezone: settings.timezone,
      todayKey: getTodayKeyInTimeZone(settings.timezone),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = updateSettingsSchema.parse(body);
    const updated = await updateAppSettings({ timezone: parsed.timezone });
    return jsonOk({
      timezone: updated.timezone,
      todayKey: getTodayKeyInTimeZone(updated.timezone),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
