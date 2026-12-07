import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";

export const runtime = "nodejs";
const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const cookieStore = await cookies();
  const token = cookieStore.get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Not signed in." } }, { status: 401 });
  try {
    const upstream = await fetch(`${gateway}/v1/auth/sessions/revoke-all`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store"
    });
    const data = await upstream.json();
    if (!upstream.ok) return NextResponse.json(data, { status: upstream.status });
    const response = NextResponse.json(data, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
    response.cookies.set("adaai_access_token", "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0
    });
    return response;
  } catch {
    return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 });
  }
}
