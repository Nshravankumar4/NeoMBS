import { describe, it, expect } from "vitest";
import {
  findUnclosedPriorDay,
  calculateDay,
  expectedExit,
  validateSwipes,
  istDate as istDateForTest,
  istLongDate,
  istTime,
  localDateTimeToIso,
  isGInAllowed,
  remainingOfficeTime,
  requiredOfficeTime,
  type Swipe,
} from "./attendance";

const base = "2026-12-07T";
const row = (id: string, type: Swipe["swipe_type"], time: string): Swipe => ({
  id,
  swipe_type: type,
  swipe_timestamp: `${base}${time}:00+05:30`,
  swipe_source: "AUTOMATIC",
});

describe("attendance engine", () => {
  it("calculates the requested 9h02 office / 8h floor example", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:01"),
      row("3", "3_OUT", "12:00"),
      row("4", "3_IN", "13:00"),
      row("5", "3_OUT", "18:01"),
      row("6", "G_OUT", "18:02"),
    ];
    const t = calculateDay(rows, "2026-12-07", new Date("2026-12-08T00:00:00Z"));
    expect(t.office).toBe(9 * 3600000 + 2 * 60000);
    expect(t.floor).toBe(8 * 3600000);
    expect(t.breakMs).toBe(62 * 60000);
    expect(validateSwipes(rows)).toBeNull();
  });

  it("rejects leaving office while still on third floor", () => {
    expect(
      validateSwipes([row("1", "G_IN", "09:00"), row("2", "3_IN", "09:01"), row("3", "G_OUT", "18:00")])
    ).toContain("3 OUT");
  });

  it("supports multiple office and floor sessions", () => {
    expect(
      validateSwipes([
        row("1", "G_IN", "08:00"),
        row("2", "3_IN", "08:01"),
        row("3", "3_OUT", "12:00"),
        row("4", "G_OUT", "12:01"),
        row("5", "G_IN", "13:00"),
        row("6", "3_IN", "13:01"),
        row("7", "3_OUT", "18:00"),
        row("8", "G_OUT", "18:01"),
      ])
    ).toBeNull();
  });

  it("counts time between a temporary G OUT and the next G IN as break within the first-to-last office span", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:05"),
      row("3", "3_OUT", "12:00"),
      row("4", "G_OUT", "12:05"),
      row("5", "G_IN", "12:35"),
      row("6", "3_IN", "12:40"),
      row("7", "3_OUT", "17:45"),
      row("8", "G_OUT", "17:50"),
    ];
    const t = calculateDay(rows, "2026-12-07", new Date("2026-12-08T00:00:00Z"));
    expect(t.office).toBe(8 * 3600000 + 50 * 60000);
    expect(t.floor).toBe(8 * 3600000);
    expect(t.breakMs).toBe(50 * 60000);
  });

  it("calculates projected exit based on the larger remaining target", () => {
    const t = {
      office: 8 * 3600000,
      floor: 7 * 3600000,
      breakMs: 3600000,
      openOffice: null,
      openFloor: null,
      rows: [],
    };
    const now = new Date("2026-12-07T10:00:00Z");
    expect(expectedExit(t, now).remaining).toBe(3600000);
  });

  it("groups timestamps by India date, not UTC date", () => {
    const s = row("1", "G_IN", "23:30");
    expect(istDateForTest(s.swipe_timestamp)).toBe("2026-12-07");
  });

  it("allows an office session to cross IST midnight and splits time into each date", () => {
    const rows: Swipe[] = [
      { id: "1", swipe_type: "G_IN", swipe_timestamp: "2026-12-07T22:30:00+05:30", swipe_source: "AUTOMATIC" },
      { id: "2", swipe_type: "3_IN", swipe_timestamp: "2026-12-07T22:40:00+05:30", swipe_source: "AUTOMATIC" },
      { id: "3", swipe_type: "3_OUT", swipe_timestamp: "2026-12-08T00:20:00+05:30", swipe_source: "AUTOMATIC" },
      { id: "4", swipe_type: "G_OUT", swipe_timestamp: "2026-12-08T00:30:00+05:30", swipe_source: "AUTOMATIC" },
    ];
    expect(validateSwipes(rows)).toBeNull();
    expect(calculateDay(rows, "2026-12-07").office).toBe(90 * 60000);
    expect(calculateDay(rows, "2026-12-07").floor).toBe(80 * 60000);
    expect(calculateDay(rows, "2026-12-08").office).toBe(30 * 60000);
    expect(calculateDay(rows, "2026-12-08").floor).toBe(20 * 60000);
  });

  it("counts the portion of an unfinished overnight session on the previous date", () => {
    const rows: Swipe[] = [
      { id: "1", swipe_type: "G_IN", swipe_timestamp: "2026-12-07T22:30:00+05:30", swipe_source: "AUTOMATIC" },
      { id: "2", swipe_type: "3_IN", swipe_timestamp: "2026-12-07T22:40:00+05:30", swipe_source: "AUTOMATIC" },
    ];
    const now = new Date("2026-12-08T01:00:00+05:30");
    expect(calculateDay(rows, "2026-12-07", now).office).toBe(90 * 60000);
    expect(calculateDay(rows, "2026-12-07", now).floor).toBe(80 * 60000);
    expect(calculateDay(rows, "2026-12-08", now).office).toBe(60 * 60000);
    expect(calculateDay(rows, "2026-12-08", now).floor).toBe(60 * 60000);
  });

  it("rejects an invalid date or out-of-range time and accepts noon/midnight in IST", () => {
    expect(() => localDateTimeToIso("2026-02-30", "09:00 AM")).toThrow("real calendar date");
    expect(() => localDateTimeToIso("2026-12-07", "13:00 PM")).toThrow("12-hour time");
    expect(() => localDateTimeToIso("2026-12-07", "09:75 AM")).toThrow("12-hour time");
    expect(istTime(localDateTimeToIso("2026-12-07", "12:00 AM"))).toContain("12:00 AM");
    expect(istTime(localDateTimeToIso("2026-12-07", "12:00 PM"))).toContain("12:00 PM");
  });

  it("handles empty or malformed dates safely in istLongDate", () => {
    expect(() => istLongDate("")).not.toThrow();
    expect(() => istLongDate("not-a-date")).not.toThrow();
    expect(istLongDate("")).toBe("Invalid date");
    expect(istLongDate("2026-12-07")).toContain("December");
  });

  it("allows G IN from 1 AM through 10:59 PM IST and rejects the boundary times", () => {
    expect(isGInAllowed("2026-12-07T01:00:00+05:30")).toBe(true);
    expect(isGInAllowed("2026-12-07T22:59:59+05:30")).toBe(true);
    expect(isGInAllowed("2026-12-07T00:59:59+05:30")).toBe(false);
    expect(isGInAllowed("2026-12-07T23:00:00+05:30")).toBe(false);
    expect(
      validateSwipes([{ id: "a", swipe_type: "G_IN", swipe_timestamp: "2026-12-07T23:00:00+05:30", swipe_source: "MANUAL" }])
    ).toContain("01:00 AM");
  });

  it("allows simultaneous ground and third-floor entry and exit swipes", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "G_OUT", "12:30"),
      row("5", "G_IN", "13:00"),
      row("6", "3_IN", "13:00"),
      row("7", "3_OUT", "18:00"),
      row("8", "G_OUT", "18:00"),
    ];
    const totals = calculateDay(rows, "2026-12-07", new Date("2026-12-08T00:00:00Z"));
    expect(validateSwipes(rows)).toBeNull();
    expect(totals.office).toBe(9 * 3600000);
    expect(totals.floor).toBe(8 * 3600000);
    expect(totals.breakMs).toBe(3600000);
  });

  it("credits extra third-floor time toward the one-hour break allowance", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "3_IN", "12:45"),
      row("5", "3_OUT", "18:00"),
      row("6", "G_OUT", "18:00"),
    ];
    const totals = calculateDay(rows, "2026-12-07", new Date("2026-12-08T00:00:00Z"));
    expect(totals.office).toBe(9 * 3600000);
    expect(totals.floor).toBe(8 * 3600000 + 15 * 60000);
    expect(totals.breakMs).toBe(60 * 60000);
  });

  it("keeps the expected exit steady during a temporary outside break", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "G_OUT", "12:30"),
    ];
    const at1245 = calculateDay(rows, "2026-12-07", new Date("2026-12-07T12:45:00+05:30"));
    expect(at1245.office).toBe(3.5 * 3600000);
    expect(at1245.floor).toBe(3 * 3600000);
    expect(expectedExit(at1245, new Date("2026-12-07T12:45:00+05:30")).time?.toISOString()).toBe(
      new Date("2026-12-07T18:00:00+05:30").toISOString()
    );
    const at1315 = calculateDay(rows, "2026-12-07", new Date("2026-12-07T13:15:00+05:30"));
    expect(at1315.office).toBe(3.5 * 3600000);
    expect(expectedExit(at1315, new Date("2026-12-07T13:15:00+05:30")).time?.toISOString()).toBe(
      new Date("2026-12-07T18:15:00+05:30").toISOString()
    );
  });

  it("accounts for extended office target in remainingOfficeTime when break exceeds one hour", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "3_IN", "13:30"),
    ];
    const at1800 = new Date("2026-12-07T18:00:00+05:30");
    const totals = calculateDay(rows, "2026-12-07", at1800);
    expect(totals.office).toBe(9 * 3600000);
    expect(totals.floor).toBe(7.5 * 3600000);
    expect(totals.breakMs).toBe(90 * 60000);
    expect(requiredOfficeTime(totals)).toBe(9.5 * 3600000);
    expect(remainingOfficeTime(totals, at1800)).toBe(30 * 60000);
  });

  it("freezes completed attendance after final G OUT when checked later", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "G_OUT", "12:30"),
      row("5", "G_IN", "13:00"),
      row("6", "3_IN", "13:00"),
      row("7", "3_OUT", "18:00"),
      row("8", "G_OUT", "18:00"),
    ];
    const now = new Date("2026-12-07T20:00:00+05:30");
    const totals = calculateDay(rows, "2026-12-07", now);
    expect(totals.office).toBe(9 * 3600000);
    expect(totals.floor).toBe(8 * 3600000);
    expect(totals.breakMs).toBe(3600000);
    expect(expectedExit(totals, now)).toMatchObject({ time: null, remaining: 0 });
  });

  it("keeps recorded totals frozen after an early final G OUT", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "G_OUT", "12:30"),
    ];
    const now = new Date("2026-12-07T20:00:00+05:30");
    const totals = calculateDay(rows, "2026-12-07", now);
    expect(totals.office).toBe(3.5 * 3600000);
    expect(totals.floor).toBe(3 * 3600000);
    expect(totals.breakMs).toBe(30 * 60000);
    expect(expectedExit(totals, now).remaining).toBe(5 * 3600000);
  });

  it("does not apply a live outside projection to a past date", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "G_OUT", "12:30"),
    ];
    const now = new Date("2026-12-08T20:00:00+05:30");
    const totals = calculateDay(rows, "2026-12-07", now);
    expect(totals.office).toBe(3.5 * 3600000);
    expect(expectedExit(totals, now).remaining).toBe(5.5 * 3600000);
  });

  it("checks the four floor/break combinations against the independent targets", () => {
    const cases = [
      {
        name: "8h floor and 1h break",
        rows: [
          row("1", "G_IN", "09:00"),
          row("2", "3_IN", "09:00"),
          row("3", "3_OUT", "12:00"),
          row("4", "3_IN", "13:00"),
          row("5", "3_OUT", "18:00"),
          row("6", "G_OUT", "18:00"),
        ],
        office: 9 * 3600000,
        floor: 8 * 3600000,
        remaining: 0,
      },
      {
        name: "8h floor and 1h15 break",
        rows: [
          row("1", "G_IN", "09:00"),
          row("2", "3_IN", "09:00"),
          row("3", "3_OUT", "12:00"),
          row("4", "3_IN", "13:15"),
          row("5", "3_OUT", "18:15"),
          row("6", "G_OUT", "18:15"),
        ],
        office: 9.25 * 3600000,
        floor: 8 * 3600000,
        remaining: 0,
      },
      {
        name: "8h15 floor and 45m break",
        rows: [
          row("1", "G_IN", "09:00"),
          row("2", "3_IN", "09:00"),
          row("3", "3_OUT", "12:00"),
          row("4", "3_IN", "12:45"),
          row("5", "3_OUT", "18:00"),
          row("6", "G_OUT", "18:00"),
        ],
        office: 9 * 3600000,
        floor: 8.25 * 3600000,
        remaining: 0,
      },
      {
        name: "8h floor and 30m break",
        rows: [
          row("1", "G_IN", "09:00"),
          row("2", "3_IN", "09:00"),
          row("3", "3_OUT", "12:00"),
          row("4", "3_IN", "12:30"),
          row("5", "3_OUT", "17:30"),
          row("6", "G_OUT", "17:30"),
        ],
        office: 8.5 * 3600000,
        floor: 8 * 3600000,
        remaining: 30 * 60000,
      },
    ];
    for (const c of cases) {
      const totals = calculateDay(c.rows, "2026-12-07", new Date("2026-12-08T00:00:00Z"));
      expect(totals.office, c.name).toBe(c.office);
      expect(totals.floor, c.name).toBe(c.floor);
      expect(
        expectedExit(
          totals,
          new Date(
            c.name === "8h floor and 30m break"
              ? "2026-12-07T17:30:00+05:30"
              : "2026-12-07T18:00:00+05:30"
          )
        ).remaining,
        c.name
      ).toBe(c.remaining);
    }
  });

  it("credits extra floor time beyond eight hours into the one-hour break allowance", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "3_IN", "12:45"),
      row("5", "3_OUT", "18:00"),
      row("6", "G_OUT", "18:00"),
    ];
    const totals = calculateDay(rows, "2026-12-07", new Date("2026-12-08T00:00:00Z"));
    expect(totals.office).toBe(9 * 3600000);
    expect(totals.floor).toBe(8 * 3600000 + 15 * 60000);
    expect(totals.breakMs).toBe(60 * 60000);
    expect(expectedExit(totals, new Date("2026-12-07T18:00:00+05:30")).remaining).toBe(0);
  });

  it("counts a temporary ground-floor exit and return inside one first-to-final office span", () => {
    const rows = [
      row("1", "G_IN", "09:00"),
      row("2", "3_IN", "09:00"),
      row("3", "3_OUT", "12:00"),
      row("4", "G_OUT", "12:10"),
      row("5", "G_IN", "12:40"),
      row("6", "3_IN", "12:45"),
      row("7", "3_OUT", "18:00"),
      row("8", "G_OUT", "18:00"),
    ];
    const totals = calculateDay(rows, "2026-12-07", new Date("2026-12-08T00:00:00Z"));
    expect(totals.office).toBe(9 * 3600000);
    expect(totals.floor).toBe(8 * 3600000 + 15 * 60000);
    expect(totals.breakMs).toBe(60 * 60000);
  });

  it("does not show an expected exit time before G IN is recorded", () => {
    const empty = calculateDay([], "2026-12-29", new Date("2026-12-29T21:30:00+05:30"));
    const exit = expectedExit(empty, new Date("2026-12-29T21:30:00+05:30"));
    expect(exit.time).toBeNull();
    expect(exit.remaining).toBe(9 * 3600000);
    expect(exit.note).toContain("G IN");
  });

  it("rejects duplicate timestamps for the same swipe action", () => {
    expect(validateSwipes([row("1", "G_IN", "09:00"), row("2", "G_IN", "09:00")])).toContain(
      "valid entry/exit pair"
    );
  });

  it("starts a clean day when a new IST-day G IN follows an unfinished prior-day session", () => {
    const rows: Swipe[] = [
      { id: "1", swipe_type: "G_IN", swipe_timestamp: "2026-12-07T09:00:00+05:30", swipe_source: "AUTOMATIC" },
      { id: "2", swipe_type: "3_IN", swipe_timestamp: "2026-12-07T09:05:00+05:30", swipe_source: "AUTOMATIC" },
      { id: "3", swipe_type: "G_IN", swipe_timestamp: "2026-12-08T09:00:00+05:30", swipe_source: "AUTOMATIC" },
    ];
    const t = calculateDay(rows, "2026-12-08", new Date("2026-12-08T10:00:00+05:30"));
    expect(t.rows).toHaveLength(1);
    expect(t.office).toBe(60 * 60000);
    expect(t.floor).toBe(0);
    expect(t.openOffice).toBe("2026-12-08T09:00:00+05:30");
    expect(validateSwipes(rows)).toBeNull();
  });

  it("does not bleed a stale forgotten prior-day session into today with 0 swipes", () => {
    const rows: Swipe[] = [
      { id: "1", swipe_type: "G_IN", swipe_timestamp: "2026-12-28T09:00:00+05:30", swipe_source: "AUTOMATIC" },
      { id: "2", swipe_type: "3_IN", swipe_timestamp: "2026-12-28T09:05:00+05:30", swipe_source: "AUTOMATIC" },
    ];
    const now = new Date("2026-12-29T21:04:00+05:30");
    const dec29 = calculateDay(rows, "2026-12-29", now);
    expect(dec29.rows).toHaveLength(0);
    expect(dec29.office).toBe(0);
    expect(dec29.floor).toBe(0);
    expect(dec29.openOffice).toBeNull();
    expect(dec29.openFloor).toBeNull();

    const dec28 = calculateDay(rows, "2026-12-28", now);
    expect(dec28.office).toBe(5 * 60000);
    expect(dec28.floor).toBe(0);

    expect(findUnclosedPriorDay(rows, "2026-12-29")).toEqual({
      day: "2026-12-28",
      openType: "3_IN",
    });
  });
});
