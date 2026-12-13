import { describe, expect, it } from "vitest";
import {
  formatAge,
  formatMyTShort,
  formatMyTTime,
  formatPrice,
  marketStateLabel,
  reasonLabel,
  toMyT,
} from "../src/lib/format";

describe("MYT formatting", () => {
  it("converts UTC to Malaysia time", () => {
    const parts = toMyT(new Date("2026-12-13T06:11:41Z"));
    expect(parts).toMatchObject({
      year: 2026,
      month: 12,
      day: 13,
      hour: 14,
      minute: 11,
      second: 41,
      weekday: "Sun",
    });
    expect(formatMyTTime("2026-12-13T06:11:41Z")).toBe("14:11:41");
    expect(formatMyTShort("2026-12-13T06:11:41Z")).toBe("13 Dec · 14:11 MYT");
  });

  it("rolls the date over at midnight MYT", () => {
    expect(formatMyTShort("2026-12-13T16:30:00Z")).toBe("14 Dec · 00:30 MYT");
  });

  it("handles invalid input without inventing a time", () => {
    expect(formatMyTTime("not-a-date")).toBe("--:--");
    expect(formatMyTShort("not-a-date")).toBe("—");
  });
});

describe("price and age formatting", () => {
  it("formats gold with grouping and two decimals", () => {
    expect(formatPrice("3731.419922", 2)).toBe("3,731.42");
    expect(formatPrice(98.5, 2)).toBe("98.50");
    expect(formatPrice(null)).toBe("—");
    expect(formatPrice("bad")).toBe("—");
  });

  it("formats ages without negative values", () => {
    expect(formatAge(2_000)).toBe("2s ago");
    expect(formatAge(65_000)).toBe("1m 05s ago");
    expect(formatAge(3_700_000)).toBe("1h 01m ago");
    expect(formatAge(-1)).toBe("—");
  });
});

describe("label mapping", () => {
  it("maps reason codes to human copy", () => {
    expect(reasonLabel("MARKET_CLOSED")).toBe("Market closed");
    expect(reasonLabel("NO_PRICE_MOVEMENT")).toBe("Price has not moved");
    expect(reasonLabel("VALIDATION_FAILED")).toBe("Cross-source check failed");
    expect(reasonLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
  });

  it("maps market states", () => {
    expect(marketStateLabel("OPEN")).toBe("Market open");
    expect(marketStateLabel("HOLIDAY")).toBe("Holiday");
    expect(marketStateLabel(null)).toBe("Market state unknown");
  });
});
