import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guardSameOrigin } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;
  const token = (await cookies()).get("adaai_access_token")?.value;
  if (!token) return NextResponse.json({ error: { message: "Please sign in to chat." } }, { status: 401 });

  const abort = new AbortController();
  const cancelUpstream = () => abort.abort(request.signal.reason);
  request.signal.addEventListener("abort", cancelUpstream, { once: true });
  try {
    const upstream = await fetch(`${process.env.API_GATEWAY_INTERNAL_URL ?? "http://localhost:4000"}/v1/chat/completions/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: await request.text(),
      cache: "no-store",
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(65000)])
    });
    if (!upstream.ok || !upstream.body) {
      request.signal.removeEventListener("abort", cancelUpstream);
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { "content-type": upstream.headers.get("content-type") ?? "application/json", "cache-control": "no-store" }
      });
    }
    const reader = upstream.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            request.signal.removeEventListener("abort", cancelUpstream);
            controller.close();
          } else {
            controller.enqueue(value);
          }
        } catch (error) {
          request.signal.removeEventListener("abort", cancelUpstream);
          controller.error(error);
        }
      },
      async cancel(reason) {
        abort.abort(reason);
        request.signal.removeEventListener("abort", cancelUpstream);
        await reader.cancel(reason).catch(() => {});
      }
    });
    return new Response(stream, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no"
      }
    });
  } catch {
    request.signal.removeEventListener("abort", cancelUpstream);
    return NextResponse.json({ error: { message: "AdaAI services are temporarily unavailable." } }, { status: 502 });
  }
}
