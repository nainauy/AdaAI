import Fastify from "fastify";
const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
const port = Number(process.env.API_GATEWAY_PORT ?? 4000);
const modelGateway = process.env.MODEL_GATEWAY_URL ?? "http://localhost:4100";
app.get("/health", async () => ({ status: "ok", service: "api-gateway" }));
app.post<{ Body: { messages?: Array<{ role: "system"|"user"|"assistant"; content: string }> } }>("/v1/chat/completions", async (request, reply) => {
  const messages = request.body?.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.some(m => !m || !["system","user","assistant"].includes(m.role) || typeof m.content !== "string" || m.content.length > 20000)) {
    return reply.code(400).send({ error: { message: "Provide a non-empty messages array with valid roles and text content." } });
  }
  try {
    const upstream = await fetch(`${modelGateway}/internal/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages }), signal: AbortSignal.timeout(60000) });
    const payload = await upstream.json().catch(() => ({ error: { message: "Invalid response from model gateway." } }));
    return reply.code(upstream.status).send(payload);
  } catch (error) {
    request.log.error(error); return reply.code(502).send({ error: { message: "AI service is temporarily unavailable. Please try again." } });
  }
});
app.listen({ port, host: "0.0.0.0" }).catch(error => { app.log.error(error); process.exit(1); });
