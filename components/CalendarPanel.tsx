"use client";

import { useMemo } from "react";
import {
  calculateDayFromSorted,
  FLOOR_TARGET,
  istLongDate,
  requiredOfficeTime,
  type DayTotals,
  type Swipe,
} from "@/lib/attendance";

type CalendarPanelProps = {
  sortedSwipes: Swipe[];
  month: string;
  selected: string;
  todayDay: string;
  todayTotals: DayTotals;
  selectedSwipeCount: number;
  onSelectDay: (day: string) => void;
  onMoveMonth: (delta: number) => void;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarPanel({
  sortedSwipes,
  month,
  selected,
  todayDay,
  todayTotals,
  selectedSwipeCount,
  onSelectDay,
  onMoveMonth,
}: CalendarPanelProps) {
  const { first, daysList, monthLabel } = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y, m - 1, 1, 12)));

    // Compute non-today cells only when swipes/month/todayDay change (not every second).
    const nowRef = new Date(`${todayDay}T12:00:00+05:30`);
    const list = Array.from({ length: count }, (_, i) => {
      const day = `${month}-${String(i + 1).padStart(2, "0")}`;
      const totals =
        day === todayDay ? null : calculateDayFromSorted(sortedSwipes, day, nowRef);
      return { day, dayNumber: i + 1, totals };
    });

    return { first: firstDow, daysList: list, monthLabel: label };
  }, [month, sortedSwipes, todayDay]);

  return (
    <section className="panel calendar-middle">
      <div className="between">
        <div>
          <div className="eyebrow">ATTENDANCE CALENDAR</div>
          <h2>Choose a date</h2>
        </div>
        <div className="actions">
          <button aria-label="Previous month" onClick={() => onMoveMonth(-1)}>
            ‹
          </button>
          <b>{monthLabel}</b>
          <button aria-label="Next month" onClick={() => onMoveMonth(1)}>
            ›
          </button>
        </div>
      </div>

      <div className="calendar compact-calendar">
        {WEEKDAYS.map((d) => (
          <div className="weekday" key={d}>
            {d}
          </div>
        ))}
        {Array.from({ length: first }, (_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {daysList.map(({ day, dayNumber, totals }) => {
          const t = day === todayDay ? todayTotals : totals!;
          const complete = t.office >= requiredOfficeTime(t) && t.floor >= FLOOR_TARGET;
          const statusClass = complete ? "done" : t.rows.length ? "started" : "";
          return (
            <button
              key={day}
              className={`day ${statusClass}${day === todayDay ? " today" : ""}${
                day === selected ? " selected" : ""
              }`}
              onClick={() => onSelectDay(day)}
            >
              <b>{dayNumber}</b>
              <small>{complete ? "✓" : t.rows.length ? "•" : "—"}</small>
            </button>
          );
        })}
      </div>

      <div className="selected-day-note">
        Selected: <b>{istLongDate(selected)}</b> ·{" "}
        {selected === todayDay ? "Today" : "Historical date"} · {selectedSwipeCount} swipes
      </div>
    </section>
  );
}

