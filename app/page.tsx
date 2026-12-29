"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, LayoutDashboard, LogOut, Moon, Sun } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  calculateDayFromSorted,
  expectedExit,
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
import { AuthView, type AuthMode } from "@/components/AuthView";
import { SwipeActionsPanel } from "@/components/SwipeActionsPanel";
import { CalendarPanel } from "@/components/CalendarPanel";
import { OverviewPanel, type GuidanceInfo } from "@/components/OverviewPanel";
import { RecordsPanel, type AuditRow } from "@/components/RecordsPanel";
import { ManualSwipeModal, type ManualFormState } from "@/components/ManualSwipeModal";

type User = { id: string; email?: string };

const SWIPE_PAGE_SIZE = 1000;
const getTodayIst = () => istDate(new Date());

function buildEmptyForm(): ManualFormState {
  return { type: "G_IN", date: getTodayIst(), time: "09:00 AM" };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<AuthMode>("login");
  const [swipes, setSwipes] = useState<Swipe[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [auditStale, setAuditStale] = useState(true);
  const [selected, setSelected] = useState(getTodayIst);
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [resetSession, setResetSession] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [manual, setManual] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<ManualFormState>(buildEmptyForm);
  const [range, setRange] = useState("day");
  const [dark, setDark] = useState(true);
  const [activeView, setActiveView] = useState<"overview" | "records">("overview");
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);

  const db = useMemo(() => {
    try {
      return supabase();
    } catch {
      return null;
    }
  }, []);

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

  const fetchAllSwipes = useCallback(
    async (uid: string, signal?: AbortSignal): Promise<Swipe[]> => {
      if (!db) return [];
      // Fetch in pages so users with >1,000 rows aren't silently truncated by PostgREST.
      const allRows: Swipe[] = [];
      for (let from = 0; ; from += SWIPE_PAGE_SIZE) {
        let query = db
          .from("attendance_swipes")
          .select("id,user_id,swipe_type,swipe_timestamp,swipe_source")
          .eq("user_id", uid)
          .order("swipe_timestamp", { ascending: true })
          .range(from, from + SWIPE_PAGE_SIZE - 1);
        if (signal) query = query.abortSignal(signal);

        const { data, error: fetchError } = await query;
        if (fetchError) throw fetchError;
        const batch = (data || []) as Swipe[];
        allRows.push(...batch);
        if (batch.length < SWIPE_PAGE_SIZE) break;
      }
      return sortSwipes(allRows);
    },
    [db]
  );

  const load = useCallback(
    async (uid: string) => {
      if (!db) return;
      setRefreshing(true);
      try {
        const fresh = await fetchAllSwipes(uid);
        setSwipes(fresh);
        try {
          sessionStorage.setItem(`neombs_swipes_${uid}`, JSON.stringify(fresh));
        } catch {}
        setError("");
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setRefreshing(false);
      }
    },
    [db, fetchAllSwipes]
  );

  const loadAudit = useCallback(
    async (uid: string) => {
      if (!db) return;
      setAuditLoading(true);
      try {
        const { data, error: fetchError } = await db
          .from("attendance_audit_logs")
          .select("id,swipe_id,action,old_value,new_value,changed_at")
          .eq("user_id", uid)
          .order("changed_at", { ascending: false })
          .limit(100);
        if (fetchError) throw fetchError;
        setAuditRows((data || []) as AuditRow[]);
        setAuditStale(false);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setAuditLoading(false);
      }
    },
    [db]
  );

  useEffect(() => {
    if (!db) {
      setLoading(false);
      setError(
        "Supabase setup is required. Follow the setup instructions in README.md, run supabase/schema.sql and add the two NEXT_PUBLIC_SUPABASE values to Vercel."
      );
      return;
    }

    // INITIAL_SESSION is the single source of truth; avoid a parallel getSession()
    // request that used to trigger a second full attendance load.
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setResetSession(true);
      const u = session?.user || null;
      setUser(u ? { id: u.id, email: u.email } : null);
      if (u) {
        if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          let hasCache = false;
          try {
            const cached = sessionStorage.getItem(`neombs_swipes_${u.id}`);
            if (cached) {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed)) {
                setSwipes(sortSwipes(parsed as Swipe[]));
                hasCache = true;
              }
            }
          } catch {}
          if (hasCache) setLoading(false);
          queueMicrotask(() => {
            void load(u.id).finally(() => setLoading(false));
          });
        }
      } else {
        setSwipes([]);
        setAuditRows([]);
        setAuditStale(true);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [db, load]);

  useEffect(() => {
    if (activeView !== "overview") return;
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeView]);

  const now = useMemo(() => new Date(nowTick), [nowTick]);
  const todayDay = istDate(now);
  const isToday = selected === todayDay;

  const sortedSwipes = useMemo(() => sortSwipes(swipes), [swipes]);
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
    : c.rows.length === 0
      ? "Not logged in"
      : c.openFloor
        ? "Inside 3rd floor"
        : c.openOffice
          ? "Inside office"
          : "Outside office";

  async function authAction() {
    if (!db) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "reset") {
        const { error: authErr } = await db.auth.resetPasswordForEmail(email);
        if (authErr) throw authErr;
        setMessage("Password reset email sent.");
      } else if (mode === "signup") {
        const { error: authErr } = await db.auth.signUp({ email, password });
        if (authErr) throw authErr;
        setMessage("Account created. Check your email if confirmation is enabled.");
      } else {
        const { error: authErr } = await db.auth.signInWithPassword({ email, password });
        if (authErr) throw authErr;
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveNewPassword() {
    if (!db || newPassword.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { error: updateErr } = await db.auth.updateUser({ password: newPassword });
      if (updateErr) throw updateErr;
      setResetSession(false);
      setNewPassword("");
      setMessage("Password updated successfully.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function record(type: SwipeType) {
    if (!db || !user || !isToday) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const rec: Swipe = {
        id: crypto.randomUUID(),
        user_id: user.id,
        swipe_type: type,
        swipe_timestamp: new Date().toISOString(),
        swipe_source: "AUTOMATIC",
      };
      const invalid = validateSwipes([...sortedSwipes, rec]);
      if (invalid) throw new Error(invalid);

      const previous = swipes;
      setSwipes((prev) => sortSwipes([...prev, rec]));
      setMessage(`${swipeLabel[type]} saving…`);
      try {
        const { data, error: insertErr } = await db
          .from("attendance_swipes")
          .insert({
            id: rec.id,
            user_id: user.id,
            swipe_type: type,
            swipe_timestamp: rec.swipe_timestamp,
            swipe_source: "AUTOMATIC",
          })
          .abortSignal(AbortSignal.timeout(20000))
          .select("id,user_id,swipe_type,swipe_timestamp,swipe_source")
          .single();
        if (insertErr) throw insertErr;
        setSwipes((prev) => prev.map((s) => (s.id === rec.id ? (data as Swipe) : s)));
        setAuditStale(true);
        if (auditOpen) void loadAudit(user.id);
        setMessage(`${swipeLabel[type]} recorded at ${istTime(rec.swipe_timestamp, true)}`);
      } catch (saveError) {
        // A timed-out response can be ambiguous: the server may have committed
        // the swipe even though the browser did not receive its reply. Re-read by
        // user before rolling back so we never encourage a duplicate swipe.
        try {
          const fresh = await fetchAllSwipes(user.id, AbortSignal.timeout(8000));
          setSwipes(fresh);
          if (fresh.some((s) => s.id === rec.id)) {
            setAuditStale(true);
            if (auditOpen) void loadAudit(user.id);
            setMessage(`${swipeLabel[type]} recorded at ${istTime(rec.swipe_timestamp, true)}`);
            return;
          }
        } catch {}
        setSwipes(previous);
        setMessage("");
        throw saveError;
      }
    } catch (e) {
      setMessage("");
      const err = e as Error;
      setError(
        err.name === "TimeoutError" || err.name === "AbortError"
          ? "Supabase did not respond within 20 seconds. Check your connection and tap Refresh data before trying another swipe."
          : err.message || "Unable to save swipe."
      );
    } finally {
      setBusy(false);
    }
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

  async function saveManual() {
    if (!db || !user) return;
    setError("");
    try {
      const timestamp = localDateTimeToIso(form.date, form.time);
      const rec: Swipe = {
        id: editing || crypto.randomUUID(),
        user_id: user.id,
        swipe_type: form.type,
        swipe_timestamp: timestamp,
        swipe_source: "MANUAL",
      };
      const candidate = sortedSwipes.filter((x) => x.id !== editing).concat(rec);
      const invalid = validateSwipes(candidate);
      if (invalid) throw new Error(invalid);

      if (
        !window.confirm(
          `${editing ? "Update" : "Add"} ${swipeLabel[form.type]} at ${form.date} ${form.time}?`
        )
      ) {
        return;
      }

      setBusy(true);
      const result = editing
        ? await db
            .from("attendance_swipes")
            .update({
              swipe_type: form.type,
              swipe_timestamp: timestamp,
              swipe_source: "MANUAL",
            })
            .eq("id", editing)
            .eq("user_id", user.id)
        : await db.from("attendance_swipes").insert({
            user_id: user.id,
            swipe_type: form.type,
            swipe_timestamp: timestamp,
            swipe_source: "MANUAL",
          });

      if (result.error) throw result.error;
      await load(user.id);
      setAuditStale(true);
      if (auditOpen) void loadAudit(user.id);
      setManual(false);
      setMessage("Manual swipe saved. Attendance recalculated.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: Swipe) {
    if (!db || !user) return;
    const candidate = sortedSwipes.filter((x) => x.id !== s.id);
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
    setBusy(true);
    const { error: deleteErr } = await db
      .from("attendance_swipes")
      .delete()
      .eq("id", s.id)
      .eq("user_id", user.id);
    if (deleteErr) {
      setError(deleteErr.message);
    } else {
      await load(user.id);
      setAuditStale(true);
      if (auditOpen) void loadAudit(user.id);
      setMessage("Swipe deleted. Audit history retained.");
    }
    setBusy(false);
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

  if ((resetSession && user) || !user) {
    return (
      <AuthView
        resetSession={resetSession}
        hasUser={!!user}
        mode={mode}
        email={email}
        password={password}
        newPassword={newPassword}
        busy={busy}
        error={error}
        message={message}
        onModeChange={setMode}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onNewPasswordChange={setNewPassword}
        onAuthSubmit={() => void authAction()}
        onSaveNewPassword={() => void saveNewPassword()}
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
          <span className="muted">{user.email}</span>
          <button onClick={() => db?.auth.signOut()}>
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      <SwipeActionsPanel
        isToday={isToday}
        busy={busy}
        refreshing={refreshing}
        gInAllowed={gInAllowed}
        totals={c}
        onRecord={(t) => void record(t)}
        onOpenAdd={openAdd}
        onExportExcel={() => void exportExcel()}
        onRefresh={() => {
          if (user) void load(user.id);
        }}
      />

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
            <span className="nav-dot" /> Live attendance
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
              busy={busy}
              auditOpen={auditOpen}
              auditLoading={auditLoading}
              auditRows={auditRows}
              onSelectDay={selectDay}
              onOpenEdit={openEdit}
              onRemove={(s) => void remove(s)}
              onRangeChange={setRange}
              onExportExcel={() => void exportExcel()}
              onToggleAudit={() => {
                const next = !auditOpen;
                setAuditOpen(next);
                if (next && user && auditStale) void loadAudit(user.id);
              }}
              onRefreshAudit={() => {
                if (user) void loadAudit(user.id);
              }}
            />
          )}
        </div>
      </div>

      <p className="foot">
        Attendance data is stored in your Supabase account. Time display and daily grouping use
        Asia/Kolkata (IST) with 12-hour AM/PM display. Expected exit is an estimate assuming
        remaining work can be completed on the 3rd floor. Swipe edits and deletes are recorded in
        the database audit log.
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
        busy={busy}
        form={form}
        onFormChange={setForm}
        onClose={() => setManual(false)}
        onSave={() => void saveManual()}
      />
    </main>
  );
}
