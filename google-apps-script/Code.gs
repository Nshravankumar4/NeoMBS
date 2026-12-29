/**
 * NeoMBS Attendance – Google Apps Script Web App backend
 * Stores live swipes, daily summary, and audit history in Google Sheets.
 *
 * Deployment settings:
 * - Execute as: Me
 * - Who has access: Anyone
 */

const TZ = "Asia/Kolkata";
const IST_OFFSET_MS = 330 * 60000;
const DAY_MS = 24 * 60 * 60000;
const OFFICE_TARGET = 9 * 60 * 60 * 1000;
const FLOOR_TARGET = 8 * 60 * 60 * 1000;
const BREAK_ALLOWANCE = 60 * 60 * 1000;
const MAX_OPEN_SESSION_MS = 16 * 60 * 60 * 1000;

const SWIPE_SHEET = "Swipes";
const SUMMARY_SHEET = "Daily Summary";
const AUDIT_SHEET = "Audit Log";
const SWIPES_CACHE_KEY = "neombs_swipes_v1";
const CACHE_TTL_SEC = 21600;

const SWIPE_PRIORITY = { G_IN: 0, "3_OUT": 1, "3_IN": 2, G_OUT: 3 };
const SWIPE_LOCATION = {
  G_IN: "Ground floor",
  G_OUT: "Ground floor",
  "3_IN": "3rd floor",
  "3_OUT": "3rd floor",
};

const SWIPE_HEADERS = [
  "id",
  "swipe_type",
  "swipe_timestamp",
  "swipe_source",
  "ist_date",
  "ist_time",
  "location",
  "created_at",
  "updated_at",
];

const SUMMARY_HEADERS = [
  "Date (IST)",
  "G IN",
  "G OUT",
  "Total Office Time",
  "3 IN",
  "3 OUT",
  "Total Third Floor Time",
  "Break/Outside Time",
  "Office Target Status",
  "Third Floor Target Status",
  "Swipe Source",
];

const AUDIT_HEADERS = [
  "id",
  "swipe_id",
  "action",
  "old_value",
  "new_value",
  "changed_at",
];

function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;

  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty("SPREADSHEET_ID");
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (e) {}
  }

  const created = SpreadsheetApp.create("NeoMBS Attendance Live");
  props.setProperty("SPREADSHEET_ID", created.getId());
  return created;
}

function initSheet_(ss, byName, name, headers) {
  let sheet = byName[name];
  let created = false;
  if (!sheet) {
    sheet = ss.insertSheet(name);
    created = true;
  }
  if (created || sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    if (name === SWIPE_SHEET) {
      sheet.getRange("C:C").setNumberFormat("@");
    }
  }
  return sheet;
}

function ensureWorkbook_() {
  const ss = getSpreadsheet_();
  const allSheets = ss.getSheets();
  const byName = {};
  for (let i = 0; i < allSheets.length; i++) {
    byName[allSheets[i].getName()] = allSheets[i];
  }
  return {
    ss: ss,
    swipesSheet: initSheet_(ss, byName, SWIPE_SHEET, SWIPE_HEADERS),
    summarySheet: initSheet_(ss, byName, SUMMARY_SHEET, SUMMARY_HEADERS),
    auditSheet: initSheet_(ss, byName, AUDIT_SHEET, AUDIT_HEADERS),
  };
}

function jsonOut_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function saveSwipesCache_(publicSwipes) {
  try {
    const json = JSON.stringify(publicSwipes);
    if (json.length < 95000) {
      CacheService.getScriptCache().put(SWIPES_CACHE_KEY, json, CACHE_TTL_SEC);
    }
  } catch (e) {}
}

function readSwipesCache_() {
  try {
    const cached = CacheService.getScriptCache().get(SWIPES_CACHE_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch (e) {
    return null;
  }
}

function istDate_(isoOrDate) {
  return Utilities.formatDate(new Date(isoOrDate), TZ, "yyyy-MM-dd");
}

function istTime_(isoOrDate, withSeconds) {
  return Utilities.formatDate(
    new Date(isoOrDate),
    TZ,
    withSeconds ? "hh:mm:ss a" : "hh:mm a"
  );
}

function istDayBounds_(day) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!parts) return null;
  const start = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])) - IST_OFFSET_MS;
  return { start: start, end: start + DAY_MS };
}

function clippedDuration_(start, end, bounds) {
  return Math.max(0, Math.min(end, bounds.end) - Math.max(start, bounds.start));
}

function formatDuration_(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h + "h " + String(m).padStart(2, "0") + "m " + String(s).padStart(2, "0") + "s";
}

function isGInAllowed_(iso) {
  const instant = Date.parse(iso);
  if (!Number.isFinite(instant)) return false;
  const ist = new Date(instant + IST_OFFSET_MS);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return minutes >= 60 && minutes < 23 * 60;
}

function sortSwipes_(list) {
  return list.slice().sort(function (a, b) {
    return (
      Date.parse(a.swipe_timestamp) - Date.parse(b.swipe_timestamp) ||
      (SWIPE_PRIORITY[a.swipe_type] || 0) - (SWIPE_PRIORITY[b.swipe_type] || 0)
    );
  });
}

function validateSwipes_(input) {
  const sorted = sortSwipes_(input);
  let office = false;
  let floor = false;
  let last = -1;
  let currentDay = "";

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    const ts = Date.parse(s.swipe_timestamp);
    if (!Number.isFinite(ts)) return "Invalid swipe timestamp.";

    const swipeDay = istDate_(s.swipe_timestamp);
    if (swipeDay !== currentDay) {
      if (currentDay && s.swipe_type === "G_IN") {
        office = false;
        floor = false;
      }
      currentDay = swipeDay;
    }

    if (ts === last) {
      const same = sorted.filter(function (x) {
        return Date.parse(x.swipe_timestamp) === ts;
      });
      const sameType = same.filter(function (x) {
        return x.swipe_type === s.swipe_type;
      });
      if (same.length > 2 || sameType.length > 1) {
        return "Only a valid entry/exit pair can share the same timestamp.";
      }
    }
    last = ts;

    if (s.swipe_type === "G_IN") {
      if (!isGInAllowed_(s.swipe_timestamp)) {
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
    } else {
      return "Unsupported swipe type.";
    }
  }
  return null;
}

function readSwipes_(swipesSheet) {
  const values = swipesSheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (!r[0]) continue;
    rows.push({
      rowNumber: i + 1,
      id: String(r[0]),
      swipe_type: String(r[1]),
      swipe_timestamp: r[2] instanceof Date ? r[2].toISOString() : String(r[2]),
      swipe_source: String(r[3] || "AUTOMATIC"),
      created_at: r[7] ? String(r[7]) : "",
      updated_at: r[8] ? String(r[8]) : "",
    });
  }
  return sortSwipes_(rows);
}

function toPublicSwipe_(r) {
  return {
    id: r.id,
    swipe_type: r.swipe_type,
    swipe_timestamp: r.swipe_timestamp,
    swipe_source: r.swipe_source,
  };
}

function calculateDay_(all, day, now) {
  const bounds = istDayBounds_(day);
  if (!bounds) return { office: 0, floor: 0, breakMs: 0, rows: [] };
  const rows = all.filter(function (s) {
    return istDate_(s.swipe_timestamp) === day;
  });
  const todayIst = istDate_(now);
  const nowMs = now.getTime();
  const dayEnd = day === todayIst ? Math.min(nowMs, bounds.end) : bounds.end;

  let officeOpen = false;
  let floorOpen = false;
  let currentDay = "";
  let floor = 0;
  let openOffice = null;
  let openFloor = null;
  let lastSwipeTs = 0;

  for (let i = 0; i < all.length; i++) {
    const s = all[i];
    const ts = Date.parse(s.swipe_timestamp);
    if (!Number.isFinite(ts)) continue;
    lastSwipeTs = ts;
    const swipeDay = istDate_(s.swipe_timestamp);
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
      floor += clippedDuration_(Date.parse(openFloor), ts, bounds);
      floorOpen = false;
      openFloor = null;
    }
  }

  const openStartMs = openOffice ? Date.parse(openOffice) : Number.NaN;
  const isStaleOpen =
    officeOpen && Number.isFinite(openStartMs) && nowMs - openStartMs > MAX_OPEN_SESSION_MS;

  if (floorOpen && openFloor && !isStaleOpen) {
    floor += clippedDuration_(Date.parse(openFloor), dayEnd, bounds);
  }

  const officeSpans = [];
  let spanStart = null;
  let spanDay = null;
  let spanEnd = null;
  let spanOpen = false;
  let spanLastTs = null;

  for (let i = 0; i < all.length; i++) {
    const s = all[i];
    const ts = Date.parse(s.swipe_timestamp);
    if (!Number.isFinite(ts)) continue;
    const swipeDay = istDate_(s.swipe_timestamp);

    if (s.swipe_type === "G_IN") {
      if (spanDay !== null && swipeDay !== spanDay) {
        const spanBounds = istDayBounds_(spanDay);
        const end = spanOpen
          ? spanBounds
            ? Math.min(spanBounds.end, spanLastTs !== null ? spanLastTs : spanBounds.end)
            : spanLastTs
          : spanEnd;
        if (spanStart !== null && end !== null) {
          officeSpans.push({ start: spanStart, end: end });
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
        ? Math.max(spanStart, spanLastTs !== null ? spanLastTs : lastSwipeTs)
        : nowMs
      : spanEnd;
    if (end !== null) officeSpans.push({ start: spanStart, end: end });
  }

  const office = officeSpans.reduce(function (total, span) {
    return total + clippedDuration_(span.start, span.end, bounds);
  }, 0);

  const breakMs = Math.max(0, office - Math.min(floor, FLOOR_TARGET));
  return { office: office, floor: floor, breakMs: breakMs, rows: rows };
}

function buildSummaryRow_(sortedSwipes, day, now) {
  const t = calculateDay_(sortedSwipes, day, now);
  const times = function (type) {
    return (
      t.rows
        .filter(function (s) {
          return s.swipe_type === type;
        })
        .map(function (s) {
          return istTime_(s.swipe_timestamp, false);
        })
        .join(", ") || "—"
    );
  };
  const requiredOffice = OFFICE_TARGET + Math.max(0, t.breakMs - BREAK_ALLOWANCE);
  const sources = {};
  t.rows.forEach(function (s) {
    sources[s.swipe_source] = true;
  });
  return [
    day,
    times("G_IN"),
    times("G_OUT"),
    formatDuration_(t.office),
    times("3_IN"),
    times("3_OUT"),
    formatDuration_(t.floor),
    formatDuration_(t.breakMs),
    t.office >= requiredOffice ? "Complete" : "Incomplete",
    t.floor >= FLOOR_TARGET ? "Complete" : "Incomplete",
    Object.keys(sources).join(", "),
  ];
}

function updateSummaryForDay_(summarySheet, sortedSwipes, targetDay) {
  const existing = summarySheet.getDataRange().getValues();
  const hasSwipesForDay = sortedSwipes.some(function (s) {
    return istDate_(s.swipe_timestamp) === targetDay;
  });

  let rowIdx = -1;
  for (let i = 1; i < existing.length; i++) {
    const cell = existing[i][0];
    const cellDay =
      cell instanceof Date ? Utilities.formatDate(cell, TZ, "yyyy-MM-dd") : String(cell);
    if (cellDay === targetDay) {
      rowIdx = i + 1;
      break;
    }
  }

  if (!hasSwipesForDay) {
    if (rowIdx > 0) summarySheet.deleteRow(rowIdx);
    return;
  }

  const rowValues = buildSummaryRow_(sortedSwipes, targetDay, new Date());
  if (rowIdx > 0) {
    summarySheet.getRange(rowIdx, 1, 1, 11).setValues([rowValues]);
  } else {
    summarySheet.appendRow(rowValues);
  }
}

function appendAudit_(auditSheet, swipeId, action, oldValue, newValue) {
  const nextId = auditSheet.getLastRow();
  auditSheet.appendRow([
    nextId,
    swipeId,
    action,
    oldValue ? JSON.stringify(oldValue) : "",
    newValue ? JSON.stringify(newValue) : "",
    new Date().toISOString(),
  ]);
}

function readAudit_(auditSheet) {
  const values = auditSheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  const start = Math.max(1, values.length - 100);
  const items = [];
  for (let i = values.length - 1; i >= start; i--) {
    const r = values[i];
    items.push({
      id: Number(r[0]),
      swipe_id: r[1] ? String(r[1]) : null,
      action: String(r[2]),
      old_value: r[3] ? JSON.parse(String(r[3])) : null,
      new_value: r[4] ? JSON.parse(String(r[4])) : null,
      changed_at: r[5] instanceof Date ? r[5].toISOString() : String(r[5]),
    });
  }
  return items;
}

function isAuthorized_(providedKey) {
  const expectedKey = PropertiesService.getScriptProperties().getProperty("API_KEY");
  return Boolean(expectedKey && expectedKey.length >= 32 && providedKey && providedKey === expectedKey);
}

function doGet(e) {
  try {
    if (!isAuthorized_(e && e.parameter && e.parameter.key)) {
      return jsonOut_({ ok: false, error: "Unauthorized backend request." });
    }
    const action = (e && e.parameter && e.parameter.action) || "list";
    // Always read the sheet for user-triggered refreshes. The old six-hour
    // cache could hide manual sheet edits and recently committed writes.
    const wb = ensureWorkbook_();
    if (action === "audit") {
      return jsonOut_({ ok: true, audit: readAudit_(wb.auditSheet) });
    }

    const swipes = readSwipes_(wb.swipesSheet).map(toPublicSwipe_);
    saveSwipesCache_(swipes);
    return jsonOut_({ ok: true, swipes: swipes });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  let lock;
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!isAuthorized_(body.api_key)) {
      return jsonOut_({ ok: false, error: "Unauthorized backend request." });
    }
    lock = LockService.getScriptLock();
    lock.waitLock(15000);
    const action = body.action;
    const wb = ensureWorkbook_();
    const existing = readSwipes_(wb.swipesSheet);
    const nowIso = new Date().toISOString();

    if (action === "insert") {
      const rec = {
        id: String(body.id || Utilities.getUuid()),
        swipe_type: String(body.swipe_type || ""),
        swipe_timestamp: String(body.swipe_timestamp || nowIso),
        swipe_source: String(body.swipe_source || "AUTOMATIC"),
      };
      const duplicate = existing.some(function (x) {
        return x.id === rec.id;
      });
      if (duplicate) {
        const pub = existing.map(toPublicSwipe_);
        saveSwipesCache_(pub);
        return jsonOut_({ ok: true, swipe: rec, swipes: pub });
      }

      const candidate = existing.concat([rec]);
      const invalid = validateSwipes_(candidate);
      if (invalid) return jsonOut_({ ok: false, error: invalid });

      wb.swipesSheet.appendRow([
        rec.id,
        rec.swipe_type,
        rec.swipe_timestamp,
        rec.swipe_source,
        istDate_(rec.swipe_timestamp),
        istTime_(rec.swipe_timestamp, true),
        SWIPE_LOCATION[rec.swipe_type] || "",
        nowIso,
        nowIso,
      ]);
      appendAudit_(wb.auditSheet, rec.id, "INSERT", null, rec);
      const updatedList = sortSwipes_(candidate);
      updateSummaryForDay_(wb.summarySheet, updatedList, istDate_(rec.swipe_timestamp));
      const pub = updatedList.map(toPublicSwipe_);
      saveSwipesCache_(pub);
      return jsonOut_({ ok: true, swipe: rec, swipes: pub });
    }

    if (action === "update") {
      const targetId = String(body.id || "");
      const oldRow = existing.find(function (x) {
        return x.id === targetId;
      });
      if (!oldRow) return jsonOut_({ ok: false, error: "Swipe record not found." });

      const updated = {
        id: targetId,
        swipe_type: String(body.swipe_type || oldRow.swipe_type),
        swipe_timestamp: String(body.swipe_timestamp || oldRow.swipe_timestamp),
        swipe_source: String(body.swipe_source || "MANUAL"),
      };
      const candidate = existing
        .filter(function (x) {
          return x.id !== targetId;
        })
        .concat([updated]);
      const invalid = validateSwipes_(candidate);
      if (invalid) return jsonOut_({ ok: false, error: invalid });

      wb.swipesSheet
        .getRange(oldRow.rowNumber, 1, 1, 9)
        .setValues([
          [
            updated.id,
            updated.swipe_type,
            updated.swipe_timestamp,
            updated.swipe_source,
            istDate_(updated.swipe_timestamp),
            istTime_(updated.swipe_timestamp, true),
            SWIPE_LOCATION[updated.swipe_type] || "",
            oldRow.created_at || nowIso,
            nowIso,
          ],
        ]);
      appendAudit_(wb.auditSheet, targetId, "UPDATE", toPublicSwipe_(oldRow), updated);
      const updatedList = sortSwipes_(candidate);
      const oldDay = istDate_(oldRow.swipe_timestamp);
      const newDay = istDate_(updated.swipe_timestamp);
      updateSummaryForDay_(wb.summarySheet, updatedList, oldDay);
      if (newDay !== oldDay) updateSummaryForDay_(wb.summarySheet, updatedList, newDay);
      const pub = updatedList.map(toPublicSwipe_);
      saveSwipesCache_(pub);
      return jsonOut_({ ok: true, swipe: updated, swipes: pub });
    }

    if (action === "delete") {
      const targetId = String(body.id || "");
      const oldRow = existing.find(function (x) {
        return x.id === targetId;
      });
      if (!oldRow) return jsonOut_({ ok: false, error: "Swipe record not found." });

      const candidate = existing.filter(function (x) {
        return x.id !== targetId;
      });
      const invalid = validateSwipes_(candidate);
      if (invalid) {
        return jsonOut_({
          ok: false,
          error: "Cannot delete: " + invalid + " Correct the related swipe sequence instead.",
        });
      }

      wb.swipesSheet.deleteRow(oldRow.rowNumber);
      appendAudit_(wb.auditSheet, targetId, "DELETE", toPublicSwipe_(oldRow), null);
      const updatedList = sortSwipes_(candidate);
      updateSummaryForDay_(wb.summarySheet, updatedList, istDate_(oldRow.swipe_timestamp));
      const pub = updatedList.map(toPublicSwipe_);
      saveSwipesCache_(pub);
      return jsonOut_({ ok: true, swipes: pub });
    }

    return jsonOut_({ ok: false, error: "Unknown action: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}
