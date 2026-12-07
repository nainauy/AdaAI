import { NextResponse } from "next/server";

/**
 * Reject cross-origin requests to cookie-authenticated BFF mutations.
 * APP_ORIGIN may contain comma-separated canonical browser origins.
 * The request Host header is used because request.url can contain an
 * internal container hostname behind a reverse proxy.
 */
export function guardSameOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  if (!origin) {
    return process.env.NODE_ENV === "production"
      ? NextResponse.json({ error: { message: "Origin header is required." } }, { status: 403 })
      : null;
  }

  if (origin === "null") {
    return NextResponse.json({ error: { message: "Cross-origin requests are not allowed." } }, { status: 403 });
  }

  let normalizedOrigin: string;
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    return NextResponse.json({ error: { message: "Invalid request origin." } }, { status: 403 });
  }

  const requestUrl = new URL(request.url);
  const host = request.headers.get("host");
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const protocol = forwardedProto === "http" || forwardedProto === "https"
    ? forwardedProto
    : requestUrl.protocol.replace(":", "");
  let requestOrigin = requestUrl.origin;
  if (host) {
    try { requestOrigin = new URL(`${protocol}://${host}`).origin; } catch { /* fall back to request URL */ }
  }

  const configuredOrigins = (process.env.APP_ORIGIN ?? "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean)
    .map(value => {
      try { return new URL(value).origin; } catch { return ""; }
    })
    .filter(Boolean);
  const allowedOrigins = new Set([requestOrigin, ...configuredOrigins]);

  if (!allowedOrigins.has(normalizedOrigin)) {
    return NextResponse.json({ error: { message: "Cross-origin requests are not allowed." } }, { status: 403 });
  }

  return null;
}
