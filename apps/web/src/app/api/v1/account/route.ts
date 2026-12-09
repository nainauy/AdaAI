import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";

export const runtime = "nodejs";
const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";

export async function DELETE(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const token = (await cookies()).get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Not signed in." } }, { status: 401 });
  try {
    const upstream = await fetch(`${gateway}/v1/account`, {
      method: "DELETE",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: await request.text(),
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    const payload = await upstream.json().catch(() => ({ error: { message: "Account deletion failed." } }));
    const response = NextResponse.json(payload, {
      status: upstream.status,
      headers: { "Cache-Control": "no-store" }
    });
    if (upstream.ok) {
      response.cookies.set("adaai_access_token", "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0
      });
      response.cookies.set("adaai_refresh_token", "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/api/v1/auth",
        maxAge: 0
      });
    }
    return response;
  } catch {
    return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 });
  }
}
