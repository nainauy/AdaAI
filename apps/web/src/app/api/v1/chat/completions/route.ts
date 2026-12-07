export const runtime = "nodejs";
export async function POST(request: Request) {
  const gateway = process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000";
  try {
    const upstream = await fetch(`${gateway}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: await request.text(),
      cache: "no-store",
      signal: AbortSignal.timeout(65000)
    });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" }
    });
  } catch {
    return Response.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 });
  }
}
