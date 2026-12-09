export type RegisterInput = { email: string; password: string; displayName: string | null };
export type LoginInput = { email: string; password: string };
export type ChatInput = { conversationId?: string; messages: Array<{ role: "system" | "user" | "assistant"; content: string }> };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseSessionId(value: unknown): string | null {
  return typeof value === "string" && uuidPattern.test(value) ? value : null;
}

export function parseRegisterInput(value: unknown): RegisterInput | null {
  if (!isRecord(value) || typeof value.email !== "string" || typeof value.password !== "string") return null;
  if (value.displayName !== undefined && value.displayName !== null && typeof value.displayName !== "string") return null;
  const email = value.email.trim().toLowerCase();
  const password = value.password;
  const displayName = typeof value.displayName === "string" ? value.displayName.trim() : "";
  if (!email || email.length > 254 || !emailPattern.test(email) || password.length < 12 || password.length > 128 || displayName.length > 100) return null;
  return { email, password, displayName: displayName || null };
}
export function parseLoginInput(value: unknown): LoginInput | null {
  if (!isRecord(value) || typeof value.email !== "string" || typeof value.password !== "string") return null;
  const email = value.email.trim().toLowerCase();
  if (!email || email.length > 254 || !emailPattern.test(email) || value.password.length === 0 || value.password.length > 128) return null;
  return { email, password: value.password };
}
export function parseConversationTitle(value: unknown): string | null {
  if (value === undefined || value === null) return "New conversation";
  if (!isRecord(value) || (value.title !== undefined && typeof value.title !== "string")) return null;
  const title = (value.title as string | undefined)?.trim() || "New conversation";
  return title.length <= 200 ? title : null;
}
export function parseChatInput(value: unknown): ChatInput | null {
  if (!isRecord(value) || !Array.isArray(value.messages) || value.messages.length < 1 || value.messages.length > 100) return null;
  if (value.conversationId !== undefined && (typeof value.conversationId !== "string" || !uuidPattern.test(value.conversationId))) return null;
  const messages: ChatInput["messages"] = [];
  let totalCharacters = 0;
  for (const item of value.messages) {
    if (!isRecord(item) || !["system", "user", "assistant"].includes(String(item.role)) || typeof item.content !== "string" || item.content.length > 20000) return null;
    totalCharacters += item.content.length;
    if (totalCharacters > 50000) return null;
    messages.push({ role: item.role as ChatInput["messages"][number]["role"], content: item.content });
  }
  if (!messages.some(message => message.role === "user")) return null;
  return { ...(typeof value.conversationId === "string" ? { conversationId: value.conversationId } : {}), messages };
}
