import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const token = (await cookies()).get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Please sign in to chat." } }, { status: 401 });
  try {
    const upstream = await fetch(`${process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000"}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: await request.text(), cache: "no-store", signal: AbortSignal.timeout(65000) });
    return new Response(await upstream.text(), { status: upstream.status, headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" } });
  } catch { return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 }); }
}
