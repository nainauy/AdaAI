import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";

export const runtime = "nodejs";
const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const jar = await cookies();
  const refreshToken = jar.get("adaai_refresh_token")?.value;
  if (!refreshToken) return NextResponse.json({ error: { code: "REFRESH_TOKEN_INVALID", message: "Please sign in again." } }, { status: 401 });

  try {
    const upstream = await fetch(`${gateway}/v1/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store"
    });
    const data = await upstream.json();
    const response = NextResponse.json(upstream.ok ? { user: data.user } : data, { status: upstream.status });
    if (upstream.ok) {
      response.cookies.set("adaai_access_token", data.accessToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 15 * 60 });
      response.cookies.set("adaai_refresh_token", data.refreshToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/v1/auth", maxAge: 90 * 24 * 60 * 60 });
    } else if (upstream.status === 401) {
      response.cookies.set("adaai_access_token", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
      response.cookies.set("adaai_refresh_token", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/v1/auth", maxAge: 0 });
    }
    return response;
  } catch {
    return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 });
  }
}
