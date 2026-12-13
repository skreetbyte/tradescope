import type { MarketState } from "@tradescope/contracts";

export interface MarketCalendarConfig {
  timeZone: string;
  openWeekday: number;
  openMinutes: number;
  closeWeekday: number;
  closeMinutes: number;
  dailyBreakStartMinutes: number | null;
  dailyBreakEndMinutes: number | null;
  preOpenMinutes: number;
  holidays: string[];
}

/**
 * COMEX/spot gold reference session in New York time.
 * Sunday 18:00 ET -> Friday 17:00 ET, with a daily 17:00-18:00 ET break.
 * Holidays are full-day closures; early-close days are added when verified.
 */
export const XAUUSD_CALENDAR: MarketCalendarConfig = {
  timeZone: "America/New_York",
  openWeekday: 0,
  openMinutes: 18 * 60,
  closeWeekday: 5,
  closeMinutes: 17 * 60,
  dailyBreakStartMinutes: 17 * 60,
  dailyBreakEndMinutes: 18 * 60,
  preOpenMinutes: 30,
  holidays: ["2026-12-25", "2027-01-01"],
};

interface ZonedParts {
  weekday: number;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const WEEKDAYS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  const weekday = WEEKDAYS[values.weekday];
  if (weekday === undefined) throw new Error(`Unsupported weekday: ${values.weekday}`);

  return {
    weekday,
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

function dateKey(parts: ZonedParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function getMarketState(
  now: Date,
  config: MarketCalendarConfig = XAUUSD_CALENDAR,
): MarketState {
  const parts = getZonedParts(now, config.timeZone);

  if (config.holidays.includes(dateKey(parts))) return "HOLIDAY";

  const minutes = parts.hour * 60 + parts.minute;
  const weekday = parts.weekday;

  if (weekday === 6) return "CLOSED";

  if (weekday === config.openWeekday) {
    if (minutes < config.openMinutes - config.preOpenMinutes) return "CLOSED";
    if (minutes < config.openMinutes) return "PRE_OPEN";
    return "OPEN";
  }

  if (weekday === config.closeWeekday && minutes >= config.closeMinutes) {
    return "CLOSED";
  }

  if (
    config.dailyBreakStartMinutes !== null &&
    config.dailyBreakEndMinutes !== null &&
    minutes >= config.dailyBreakStartMinutes &&
    minutes < config.dailyBreakEndMinutes
  ) {
    return minutes >= config.dailyBreakEndMinutes - config.preOpenMinutes
      ? "PRE_OPEN"
      : "CLOSED";
  }

  return "OPEN";
}
