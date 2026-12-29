export type SwipeType = "G_IN" | "G_OUT" | "3_IN" | "3_OUT";

export type Swipe = {
  id: string;
  user_id?: string;
  swipe_type: SwipeType;
  swipe_timestamp: string;
  swipe_source: "AUTOMATIC" | "MANUAL";
};

export const OFFICE_TARGET = 9 * 60 * 60 * 1000;
export const FLOOR_TARGET = 8 * 60 * 60 * 1000;
export const BREAK_ALLOWANCE = 60 * 60 * 1000;
export const MAX_OPEN_SESSION_MS = 16 * 60 * 60 * 1000;
export const TZ = "Asia/Kolkata";

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

const SWIPE_PRIORITY: Record<SwipeType, number> = {
  G_IN: 0,
  "3_OUT": 1,
  "3_IN": 2,
  G_OUT: 3,
};

export const swipeLabel: Record<SwipeType, string> = {
  G_IN: "G IN",
  G_OUT: "G OUT",
  "3_IN": "3 IN",
  "3_OUT": "3 OUT",
};

export const swipeLocation: Record<SwipeType, string> = {
  G_IN: "Ground floor",
  G_OUT: "Ground floor",
  "3_IN": "3rd floor",
  "3_OUT": "3rd floor",
};

function parseIsoDay(day: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return [y, mo, d];
}

export function isValidIsoDay(day: string): boolean {
  return parseIsoDay(day) !== null;
}

export function istDate(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function istTime(iso: string | Date, seconds = false): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" } : {}),
    hour12: true,
  }).format(new Date(iso));
}

export function istLongDate(day: string): string {
  const parsed = parseIsoDay(day);
  if (!parsed) return day || "Invalid date";
  const [y, m, d] = parsed;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

function istDayBounds(day: string): { start: number; end: number } | null {
  const parsed = parseIsoDay(day);
  if (!parsed) return null;
  const [y, m, d] = parsed;
  const start = Date.UTC(y, m - 1, d) - IST_OFFSET_MS;
  return { start, end: start + DAY_MS };
}

function clippedDuration(
  start: number,
  end: number,
  bounds: { start: number; end: number }
): number {
  return Math.max(0, Math.min(end, bounds.end) - Math.max(start, bounds.start));
}

export function istDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ,
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
  }).format(new Date(iso));
}

export function localDateTimeToIso(date: string, time: string): string {
  const parsed = parseIsoDay(date);
  const t = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if (!parsed || !t) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && !parsed) {
      throw new Error("Enter a real calendar date.");
    }
    throw new Error("Enter a valid date and time, e.g. 01:30 PM.");
  }
  const hour = Number(t[1]);
  const minute = Number(t[2]);
  if (hour < 1 || hour > 12 || minute > 59) {
    throw new Error("Enter a valid 12-hour time between 01:00 and 12:59.");
  }
  const [y, mo, day] = parsed;
  let h = hour % 12;
  if (t[3].toUpperCase() === "PM") h += 12;
  const utc = Date.UTC(y, mo - 1, day, h, minute) - IST_OFFSET_MS;
  return new Date(utc).toISOString();
}

export function isGInAllowed(timestamp: string | Date): boolean {
  const instant = new Date(timestamp).getTime();
  if (!Number.isFinite(instant)) return false;
  const ist = new Date(instant + IST_OFFSET_MS);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return minutes >= 60 && minutes < 23 * 60;
}

export function sortSwipes(input: Swipe[]): Swipe[] {
  return [...input].sort(
    (a, b) =>
      Date.parse(a.swipe_timestamp) - Date.parse(b.swipe_timestamp) ||
      SWIPE_PRIORITY[a.swipe_type] - SWIPE_PRIORITY[b.swipe_type]
  );
}

export function validateSwipes(input: Swipe[]): string | null {
  const sorted = sortSwipes(input);
  let office = false;
  let floor = false;
  let last = -1;
  let currentDay = "";

  for (const s of sorted) {
    const ts = Date.parse(s.swipe_timestamp);
    if (!Number.isFinite(ts)) return "Invalid swipe timestamp.";

    const swipeDay = istDate(s.swipe_timestamp);
    // Allow an overnight session to close after midnight. If the first
    // swipe on a later IST date is a fresh G IN, treat the previous day's
    // unclosed session as abandoned and start a new workday.
    if (swipeDay !== currentDay) {
      if (currentDay && s.swipe_type === "G_IN") {
        office = false;
        floor = false;
      }
      currentDay = swipeDay;
    }

    if (ts === last) {
      const same = sorted.filter((x) => Date.parse(x.swipe_timestamp) === ts);
      if (same.length > 2 || same.filter((x) => x.swipe_type === s.swipe_type).length > 1) {
        return "Only a valid entry/exit pair can share the same timestamp.";
      }
    }
    last = ts;

    if (s.swipe_type === "G_IN") {
      if (!isGInAllowed(s.swipe_timestamp)) {
        return "G IN is allowed only from 01:00 AM (inclusive) until 11:00 PM (exclusive) India Standard Time.";
      }
      if (office) return "G IN rejected: already inside the office.";
      office = true;
    } else if (s.swipe_type === "G_OUT") {
      if (!office) return "G OUT rejected: record G IN first.";
      if (floor) return "G OUT rejected: record 3 OUT first.";
      office = false;
    } else if (s.swipe_type === "3_IN") {
      if (!office) return "3 IN rejected: enter the office first.";
      if (floor) return "3 IN rejected: already on the 3rd floor.";
      floor = true;
    } else if (s.swipe_type === "3_OUT") {
      if (!floor) return "3 OUT rejected: no active 3 IN session.";
      floor = false;
    }
  }

  return null;
}

/**
 * Finds the most recent prior IST day that was left unclosed (e.g., user forgot
 * to swipe 3 OUT / G OUT before leaving) without a closing swipe on that day.
 */
export function findUnclosedPriorDay(
  sorted: Swipe[],
  todayDay: string
): { day: string; openType: "G_IN" | "3_IN" } | null {
  let officeOpen = false;
  let floorOpen = false;
  let currentDay = "";
  let unclosed: { day: string; openType: "G_IN" | "3_IN" } | null = null;

  for (const s of sorted) {
    const swipeDay = istDate(s.swipe_timestamp);
    if (swipeDay >= todayDay) break;

    if (swipeDay !== currentDay) {
      if (currentDay && s.swipe_type === "G_IN") {
        if (officeOpen || floorOpen) {
          unclosed = { day: currentDay, openType: floorOpen ? "3_IN" : "G_IN" };
        }
        officeOpen = false;
        floorOpen = false;
      }
      currentDay = swipeDay;
    }

    if (s.swipe_type === "G_IN") officeOpen = true;
    else if (s.swipe_type === "G_OUT") officeOpen = false;
    else if (s.swipe_type === "3_IN") floorOpen = true;
    else if (s.swipe_type === "3_OUT") floorOpen = false;
  }

  if ((officeOpen || floorOpen) && currentDay && currentDay < todayDay) {
    return { day: currentDay, openType: floorOpen ? "3_IN" : "G_IN" };
  }
  return unclosed;
}

export type DayTotals = {
  office: number;
  floor: number;
  breakMs: number;
  openOffice: string | null;
  openFloor: string | null;
  rows: Swipe[];
};

/**
 * Calculates daily totals from an already-sorted swipe timeline.
 * Prefer this over `calculateDay` when computing many days in a batch.
 */
export function calculateDayFromSorted(
  all: Swipe[],
  day: string,
  now = new Date()
): DayTotals {
  const bounds = istDayBounds(day);
  if (!bounds) {
    return { office: 0, floor: 0, breakMs: 0, openOffice: null, openFloor: null, rows: [] };
  }

  const rows = all.filter((s) => istDate(s.swipe_timestamp) === day);
  const todayIst = istDate(now);
  const nowMs = now.getTime();
  const dayEnd = day === todayIst ? Math.min(nowMs, bounds.end) : bounds.end;

  let officeOpen = false;
  let floorOpen = false;
  let currentDay = "";
  let floor = 0;
  let openOffice: string | null = null;
  let openFloor: string | null = null;
  let lastSwipeTs = 0;

  for (const s of all) {
    const ts = Date.parse(s.swipe_timestamp);
    if (!Number.isFinite(ts)) continue;
    lastSwipeTs = ts;
    const swipeDay = istDate(s.swipe_timestamp);
    // A fresh G IN on a later IST date starts a new attendance day. If no
    // fresh entry exists, a genuinely open overnight session carries over.
    if (swipeDay !== currentDay) {
      if (currentDay && s.swipe_type === "G_IN") {
        officeOpen = false;
        floorOpen = false;
        openOffice = null;
        openFloor = null;
      }
      currentDay = swipeDay;
    }

    if (s.swipe_type === "G_IN") {
      if (!officeOpen) {
        officeOpen = true;
        openOffice = s.swipe_timestamp;
      }
    } else if (s.swipe_type === "G_OUT" && officeOpen) {
      officeOpen = false;
      openOffice = null;
    }

    if (s.swipe_type === "3_IN" && !floorOpen) {
      floorOpen = true;
      openFloor = s.swipe_timestamp;
    } else if (s.swipe_type === "3_OUT" && floorOpen) {
      floor += clippedDuration(Date.parse(openFloor!), ts, bounds);
      floorOpen = false;
      openFloor = null;
    }
  }

  // Treat an unclosed session older than 16 hours as a forgotten prior-day
  // swipe rather than an active shift bleeding into the next day.
  const openStartMs = openOffice ? Date.parse(openOffice) : Number.NaN;
  const isStaleOpen =
    officeOpen &&
    Number.isFinite(openStartMs) &&
    nowMs - openStartMs > MAX_OPEN_SESSION_MS;

  if (floorOpen && openFloor && !isStaleOpen) {
    floor += clippedDuration(Date.parse(openFloor), dayEnd, bounds);
  }

  // Office time is the complete first-G-IN to final-G-OUT span for each
  // attendance day, including temporary G-OUT -> G-IN gaps. A fresh G IN on
  // the next IST date starts a new day; a genuinely overnight session carries
  // across midnight and is clipped into each calendar day.
  const officeSpans: Array<{ start: number; end: number }> = [];
  let spanStart: number | null = null;
  let spanDay: string | null = null;
  let spanEnd: number | null = null;
  let spanOpen = false;
  let spanLastTs: number | null = null;

  for (const s of all) {
    const ts = Date.parse(s.swipe_timestamp);
    if (!Number.isFinite(ts)) continue;
    const swipeDay = istDate(s.swipe_timestamp);

    if (s.swipe_type === "G_IN") {
      if (spanDay !== null && swipeDay !== spanDay) {
        const spanDayBounds = istDayBounds(spanDay);
        const end = spanOpen
          ? spanDayBounds
            ? Math.min(spanDayBounds.end, spanLastTs ?? spanDayBounds.end)
            : spanLastTs
          : spanEnd;
        if (spanStart !== null && end !== null) {
          officeSpans.push({ start: spanStart, end });
        }
        spanStart = null;
        spanEnd = null;
        spanOpen = false;
        spanDay = null;
        spanLastTs = null;
      }
      if (spanDay === null) {
        spanDay = swipeDay;
        spanStart = ts;
      }
      spanOpen = true;
      spanEnd = null;
      spanLastTs = ts;
    } else if (s.swipe_type === "G_OUT" && spanOpen) {
      spanOpen = false;
      spanEnd = ts;
      spanLastTs = ts;
    } else if (spanOpen) {
      spanLastTs = ts;
    }
  }

  if (spanStart !== null && spanDay !== null) {
    const end = spanOpen
      ? isStaleOpen
        ? Math.max(spanStart, spanLastTs ?? lastSwipeTs)
        : nowMs
      : spanEnd;
    if (end !== null) officeSpans.push({ start: spanStart, end });
  }

  const office = officeSpans.reduce(
    (total, span) => total + clippedDuration(span.start, span.end, bounds),
    0
  );

  // Extra 3rd-floor time beyond 8h is credited toward the 1h break allowance
  // (e.g. 45m away + 15m extra 3rd-floor time = 1h allowance used).
  const breakMs = Math.max(0, office - Math.min(floor, FLOOR_TARGET));
  const targetOpen = day === todayIst && officeOpen && !isStaleOpen;

  return {
    office,
    floor,
    breakMs,
    openOffice: targetOpen ? openOffice : null,
    openFloor: day === todayIst && floorOpen && !isStaleOpen ? openFloor : null,
    rows,
  };
}

export function calculateDay(input: Swipe[], day: string, now = new Date()): DayTotals {
  return calculateDayFromSorted(sortSwipes(input), day, now);
}

export function requiredOfficeTime(t: DayTotals): number {
  // Any break allowance over 60 minutes must be made up by extending the
  // first-G-IN to final-G-OUT attendance span. Extra floor time credits break.
  return OFFICE_TARGET + Math.max(0, t.breakMs - BREAK_ALLOWANCE);
}

/**
 * Office span used only for a live exit projection.
 * Recorded totals remain frozen after G OUT. While today's G OUT may be a
 * temporary outside break, project the first-G-IN-to-now span until the user
 * returns. If both targets were already complete at the last G OUT, freeze
 * the projection too: that was the final logout.
 */
export function projectedOfficeSpan(t: DayTotals, now = new Date()): number {
  if (t.openOffice) return t.office;
  const today = istDate(now);
  const bounds = istDayBounds(today);
  if (!bounds) return t.office;

  const firstIn = t.rows.find((s) => s.swipe_type === "G_IN");
  const lastOut = [...t.rows].reverse().find((s) => s.swipe_type === "G_OUT");
  if (!firstIn || !lastOut || today !== istDate(firstIn.swipe_timestamp)) return t.office;

  const nowMs = now.getTime();
  const firstMs = Date.parse(firstIn.swipe_timestamp);
  const lastMs = Date.parse(lastOut.swipe_timestamp);
  if (!Number.isFinite(firstMs) || !Number.isFinite(lastMs) || nowMs < lastMs) return t.office;

  const alreadyComplete = t.office >= requiredOfficeTime(t) && t.floor >= FLOOR_TARGET;
  if (alreadyComplete) return t.office;

  return clippedDuration(firstMs, nowMs, bounds);
}

export function remainingOfficeTime(t: DayTotals, now = new Date()): number {
  const officeSpan = projectedOfficeSpan(t, now);
  const projectedBreak = Math.max(0, officeSpan - Math.min(t.floor, FLOOR_TARGET));
  const projectedOfficeTarget =
    OFFICE_TARGET + Math.max(0, projectedBreak - BREAK_ALLOWANCE);
  return Math.max(0, projectedOfficeTarget - officeSpan);
}

export function expectedExit(
  t: DayTotals,
  now = new Date()
): { time: Date | null; remaining: number; note: string } {
  if (!t.openOffice && t.rows.length === 0 && t.office === 0 && t.floor === 0) {
    return {
      time: null,
      remaining: OFFICE_TARGET,
      note: "Record G IN to start today's exit estimate.",
    };
  }

  const officeLeft = remainingOfficeTime(t, now);
  const floorLeft = Math.max(0, FLOOR_TARGET - t.floor);
  const remaining = Math.max(officeLeft, floorLeft);

  if (remaining === 0) {
    return {
      time: null,
      remaining: 0,
      note: t.openOffice
        ? "Both targets completed. Record G OUT when you physically leave."
        : "Both targets completed for this day.",
    };
  }

  const note = t.openFloor
    ? "Estimate assumes you continue on the 3rd floor."
    : t.openOffice
      ? "Estimate assumes you move to the 3rd floor now."
      : "Estimate assumes you return to the office and resume 3rd-floor work now.";

  return { time: new Date(now.getTime() + remaining), remaining, note };
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}
