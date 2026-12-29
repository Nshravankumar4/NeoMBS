"use client";

import { useEffect } from "react";
import { istLongDate, isValidIsoDay, swipeLabel, type SwipeType } from "@/lib/attendance";

export type ManualFormState = {
  type: SwipeType;
  date: string;
  time: string;
};

type ManualSwipeModalProps = {
  open: boolean;
  editing: string | null;
  busy: boolean;
  form: ManualFormState;
  onFormChange: (next: ManualFormState) => void;
  onClose: () => void;
  onSave: () => void;
};

export function ManualSwipeModal({
  open,
  editing,
  busy,
  form,
  onFormChange,
  onClose,
  onSave,
}: ManualSwipeModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const dateDisplay = isValidIsoDay(form.date)
    ? istLongDate(form.date)
    : "Enter a valid calendar date";

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="panel modal-card">
        <h2 id="manual-modal-title">{editing ? "Edit swipe" : "Add missing swipe"}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
        >
          <label htmlFor="manual-swipe-type">Swipe type</label>
          <select
            id="manual-swipe-type"
            style={{ width: "100%" }}
            value={form.type}
            onChange={(e) => onFormChange({ ...form, type: e.target.value as SwipeType })}
          >
            {Object.entries(swipeLabel).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <div className="grid2">
            <div>
              <label htmlFor="manual-swipe-date">Date</label>
              <input
                id="manual-swipe-date"
                type="date"
                value={form.date}
                onChange={(e) => onFormChange({ ...form, date: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="manual-swipe-time">Time (IST · 12-hour AM/PM)</label>
              <input
                id="manual-swipe-time"
                type="text"
                inputMode="text"
                autoComplete="off"
                placeholder="01:30 PM"
                aria-label="Time in India Standard Time, for example 01:30 PM"
                value={form.time}
                onChange={(e) => onFormChange({ ...form, time: e.target.value.toUpperCase() })}
              />
              <small>Enter the original India time, for example 09:05 AM or 06:15 PM.</small>
            </div>
          </div>

          <p className="muted">
            Selected date: <b>{dateDisplay}</b>. Time zone: India Standard Time (IST, UTC+05:30).
            Use the original swipe time. The full timeline is validated before saving. Changes are
            audit logged.
          </p>

          <div className="actions" style={{ justifyContent: "flex-end" }}>
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={busy}>
              Save swipe
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

