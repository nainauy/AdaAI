import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";
export const runtime = "nodejs";
const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";
export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const body = await request.text();
  try {
    const upstream = await fetch(`${gateway}/v1/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body, cache: "no-store" });
    const data = await upstream.json();
    if (!upstream.ok) {
      const retryAfter = upstream.headers.get("retry-after");
      return NextResponse.json(data, {
        status: upstream.status,
        headers: retryAfter ? { "Retry-After": retryAfter } : undefined
      });
    }
    const response = NextResponse.json({ user: data.user }, { status: upstream.status });
    response.cookies.set("adaai_access_token", data.accessToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 15 * 60 });
    response.cookies.set("adaai_refresh_token", data.refreshToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/v1/auth", maxAge: 90 * 24 * 60 * 60 });
    return response;
  } catch { return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 }); }
}
