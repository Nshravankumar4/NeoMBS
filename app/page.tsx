"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardList, LayoutDashboard, LogOut, Moon, Sun } from "lucide-react";
import {
  calculateDayFromSorted,
  expectedExit,
  findUnclosedPriorDay,
  FLOOR_TARGET,
  formatDuration,
  isGInAllowed,
  istDate,
  istDateTime,
  istTime,
  isValidIsoDay,
  localDateTimeToIso,
  OFFICE_TARGET,
  requiredOfficeTime,
  sortSwipes,
  swipeLabel,
  swipeLocation,
  validateSwipes,
  type Swipe,
  type SwipeType,
} from "@/lib/attendance";
import { LoginView } from "@/components/LoginView";
import { SwipeActionsPanel } from "@/components/SwipeActionsPanel";
import { CalendarPanel } from "@/components/CalendarPanel";
import { OverviewPanel, type GuidanceInfo } from "@/components/OverviewPanel";
import { RecordsPanel, type AuditRow } from "@/components/RecordsPanel";
import { ManualSwipeModal, type ManualFormState } from "@/components/ManualSwipeModal";

const CACHE_KEY = "neombs_swipes_sheet";
const getTodayIst = () => istDate(new Date());

function buildEmptyForm(): ManualFormState {
  return { type: "G_IN", date: getTodayIst(), time: "09:00 AM" };
}

class UnauthorizedError extends Error {}

type SheetMutation =
  | {
      action: "insert";
      id: string;
      swipe_type: SwipeType;
      swipe_timestamp: string;
      swipe_source: "AUTOMATIC" | "MANUAL";
    }
  | {
      action: "update";
      id: string;
      swipe_type: SwipeType;
      swipe_timestamp: string;
      swipe_source: "MANUAL";
    }
  | { action: "delete"; id: string };

async function fetchSheetSwipes(signal?: AbortSignal): Promise<Swipe[]> {
  const res = await fetch("/api/swipes", { cache: "no-store", signal });
  if (res.status === 401) throw new UnauthorizedError("Session expired. Please log in again.");
  const data = (await res.json()) as { swipes?: Swipe[]; error?: string };
  if (!res.ok) throw new Error(data.error || "Failed to load swipes from Google Sheets.");
  return sortSwipes((data.swipes || []) as Swipe[]);
}

async function postSheetAction(
  payload: SheetMutation,
  signal?: AbortSignal
): Promise<{ swipe?: Swipe; swipes?: Swipe[] }> {
  const res = await fetch("/api/swipes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (res.status === 401) throw new UnauthorizedError("Session expired. Please log in again.");
  const data = (await res.json()) as { swipe?: Swipe; swipes?: Swipe[]; error?: string };
  if (!res.ok) throw new Error(data.error || "Failed to save to Google Sheets.");
  return data;
}

function writeCache(rows: Swipe[]) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(rows));
  } catch {}
}

function doesServerReflectMutation(fresh: Swipe[], payload: SheetMutation): boolean {
  if (payload.action === "delete") {
    return !fresh.some((s) => s.id === payload.id);
  }
  const match = fresh.find((s) => s.id === payload.id);
  if (!match) return false;
  if (payload.action === "insert") return true;
  return (
    match.swipe_type === payload.swipe_type &&
    Date.parse(match.swipe_timestamp) === Date.parse(payload.swipe_timestamp)
  );
}

export default function App() {
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [loginUserId, setLoginUserId] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [swipes, setSwipes] = useState<Swipe[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [auditStale, setAuditStale] = useState(true);
  const [selected, setSelected] = useState(getTodayIst);
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingCountRef = useRef(0);
  const auditOpenRef = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [manual, setManual] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<ManualFormState>(buildEmptyForm);
  const [range, setRange] = useState("day");
  const [dark, setDark] = useState(true);
  const [activeView, setActiveView] = useState<"overview" | "records">("overview");
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);

  // Load persisted theme preference on mount and keep <html> data-theme in sync.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("neombs_theme");
      if (saved === "light") setDark(false);
    } catch {}
  }, []);

  useEffect(() => {
    const theme = dark ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("neombs_theme", theme);
    } catch {}
  }, [dark]);

  useEffect(() => {
    auditOpenRef.current = auditOpen;
  }, [auditOpen]);

  const clearSessionState = useCallback(() => {
    setAuthUser(null);
    setSwipes([]);
    setAuditRows([]);
    setAuditStale(true);
    try {
      sessionStorage.removeItem(CACHE_KEY);
    } catch {}
  }, []);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncQueueRef.current;
      const fresh = await fetchSheetSwipes();
      setSwipes(fresh);
      writeCache(fresh);
      setError("");
    } catch (e) {
      if (e instanceof UnauthorizedError) clearSessionState();
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [clearSessionState]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      await syncQueueRef.current;
      const res = await fetch("/api/swipes?resource=audit", { cache: "no-store" });
      if (res.status === 401) throw new UnauthorizedError("Session expired. Please log in again.");
      const data = (await res.json()) as { audit?: AuditRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load audit log.");
      setAuditRows((data.audit || []) as AuditRow[]);
      setAuditStale(false);
    } catch (e) {
      if (e instanceof UnauthorizedError) clearSessionState();
      setError((e as Error).message);
    } finally {
      setAuditLoading(false);
    }
  }, [clearSessionState]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch("/api/auth", { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) setLoading(false);
          return;
        }
        const data = (await res.json()) as { userId?: string };
        if (cancelled) return;
        setAuthUser(data.userId || "Admin");

        let hasCache = false;
        try {
          const cached = sessionStorage.getItem(CACHE_KEY);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              setSwipes(sortSwipes(parsed as Swipe[]));
              hasCache = true;
            }
          }
        } catch {}
        if (hasCache) setLoading(false);
        await load();
      } catch {
        // Stay on login screen if auth check fails.
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!authUser || activeView !== "overview") return;
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [authUser, activeView]);

  async function login() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: loginUserId, password: loginPassword }),
      });
      const data = (await res.json()) as { userId?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Invalid credentials.");
      setAuthUser(data.userId || loginUserId.trim());
      setLoginPassword("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try {
      await fetch("/api/auth", { method: "DELETE" });
    } catch {}
    clearSessionState();
    setMessage("");
    setError("");
  }

  const now = useMemo(() => new Date(nowTick), [nowTick]);
  const todayDay = istDate(now);
  const isToday = selected === todayDay;

  const sortedSwipes = useMemo(() => sortSwipes(swipes), [swipes]);
  const unclosedPriorDay = useMemo(
    () => findUnclosedPriorDay(sortedSwipes, todayDay),
    [sortedSwipes, todayDay]
  );
  const c = useMemo(
    () => calculateDayFromSorted(sortedSwipes, selected, now),
    [sortedSwipes, selected, now]
  );
  const todayTotals = useMemo(
    () => (isToday ? c : calculateDayFromSorted(sortedSwipes, todayDay, now)),
    [isToday, c, sortedSwipes, todayDay, now]
  );

  const gInAllowed = isGInAllowed(now);

  const guidance = useMemo<GuidanceInfo>(() => {
    if (!isToday) {
      return {
        title: "Historical date selected",
        body: "You are reviewing a previous date. Live swipe buttons are available only for today.",
        next: "—",
        kind: "",
      };
    }
    if (c.openFloor) {
      return {
        title: "You are on the 3rd floor",
        body: "Your 3rd-floor timer is running. Your next required swipe is 3 OUT when you leave this floor.",
        next: "3 OUT",
        kind: "floor",
      };
    }
    if (c.office >= requiredOfficeTime(c) && c.floor >= FLOOR_TARGET) {
      return c.openOffice
        ? {
            title: "Both attendance targets completed",
            body: "You have completed 9 hours in the office and 8 hours on the 3rd floor. Record G OUT when you physically leave.",
            next: "G OUT",
            kind: "complete",
          }
        : {
            title: "Attendance completed for today",
            body: "Your 9-hour office target and 8-hour 3rd-floor target are complete. No further swipe is required.",
            next: "COMPLETED",
            kind: "complete",
          };
    }
    if (!c.openOffice) {
      return gInAllowed
        ? {
            title: c.rows.length ? "Outside the office" : "Ready to start your day",
            body: "When you enter the office, record your ground-floor entry.",
            next: "G IN",
            kind: "office",
          }
        : {
            title: "G IN is outside its allowed time",
            body: "New office entries are accepted from 1:00 AM up to (but not including) 11:00 PM IST.",
            next: "Wait until 1:00 AM IST",
            kind: "blocked",
          };
    }
    if (c.floor < FLOOR_TARGET) {
      return {
        title: "Office session running · 3rd-floor target pending",
        body: `You still need ${formatDuration(
          Math.max(0, FLOOR_TARGET - c.floor)
        )} on the 3rd floor. Your next required swipe is 3 IN.`,
        next: "3 IN",
        kind: "floor",
      };
    }
    return {
      title: "3rd-floor target completed · office time pending",
      body: "Stay inside the office until your remaining office time is complete. Then record G OUT when leaving.",
      next: "Stay in office",
      kind: "office",
    };
  }, [c, isToday, gInAllowed]);

  const exit = isToday
    ? expectedExit(c, now)
    : {
        time: null,
        remaining: Math.max(0, OFFICE_TARGET - c.office, FLOOR_TARGET - c.floor),
        note: "Historical date selected — no live exit estimate.",
      };

  const status = !isToday
    ? "Historical"
    : c.openFloor
      ? "Inside 3rd floor"
      : c.openOffice
        ? "Inside office"
        : c.rows.length === 0
          ? "Not logged in"
          : "Outside office";

  function enqueueSheetSync(
    previousSwipes: Swipe[],
    nextSwipes: Swipe[],
    payload: SheetMutation,
    successMessage: string
  ) {
    // Update UI & local cache immediately; sync to Google Sheets sequentially in background.
    setSwipes(nextSwipes);
    writeCache(nextSwipes);
    setMessage("Change queued — saving to Google Sheets…");

    pendingCountRef.current += 1;
    setPendingSaves(pendingCountRef.current);

    syncQueueRef.current = syncQueueRef.current
      .then(async () => {
        try {
          const res = await postSheetAction(payload, AbortSignal.timeout(25000));
          setAuditStale(true);
          if (pendingCountRef.current === 1) setMessage(successMessage);
          else setMessage("Saved one change; syncing remaining updates…");
          if (pendingCountRef.current === 1 && res.swipes) {
            const serverSwipes = sortSwipes(res.swipes);
            setSwipes(serverSwipes);
            writeCache(serverSwipes);
          }
          if (pendingCountRef.current === 1 && auditOpenRef.current) {
            void loadAudit();
          }
        } catch (saveError) {
          if (saveError instanceof UnauthorizedError) {
            clearSessionState();
            setError(saveError.message);
            return;
          }
          try {
            const fresh = await fetchSheetSwipes(AbortSignal.timeout(10000));
            if (doesServerReflectMutation(fresh, payload)) {
              setAuditStale(true);
              if (pendingCountRef.current === 1) setMessage(successMessage);
              if (pendingCountRef.current === 1) {
                setSwipes(fresh);
                writeCache(fresh);
                if (auditOpenRef.current) void loadAudit();
              }
              return;
            }
            if (pendingCountRef.current === 1) {
              setSwipes(fresh);
              writeCache(fresh);
            }
          } catch {
            if (pendingCountRef.current === 1) {
              setSwipes(previousSwipes);
              writeCache(previousSwipes);
            }
          }
          setMessage("");
          const err = saveError as Error;
          setError(
            err.name === "TimeoutError" || err.name === "AbortError"
              ? "Google Sheets did not respond in time. Tap Refresh data to check your sheet."
              : err.message || "Unable to sync change to Google Sheets."
          );
        }
      })
      .finally(() => {
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
        setPendingSaves(pendingCountRef.current);
      });
  }

  function record(type: SwipeType) {
    if (!isToday) return;
    setError("");
    const rec: Swipe = {
      id: crypto.randomUUID(),
      swipe_type: type,
      swipe_timestamp: new Date().toISOString(),
      swipe_source: "AUTOMATIC",
    };
    const nextCandidate = sortSwipes([...sortedSwipes, rec]);
    const invalid = validateSwipes(nextCandidate);
    if (invalid) {
      setError(invalid);
      return;
    }

    enqueueSheetSync(
      sortedSwipes,
      nextCandidate,
      {
        action: "insert",
        id: rec.id,
        swipe_type: type,
        swipe_timestamp: rec.swipe_timestamp,
        swipe_source: "AUTOMATIC",
      },
      `${swipeLabel[type]} recorded at ${istTime(rec.swipe_timestamp, true)}`
    );
  }

  function openAdd() {
    setEditing(null);
    setForm({ type: "G_IN", date: selected, time: istTime(new Date()) });
    setManual(true);
  }

  function openEdit(s: Swipe) {
    setEditing(s.id);
    setForm({
      type: s.swipe_type,
      date: istDate(s.swipe_timestamp),
      time: istTime(s.swipe_timestamp),
    });
    setManual(true);
  }

  function saveManual() {
    setError("");
    try {
      const timestamp = localDateTimeToIso(form.date, form.time);
      const rec: Swipe = {
        id: editing || crypto.randomUUID(),
        swipe_type: form.type,
        swipe_timestamp: timestamp,
        swipe_source: "MANUAL",
      };
      const candidate = sortSwipes(sortedSwipes.filter((x) => x.id !== editing).concat(rec));
      const invalid = validateSwipes(candidate);
      if (invalid) throw new Error(invalid);

      if (
        !window.confirm(
          `${editing ? "Update" : "Add"} ${swipeLabel[form.type]} at ${form.date} ${form.time}?`
        )
      ) {
        return;
      }

      setManual(false);
      enqueueSheetSync(
        sortedSwipes,
        candidate,
        {
          action: editing ? "update" : "insert",
          id: rec.id,
          swipe_type: form.type,
          swipe_timestamp: timestamp,
          swipe_source: "MANUAL",
        },
        "Manual swipe saved. Attendance recalculated."
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function remove(s: Swipe) {
    const candidate = sortSwipes(sortedSwipes.filter((x) => x.id !== s.id));
    const invalid = validateSwipes(candidate);
    if (invalid) {
      setError(`Cannot delete: ${invalid} Correct the related swipe sequence instead.`);
      return;
    }
    if (
      !window.confirm(`Delete ${swipeLabel[s.swipe_type]} at ${istDateTime(s.swipe_timestamp)}?`)
    ) {
      return;
    }
    setError("");
    enqueueSheetSync(
      sortedSwipes,
      candidate,
      { action: "delete", id: s.id },
      "Swipe deleted. Audit history retained."
    );
  }

  const reportDates = useMemo(() => {
    const all = [...new Set(sortedSwipes.map((s) => istDate(s.swipe_timestamp)))].sort();
    if (range === "all") return all;
    if (range === "day") return all.includes(selected) ? [selected] : [];
    if (range === "month") return all.filter((d) => d.slice(0, 7) === selected.slice(0, 7));

    const date = new Date(`${selected}T00:00:00Z`);
    const dow = date.getUTCDay();
    date.setUTCDate(date.getUTCDate() - dow);
    const start = date.toISOString().slice(0, 10);
    const endDate = new Date(date);
    endDate.setUTCDate(endDate.getUTCDate() + 6);
    const end = endDate.toISOString().slice(0, 10);
    return all.filter((d) => d >= start && d <= end);
  }, [sortedSwipes, range, selected]);

  async function exportExcel() {
    try {
      // Wait for queued writes so the workbook reflects the latest confirmed changes.
      await syncQueueRef.current;
      const XLSX = await import("xlsx");
      const dates = reportDates;
    if (!dates.length) {
      setError("No attendance records in the selected export range.");
      return;
    }
    const dateSet = new Set(dates);
    const exportNow = new Date();
    const currentToday = istDate(exportNow);
    const selectedSwipes = sortedSwipes.filter((s) => dateSet.has(istDate(s.swipe_timestamp)));

    const summary = dates.map((d) => {
      const t = calculateDayFromSorted(sortedSwipes, d, exportNow);
      const rows = t.rows;
      const times = (type: SwipeType) =>
        rows
          .filter((s) => s.swipe_type === type)
          .map((s) => istTime(s.swipe_timestamp))
          .join(", ") || "—";
      const x = d === currentToday ? expectedExit(t, exportNow) : { time: null };
      return {
        Date: d,
        "G IN": times("G_IN"),
        "G OUT": times("G_OUT"),
        "Total Office Time": formatDuration(t.office),
        "3 IN": times("3_IN"),
        "3 OUT": times("3_OUT"),
        "Total Third Floor Time": formatDuration(t.floor),
        "Break/Outside Time": formatDuration(t.breakMs),
        "Office Target Status": t.office >= requiredOfficeTime(t) ? "Complete" : "Incomplete",
        "Third Floor Target Status": t.floor >= FLOOR_TARGET ? "Complete" : "Incomplete",
        "Expected Logout Time": x.time ? istTime(x.time) : "—",
        "Swipe Source": [...new Set(rows.map((s) => s.swipe_source))].join(", "),
      };
    });

    const details = selectedSwipes.map((s) => ({
      Date: istDate(s.swipe_timestamp),
      Time: istTime(s.swipe_timestamp, true),
      Swipe: swipeLabel[s.swipe_type],
      Location: swipeLocation[s.swipe_type],
      Source: s.swipe_source,
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), "Daily Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(details), "Swipe Details");
      XLSX.writeFile(wb, "NeoMBS-Attendance.xlsx");
    } catch (e) {
      setError((e as Error).message || "Unable to export the attendance workbook.");
    }
  }

  function selectDay(d: string) {
    if (!isValidIsoDay(d)) return;
    setSelected(d);
    setMonth(d.slice(0, 7));
  }

  function moveMonth(n: number) {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  if (loading) {
    return (
      <main className="wrap">
        <p>Loading NeoMBS…</p>
      </main>
    );
  }

  if (!authUser) {
    return (
      <LoginView
        userId={loginUserId}
        password={loginPassword}
        busy={busy}
        error={error}
        onUserIdChange={setLoginUserId}
        onPasswordChange={setLoginPassword}
        onSubmit={() => void login()}
      />
    );
  }

  const historyRows = c.rows
    .slice()
    .sort((a, b) => Date.parse(b.swipe_timestamp) - Date.parse(a.swipe_timestamp));

  return (
    <main className="wrap" data-theme={dark ? "dark" : "light"}>
      <header className="header">
        <div>
          <div className="brand">
            NeoMBS <span style={{ color: "#60a5fa" }}>/ Attendance</span>
          </div>
          <div className="muted">
            Personal attendance · IST (UTC+05:30) · Live time: {istTime(now, true)} IST
          </div>
        </div>
        <div className="actions">
          <button
            onClick={() => setDark((d) => !d)}
            title="Toggle theme"
            aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
          >
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <span className="muted">{authUser}</span>
          <button onClick={() => void logout()}>
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      <SwipeActionsPanel
        isToday={isToday}
        todayDay={todayDay}
        busy={busy || refreshing || pendingSaves > 0}
        refreshing={refreshing}
        gInAllowed={gInAllowed}
        totals={c}
        onRecord={(t) => record(t)}
        onOpenAdd={openAdd}
        onExportExcel={() => void exportExcel()}
        onRefresh={() => void load()}
      />

      {unclosedPriorDay && (
        <div className="guide warn banner-row" role="status">
          <span>
            <b>Unclosed swipe on {unclosedPriorDay.day}:</b>{" "}
            {swipeLabel[unclosedPriorDay.openType]} was left open. You can still start today with{" "}
            <b>G IN</b>, or review {unclosedPriorDay.day} to add the missing exit swipe.
          </span>
          <button
            onClick={() => {
              selectDay(unclosedPriorDay.day);
              setActiveView("records");
            }}
          >
            Fix {unclosedPriorDay.day}
          </button>
        </div>
      )}

      <CalendarPanel
        sortedSwipes={sortedSwipes}
        month={month}
        selected={selected}
        todayDay={todayDay}
        todayTotals={todayTotals}
        selectedSwipeCount={c.rows.length}
        onSelectDay={selectDay}
        onMoveMonth={moveMonth}
      />

      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-label">WORKSPACE</div>
          <button
            className={activeView === "overview" ? "nav-item active" : "nav-item"}
            onClick={() => setActiveView("overview")}
          >
            <LayoutDashboard size={17} /> Overview
          </button>
          <button
            className={activeView === "records" ? "nav-item active" : "nav-item"}
            onClick={() => setActiveView("records")}
          >
            <ClipboardList size={17} /> Swipe log & reports
          </button>
          <div className="sidebar-foot">
            <span className="nav-dot" />{" "}
            {pendingSaves > 0 ? `Syncing (${pendingSaves})…` : "Google Sheet live"}
          </div>
        </aside>

        <div className="workspace-content">
          {activeView === "overview" && (
            <OverviewPanel
              selected={selected}
              isToday={isToday}
              now={now}
              totals={c}
              status={status}
              guidance={guidance}
              exit={exit}
            />
          )}

          {activeView === "records" && (
            <RecordsPanel
              selected={selected}
              now={now}
              sortedSwipes={sortedSwipes}
              historyRows={historyRows}
              reportDates={reportDates}
              range={range}
              busy={busy || refreshing || pendingSaves > 0}
              auditOpen={auditOpen}
              auditLoading={auditLoading}
              auditRows={auditRows}
              onSelectDay={selectDay}
              onOpenEdit={openEdit}
              onRemove={(s) => remove(s)}
              onRangeChange={setRange}
              onExportExcel={() => void exportExcel()}
              onToggleAudit={() => {
                const next = !auditOpen;
                setAuditOpen(next);
                if (next && auditStale) void loadAudit();
              }}
              onRefreshAudit={() => void loadAudit()}
            />
          )}
        </div>
      </div>

      <p className="foot">
        Attendance data is stored live in your Google Sheet via Google Apps Script. Time display
        and daily grouping use Asia/Kolkata (IST) with 12-hour AM/PM display. Expected exit is an
        estimate assuming remaining work can be completed on the 3rd floor. Swipe edits and deletes
        are recorded in the Google Sheet audit log.
      </p>

      {error && (
        <div className="guide error-banner banner-row" role="alert" aria-live="polite">
          <span>{error}</span>
          <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}

      {message && (
        <div className="guide good banner-row" role="status" aria-live="polite">
          <span>{message}</span>
          <button onClick={() => setMessage("")}>Dismiss</button>
        </div>
      )}

      <ManualSwipeModal
        open={manual}
        editing={editing}
        busy={busy || refreshing || pendingSaves > 0}
        form={form}
        onFormChange={setForm}
        onClose={() => setManual(false)}
        onSave={() => saveManual()}
      />
    </main>
  );
}
