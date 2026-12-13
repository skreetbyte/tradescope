import { describe, expect, it } from "vitest";
import { getMarketState, XAUUSD_CALENDAR } from "../src";

const stateAt = (iso: string) => getMarketState(new Date(iso), XAUUSD_CALENDAR);

describe("XAUUSD market calendar", () => {
  it("is closed on Sunday before the open", () => {
    expect(stateAt("2026-12-13T05:49:00Z")).toBe("CLOSED");
  });

  it("is pre-open 15 minutes before the Sunday open", () => {
    expect(stateAt("2026-12-13T22:45:00Z")).toBe("PRE_OPEN");
  });

  it("is open after the Sunday open", () => {
    expect(stateAt("2026-12-13T23:05:00Z")).toBe("OPEN");
  });

  it("is pre-open during the daily maintenance break", () => {
    expect(stateAt("2026-12-14T22:45:00Z")).toBe("PRE_OPEN");
  });

  it("is open after the daily maintenance break", () => {
    expect(stateAt("2026-12-14T23:05:00Z")).toBe("OPEN");
  });

  it("is open shortly before the Friday close", () => {
    expect(stateAt("2026-12-18T21:55:00Z")).toBe("OPEN");
  });

  it("is closed after the Friday close", () => {
    expect(stateAt("2026-12-18T22:05:00Z")).toBe("CLOSED");
  });

  it("is closed on Saturday", () => {
    expect(stateAt("2026-12-19T12:00:00Z")).toBe("CLOSED");
  });

  it("is closed on a configured holiday", () => {
    expect(stateAt("2026-12-25T15:00:00Z")).toBe("HOLIDAY");
  });

  it("handles US daylight saving time", () => {
    expect(stateAt("2026-07-06T21:05:00Z")).toBe("CLOSED");
    expect(stateAt("2026-07-06T21:35:00Z")).toBe("PRE_OPEN");
    expect(stateAt("2026-07-06T22:05:00Z")).toBe("OPEN");
  });
});
