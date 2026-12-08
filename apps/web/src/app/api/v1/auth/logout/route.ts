import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";

export const runtime = "nodejs";
const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const jar = await cookies();
  const token = jar.get("adaai_access_token")?.value;
  const refreshToken = jar.get("adaai_refresh_token")?.value;
  let status = 200;
  let body: { ok: boolean; error?: { message: string } } = { ok: true };

  if (token || refreshToken) {
    try {
      const upstream = await fetch(`${gateway}/v1/auth/logout`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ ...(refreshToken ? { refreshToken } : {}) }),
        cache: "no-store"
      });
      if (!upstream.ok && upstream.status !== 401) {
        status = 502;
        body = { ok: false, error: { message: "Could not revoke the server session. Please retry." } };
      }
    } catch {
      status = 502;
      body = { ok: false, error: { message: "AdaAI services are temporarily unavailable; the browser cookie was cleared." } };
    }
  }

  const response = NextResponse.json(body, { status });
  response.cookies.set("adaai_access_token", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0
  });
  response.cookies.set("adaai_refresh_token", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/v1/auth", maxAge: 0 });
  return response;
}
