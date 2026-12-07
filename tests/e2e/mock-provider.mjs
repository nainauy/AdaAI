import http from "node:http";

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
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({
    id: "chatcmpl-adaai-qa",
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "adaai-qa-mock",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
  }));
});
server.listen(4200, "0.0.0.0", () => console.log("QA mock provider listening on 4200"));
