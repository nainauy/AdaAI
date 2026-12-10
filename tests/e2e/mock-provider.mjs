import http from "node:http";
import { once } from "node:events";

const server = http.createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ status: "ok" }));
  }
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
    res.writeHead(404); return res.end();
  }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body;
  try { body = JSON.parse(raw); } catch {
    res.writeHead(400); return res.end(JSON.stringify({ error: "invalid_json" }));
  }
  const lastUser = [...(body.messages ?? [])].reverse().find(m => m.role === "user");
  const content = lastUser ? `QA mock response: ${lastUser.content}` : "QA mock response";
  if (lastUser?.content === "usage-provider-error") {
    res.writeHead(503, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: { message: "QA provider unavailable" } }));
  }
  const omitUsage = lastUser?.content.includes("usage-missing") ?? false;
  const malformedUsage = lastUser?.content.includes("usage-malformed") ?? false;
  if (body.stream === true) {
    const streamContent = lastUser?.content === "cancel-stream" ? "partial response ".repeat(80) : content;
    res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" });
    for (let offset = 0; offset < streamContent.length; offset += 8) {
      if (res.destroyed || res.writableEnded) return;
      const data = JSON.stringify({ choices: [{ index: 0, delta: { content: streamContent.slice(offset, offset + 8) }, finish_reason: null }] });
      if (!res.write(`data: ${data}\n\n`)) await Promise.race([once(res, "drain"), once(res, "close")]);
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    if (res.destroyed || res.writableEnded) return;
    const finalChunk = JSON.stringify({ id: "chatcmpl-adaai-stream-qa", model: "adaai-qa-mock", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
    const usageChunk = JSON.stringify({ id: "chatcmpl-adaai-stream-qa", model: "adaai-qa-mock", choices: [], usage: malformedUsage ? { prompt_tokens: -1, completion_tokens: "bad", total_tokens: 1 } : { prompt_tokens: 2, prompt_tokens_details: { cached_tokens: 0 }, completion_tokens: 3, total_tokens: 5 } });
    res.end(`data: ${finalChunk}\n\n${omitUsage ? "" : `data: ${usageChunk}\n\n`}data: [DONE]\n\n`);
    return;
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({
    id: "chatcmpl-adaai-qa",
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "adaai-qa-mock",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    ...(!omitUsage ? { usage: malformedUsage ? { prompt_tokens: -1, completion_tokens: "bad", total_tokens: 1 } : { prompt_tokens: 1, prompt_tokens_details: { cached_tokens: 0 }, completion_tokens: 1, total_tokens: 2 } } : {})
  }));
});
server.listen(4200, "0.0.0.0", () => console.log("QA mock provider listening on 4200"));


