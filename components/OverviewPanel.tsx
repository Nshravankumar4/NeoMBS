"use client";

import {
  BREAK_ALLOWANCE,
  FLOOR_TARGET,
  formatDuration,
  istLongDate,
  istTime,
  OFFICE_TARGET,
  remainingOfficeTime,
  requiredOfficeTime,
  type DayTotals,
} from "@/lib/attendance";

export type GuidanceInfo = {
  title: string;
  body: string;
  next: string;
  kind: string;
};

type OverviewPanelProps = {
  selected: string;
  isToday: boolean;
  now: Date;
  totals: DayTotals;
  status: string;
  guidance: GuidanceInfo;
  exit: { time: Date | null; remaining: number; note: string };
};

export function OverviewPanel({
  selected,
  isToday,
  now,
  totals,
  status,
  guidance,
  exit,
}: OverviewPanelProps) {
  const targetOffice = requiredOfficeTime(totals);
  const remainingOffice = remainingOfficeTime(totals, now);
  const remainingFloor = Math.max(0, FLOOR_TARGET - totals.floor);
  const activeStart = totals.openFloor || totals.openOffice;
  const running = activeStart ? formatDuration(now.getTime() - Date.parse(activeStart)) : "Stopped";

  const pillClass = totals.openFloor
    ? "pill-floor"
    : totals.openOffice
      ? "pill-office"
      : totals.office >= targetOffice && totals.floor >= FLOOR_TARGET
        ? "pill-done"
        : "pill-idle";

  return (
    <section className="panel dashboard-hero">
      <div className="between">
        <div>
          <div className="eyebrow">DAILY ATTENDANCE · INDIA STANDARD TIME</div>
          <h2>{isToday ? "Today's attendance" : `Attendance for ${istLongDate(selected)}`}</h2>
        </div>
        <span className={`status-pill ${pillClass}`}>{status}</span>
      </div>

      <div className="stats">
        <div className="stat office-stat">
          <div className="stat-heading">
            <small>OFFICE TIME</small>
            <span className="target-tag">TARGET {formatDuration(targetOffice)}</span>
          </div>
          <strong>{formatDuration(totals.office)}</strong>
          <small className="metric-caption">
            {targetOffice > OFFICE_TARGET
              ? "Extended past 9h due to break over 1h"
              : "First G IN to last G OUT · includes outside gaps"}
          </small>
          <div className="bar">
            <i style={{ width: `${Math.min(100, (totals.office / targetOffice) * 100)}%` }} />
          </div>
          <small className="remaining-label">
            Remaining: <b>{formatDuration(Math.ceil(remainingOffice / 1000) * 1000)}</b>
          </small>
        </div>

        <div className="stat floor-stat">
          <div className="stat-heading">
            <small>3RD-FLOOR TIME</small>
            <span className="target-tag">TARGET {formatDuration(FLOOR_TARGET)}</span>
          </div>
          <strong>{formatDuration(totals.floor)}</strong>
          <small className="metric-caption">Completed on the 3rd floor</small>
          <div className="bar">
            <i style={{ width: `${Math.min(100, (totals.floor / FLOOR_TARGET) * 100)}%` }} />
          </div>
          <small className="remaining-label">
            Remaining: <b>{formatDuration(Math.ceil(remainingFloor / 1000) * 1000)}</b>
          </small>
        </div>

        <div className="stat break-stat">
          <div className="stat-heading">
            <small>BREAK ALLOWANCE USED</small>
            <span className="target-tag">ALLOWANCE {formatDuration(BREAK_ALLOWANCE)}</span>
          </div>
          <strong>{formatDuration(totals.breakMs)}</strong>
          <small className="metric-caption">
            Actual time away + 3rd-floor time beyond 8 hours
          </small>
          <div className="bar">
            <i
              style={{
                width: `${Math.min(100, (totals.breakMs / BREAK_ALLOWANCE) * 100)}%`,
              }}
            />
          </div>
          <small className={totals.breakMs > BREAK_ALLOWANCE ? "over-limit" : "within-limit"}>
            {totals.breakMs > BREAK_ALLOWANCE
              ? `Over allowance by ${formatDuration(totals.breakMs - BREAK_ALLOWANCE)}`
              : `Allowance left: ${formatDuration(BREAK_ALLOWANCE - totals.breakMs)}`}
          </small>
        </div>
      </div>

      <div className={`guide next-guide ${guidance.kind}`}>
        <div className="eyebrow">YOUR NEXT STEP</div>
        <b className="next-title">{guidance.next}</b>
        <strong>{guidance.title}</strong>
        <div>{guidance.body}</div>
      </div>

      <div className="livegrid">
        <div className="live">
          <small>LIVE SESSION TIMER</small>
          <b>{running}</b>
          <small>
            {totals.openFloor
              ? "Currently on the 3rd floor"
              : totals.openOffice
                ? "Inside the office · not on 3rd floor"
                : "No active session · timer stopped"}
          </small>
        </div>
        <div className="live">
          <small>TOTAL WORK TIME LEFT</small>
          <b>{formatDuration(Math.ceil(exit.remaining / 1000) * 1000)}</b>
          <small>Time still needed to finish both targets, including extra break time</small>
        </div>
        <div className="live exit">
          <small>ESTIMATED OFFICE EXIT · IST</small>
          <b>{exit.time ? istTime(exit.time) : "—"}</b>
          <small>{exit.note}</small>
        </div>
      </div>
    </section>
  );
}

