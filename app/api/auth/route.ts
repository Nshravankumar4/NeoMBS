import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  getAuthenticatedUser,
  SESSION_COOKIE,
  verifyCredentials,
  isAuthConfigured,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  const session = getAuthenticatedUser(req);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, userId: session.userId });
}

export async function POST(req: NextRequest) {
  if (!isAuthConfigured()) {
    return NextResponse.json({ error: "Login is not configured. Set AUTH_USER_ID, AUTH_PASSWORD, and a 32+ character AUTH_SECRET in Vercel." }, { status: 503 });
  }
  try {
    const body = (await req.json()) as { userId?: string; password?: string };
    const userId = String(body.userId || "");
    const password = String(body.password || "");

    if (!verifyCredentials(userId, password)) {
      return NextResponse.json({ error: "Invalid user ID or password." }, { status: 401 });
    }

    const cleanUserId = userId.trim();
    const token = createSessionToken(cleanUserId);
    const res = NextResponse.json({ authenticated: true, userId: cleanUserId });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid login request." }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

