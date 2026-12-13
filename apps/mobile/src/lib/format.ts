const MYT_OFFSET_MS = 8 * 60 * 60 * 1_000;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export interface MyTParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** MYT is UTC+8 with no DST; shifting the epoch avoids relying on Intl time zones. */
export function toMyT(date: Date): MyTParts {
  const shifted = new Date(date.getTime() + MYT_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    weekday: WEEKDAYS[shifted.getUTCDay()],
  };
}

const pad = (value: number): string => String(value).padStart(2, "0");

export function formatMyTTime(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "--:--";
  const p = toMyT(date);
  return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

export function formatMyTShort(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "—";
  const p = toMyT(date);
  return `${p.day} ${MONTHS[p.month - 1]} · ${pad(p.hour)}:${pad(p.minute)} MYT`;
}

export function formatPrice(
  value: string | number | null | undefined,
  decimals = 2,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return "—";
  const fixed = numeric.toFixed(decimals);
  const [whole, fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}

export function formatAge(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return "—";
  const seconds = Math.floor(ms / 1_000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${pad(seconds % 60)}s ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${pad(minutes % 60)}m ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h ago`;
}

const REASON_LABELS: Record<string, string> = {
  OK: "Feed current",
  NO_DATA: "No data received",
  MARKET_CLOSED: "Market closed",
  MARKET_HOLIDAY: "Market holiday",
  MARKET_PRE_OPEN: "Pre-open",
  CALENDAR_UNKNOWN: "Market calendar unknown",
  TRANSPORT_DOWN: "Feed disconnected",
  FEED_DOWN: "Feed down",
  AGE_EXCEEDED: "Price is old",
  UNVERIFIED_TIMESTAMP: "Timestamp unverified",
  PROVIDER_DELAY: "Provider delay",
  NO_PRICE_MOVEMENT: "Price has not moved",
  CLIENT_SILENT_DROP: "Stream went silent",
  VALIDATION_FAILED: "Cross-source check failed",
};

export function reasonLabel(reason: string | null | undefined): string {
  if (!reason) return "Unknown";
  return REASON_LABELS[reason] ?? reason;
}

export function marketStateLabel(state: string | null | undefined): string {
  switch (state) {
    case "OPEN":
      return "Market open";
    case "CLOSED":
      return "Market closed";
    case "PRE_OPEN":
      return "Pre-open";
    case "HOLIDAY":
      return "Holiday";
    default:
      return "Market state unknown";
  }
}
