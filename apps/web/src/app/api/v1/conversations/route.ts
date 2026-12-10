import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";
export const runtime = "nodejs";
async function proxy(request: Request, method: "GET" | "POST" | "PATCH") {
  const token = (await cookies()).get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Please sign in." } }, { status: 401 });
  try {
    const url = new URL(request.url);
    const upstream = await fetch(`${process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000"}/v1/conversations${method === "GET" ? url.search : ""}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(method !== "GET" ? { body: await request.text() } : {}), cache: "no-store" });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch { return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 }); }
}
export async function GET(request: Request) { return proxy(request, "GET"); }
export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  return proxy(request, "POST");
}
export async function PATCH(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  return proxy(request, "PATCH");
}

