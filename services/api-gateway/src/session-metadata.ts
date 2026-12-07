import { createHmac } from "node:crypto";

export type SessionMetadataInput = { userAgent?: string | string[]; ip?: string };
export type SessionMetadata = { deviceLabel: string; deviceType: "desktop" | "mobile" | "tablet" | "unknown"; browser: string | null; ipHash: string | null };

function identifyBrowser(agent: string): string | null {
  if (/Edg\//i.test(agent)) return "Edge";
  if (/OPR\//i.test(agent)) return "Opera";
  if (/Firefox\//i.test(agent)) return "Firefox";
  if (/Chrome\//i.test(agent)) return "Chrome";
  if (/Safari\//i.test(agent)) return "Safari";
  return null;
}
function identifyPlatform(agent: string): string {
  if (/Android/i.test(agent)) return "Android";
  if (/iPhone|iPad|iPod/i.test(agent)) return "iOS";
  if (/Windows/i.test(agent)) return "Windows";
  if (/Macintosh|Mac OS/i.test(agent)) return "macOS";
  if (/Linux/i.test(agent)) return "Linux";
  return "Unknown platform";
}
export function createSessionMetadata(input: SessionMetadataInput): SessionMetadata {
  const raw = Array.isArray(input.userAgent) ? input.userAgent[0] : input.userAgent;
  const agent = typeof raw === "string" ? raw.slice(0, 512) : "";
  const deviceType: SessionMetadata["deviceType"] = /iPad|Tablet/i.test(agent) || (/Android/i.test(agent) && !/Mobile/i.test(agent)) ? "tablet" : /Mobile|iPhone|iPod/i.test(agent) ? "mobile" : agent ? "desktop" : "unknown";
  const browser = identifyBrowser(agent);
  const platform = identifyPlatform(agent);
  const deviceLabel = agent ? (browser ?? "Browser") + " on " + platform : "Unknown device";
  const secret = process.env.SESSION_METADATA_HASH_SECRET ?? process.env.RATE_LIMIT_HASH_SECRET ?? process.env.JWT_SECRET ?? "";
  const ipHash = input.ip && secret ? createHmac("sha256", secret).update(input.ip).digest("hex") : null;
  return { deviceLabel, deviceType, browser, ipHash };
}
