import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const body = await request.text();
  try {
    const upstream = await fetch(`${process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000"}/v1/auth/email/verify`, { method: "POST", headers: { "content-type": "application/json" }, body, cache: "no-store" });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch { return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 }); }
}
