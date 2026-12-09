import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";

export async function GET() {
  const token = (await cookies()).get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Not signed in." } }, { status: 401 });
  try {
    const upstream = await fetch(`${gateway}/v1/account/export`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(30000)
    });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
        "cache-control": "no-store, private",
        ...(upstream.ok ? { "content-disposition": 'attachment; filename="adaai-data-export.json"' } : {})
      }
    });
  } catch {
    return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 });
  }
}
