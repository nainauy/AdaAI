import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";

export async function DELETE(_request: Request, context: { params: Promise<{ sessionId: string }> }) {
  const token = (await cookies()).get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Not signed in." } }, { status: 401 });
  const { sessionId } = await context.params;
  try {
    const upstream = await fetch(`${gateway}/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store"
    });
    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 });
  }
}
