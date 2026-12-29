"use client";

import { Download, Plus, RefreshCw } from "lucide-react";
import { istDate, type DayTotals, type SwipeType } from "@/lib/attendance";

type SwipeActionsPanelProps = {
  isToday: boolean;
  todayDay: string;
  busy: boolean;
  refreshing: boolean;
  gInAllowed: boolean;
  totals: DayTotals;
  onRecord: (type: SwipeType) => void;
  onOpenAdd: () => void;
  onExportExcel: () => void;
  onRefresh: () => void;
};

export function SwipeActionsPanel({
  isToday,
  todayDay,
  busy,
  refreshing,
  gInAllowed,
  totals,
  onRecord,
  onOpenAdd,
  onExportExcel,
  onRefresh,
}: SwipeActionsPanelProps) {
  const sameDayOfficeOpen =
    !!totals.openOffice && istDate(totals.openOffice) === todayDay;

  return (
    <section className="panel swipe-panel swipe-panel-top">
      <div className="between">
        <div>
          <div className="eyebrow">QUICK ACTIONS</div>
          <h2>Swipe actions</h2>
          <p className="muted">Choose the action that matches your actual movement.</p>
        </div>
        <span className="window-note">G IN: 1:00 AM–11:00 PM IST</span>
      </div>

      <div className="swipes">
        <button
          className="gin"
          disabled={!isToday || busy || sameDayOfficeOpen || !gInAllowed}
          onClick={() => onRecord("G_IN")}
        >
          G IN{!gInAllowed ? " · CLOSED" : ""}
        </button>
        <button
          className="gout"
          disabled={!isToday || busy || !totals.openOffice || !!totals.openFloor}
          onClick={() => onRecord("G_OUT")}
        >
          G OUT
        </button>
        <button
          className="tin"
          disabled={!isToday || busy || !totals.openOffice || !!totals.openFloor}
          onClick={() => onRecord("3_IN")}
        >
          3 IN
        </button>
        <button
          className="tout"
          disabled={!isToday || busy || !totals.openFloor}
          onClick={() => onRecord("3_OUT")}
        >
          3 OUT
        </button>
      </div>

      <div className="actions" style={{ marginTop: 12 }}>
        <button onClick={onOpenAdd}>
          <Plus size={15} /> Add missing swipe
        </button>
        <button onClick={onExportExcel}>
          <Download size={15} /> Export Excel
        </button>
        <button onClick={onRefresh} disabled={refreshing}>
          <RefreshCw size={15} className={refreshing ? "spin" : ""} />{" "}
          {refreshing ? "Refreshing…" : "Refresh data"}
        </button>
      </div>
    </section>
  );
}
