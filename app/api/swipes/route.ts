import dns from "node:dns";
import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";

dns.setDefaultResultOrder("ipv4first");

const DEFAULT_GOOGLE_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbyZiyFj0a2-ghRtskzZrJjj3oTZkPvU3U5h6cQ5rDA2EtqRYDFQRnLLb5IEnf9WMkZ0ZA/exec";

function getScriptUrl(): string {
  return process.env.GOOGLE_SCRIPT_URL || DEFAULT_GOOGLE_SCRIPT_URL;
}

function getBackendKey(): string {
  const key = process.env.GOOGLE_SCRIPT_API_KEY;
  if (!key || key.length < 32) {
    throw new Error(
      "Google Sheets backend is not configured. Set GOOGLE_SCRIPT_API_KEY in Vercel and API_KEY in Apps Script properties."
    );
  }
  return key;
}

async function parseAppsScriptResponse(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text) as { ok?: boolean; error?: string; [key: string]: unknown };
  } catch {
    throw new Error(
      "Google Apps Script returned an unexpected response. Ensure Code.gs is pasted, saved, and deployed as a Web App with 'Who has access: Anyone'."
    );
  }
}

export async function GET(req: NextRequest) {
  if (!getAuthenticatedUser(req)) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const resource = req.nextUrl.searchParams.get("resource") === "audit" ? "audit" : "list";
    const url = `${getScriptUrl()}?action=${resource}&key=${encodeURIComponent(getBackendKey())}`;
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const data = await parseAppsScriptResponse(res);
    if (!res.ok || data.ok === false) {
      return NextResponse.json(
        { error: data.error || "Failed to load data from Google Sheets." },
        { status: 502 }
      );
    }
    return NextResponse.json(data);
  } catch (e) {
    const err = e as Error;
    return NextResponse.json(
      {
        error:
          err.name === "TimeoutError" || err.name === "AbortError"
            ? "Google Sheets timed out. Please try again."
            : err.message || "Failed to reach Google Apps Script.",
      },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!getAuthenticatedUser(req)) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const payload = await req.json();
    const res = await fetch(getScriptUrl(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...payload, api_key: getBackendKey() }),
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    const data = await parseAppsScriptResponse(res);
    if (!res.ok || data.ok === false) {
      return NextResponse.json(
        { error: data.error || "Google Sheets rejected the attendance update." },
        { status: 400 }
      );
    }
    return NextResponse.json(data);
  } catch (e) {
    const err = e as Error;
    return NextResponse.json(
      {
        error:
          err.name === "TimeoutError" || err.name === "AbortError"
            ? "Google Sheets did not respond within 25 seconds. Tap Refresh data before retrying."
            : err.message || "Failed to save swipe to Google Sheets.",
      },
      { status: 502 }
    );
  }
}
