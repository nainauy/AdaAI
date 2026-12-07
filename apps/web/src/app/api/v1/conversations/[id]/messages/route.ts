import { cookies } from "next/headers";
import { NextResponse } from "next/server";
export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const token = (await cookies()).get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Please sign in." } }, { status: 401 });
  const { id } = await context.params;
  try {
    const upstream = await fetch(`${process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000"}/v1/conversations/${encodeURIComponent(id)}/messages`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch { return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 }); }
}
