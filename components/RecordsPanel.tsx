"use client";

import { ChevronDown, ChevronRight, ClipboardList, Download, RefreshCw, Trash2 } from "lucide-react";
import {
  calculateDayFromSorted,
  FLOOR_TARGET,
  formatDuration,
  istDateTime,
  istLongDate,
  isValidIsoDay,
  requiredOfficeTime,
  swipeLabel,
  swipeLocation,
  type Swipe,
} from "@/lib/attendance";

export type AuditRow = {
  id: number;
  swipe_id: string | null;
  action: string;
  old_value: unknown;
  new_value: unknown;
  changed_at: string;
};

type RecordsPanelProps = {
  selected: string;
  now: Date;
  sortedSwipes: Swipe[];
  historyRows: Swipe[];
  reportDates: string[];
  range: string;
  busy: boolean;
  auditOpen: boolean;
  auditLoading: boolean;
  auditRows: AuditRow[];
  onSelectDay: (day: string) => void;
  onOpenEdit: (swipe: Swipe) => void;
  onRemove: (swipe: Swipe) => void;
  onRangeChange: (range: string) => void;
  onExportExcel: () => void;
  onToggleAudit: () => void;
  onRefreshAudit: () => void;
};

export function RecordsPanel({
  selected,
  now,
  sortedSwipes,
  historyRows,
  reportDates,
  range,
  busy,
  auditOpen,
  auditLoading,
  auditRows,
  onSelectDay,
  onOpenEdit,
  onRemove,
  onRangeChange,
  onExportExcel,
  onToggleAudit,
  onRefreshAudit,
}: RecordsPanelProps) {
  return (
    <>
      <section className="panel">
        <div className="between">
          <div>
            <div className="eyebrow">DAILY SWIPE ENTRIES</div>
            <h2>Swipe history · {istLongDate(selected)}</h2>
          </div>
          <label style={{ margin: 0 }}>
            Selected date (IST)
            <input
              aria-label="Select attendance date"
              type="date"
              value={selected}
              onChange={(e) => {
                if (isValidIsoDay(e.target.value)) {
                  onSelectDay(e.target.value);
                }
              }}
            />
          </label>
        </div>

        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Date & time</th>
                <th>Swipe</th>
                <th>Location</th>
                <th>Source</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {historyRows.map((s) => (
                <tr key={s.id}>
                  <td>{istDateTime(s.swipe_timestamp)}</td>
                  <td>{swipeLabel[s.swipe_type]}</td>
                  <td>{swipeLocation[s.swipe_type]}</td>
                  <td>{s.swipe_source}</td>
                  <td>
                    <div className="actions">
                      <button onClick={() => onOpenEdit(s)}>Edit</button>
                      <button
                        className="danger"
                        aria-label={`Delete ${swipeLabel[s.swipe_type]}`}
                        onClick={() => onRemove(s)}
                        disabled={busy}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!historyRows.length && (
            <div className="empty">No swipes recorded for this date.</div>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="between">
          <div>
            <div className="eyebrow">ATTENDANCE SUMMARY</div>
            <h2>Reports</h2>
          </div>
          <div className="actions">
            <select
              aria-label="Report range"
              value={range}
              onChange={(e) => onRangeChange(e.target.value)}
            >
              <option value="day">Selected day</option>
              <option value="week">Selected week</option>
              <option value="month">Selected month</option>
              <option value="all">All dates</option>
            </select>
            <button onClick={onExportExcel}>
              <Download size={15} /> Export report
            </button>
          </div>
        </div>

        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Office</th>
                <th>3rd floor</th>
                <th>Break</th>
                <th>Office target</th>
                <th>Floor target</th>
              </tr>
            </thead>
            <tbody>
              {reportDates.map((d) => {
                const t = calculateDayFromSorted(sortedSwipes, d, now);
                return (
                  <tr key={d}>
                    <td>{d}</td>
                    <td>{formatDuration(t.office)}</td>
                    <td>{formatDuration(t.floor)}</td>
                    <td>{formatDuration(t.breakMs)}</td>
                    <td>{t.office >= requiredOfficeTime(t) ? "Complete" : "Incomplete"}</td>
                    <td>{t.floor >= FLOOR_TARGET ? "Complete" : "Incomplete"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!reportDates.length && (
            <div className="empty">No records in this report range.</div>
          )}
        </div>
      </section>

      <section className="panel audit-panel">
        <div className="between" style={{ gap: 8 }}>
          <button
            className="audit-toggle"
            style={{ flex: 1 }}
            aria-expanded={auditOpen}
            onClick={onToggleAudit}
          >
            <span>
              <ClipboardList size={17} />
              <span>
                <b>Change audit log</b>
                <small>Hidden until opened · Tracks edits and deletions</small>
              </span>
            </span>
            {auditOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
          </button>
          {auditOpen && (
            <button
              aria-label="Refresh audit log"
              onClick={onRefreshAudit}
              disabled={auditLoading}
            >
              <RefreshCw size={14} className={auditLoading ? "spin" : ""} />
            </button>
          )}
        </div>

        {auditOpen && (
          <div className="audit-content">
            {auditLoading ? (
              <div className="empty">Loading audit history…</div>
            ) : (
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Changed at</th>
                      <th>Action</th>
                      <th>Swipe ID</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditRows.map((a) => (
                      <tr key={a.id}>
                        <td>{istDateTime(a.changed_at)}</td>
                        <td>{a.action}</td>
                        <td>{a.swipe_id || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!auditRows.length && <div className="empty">No changes recorded yet.</div>}
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}

