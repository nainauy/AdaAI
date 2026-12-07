import Fastify from "fastify";
const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
const port = Number(process.env.MODEL_GATEWAY_PORT ?? 4100);
app.get("/health", async () => ({ status: "ok", service: "model-gateway" }));
app.post<{ Body: { messages?: Array<{ role: "system"|"user"|"assistant"; content: string }> } }>("/internal/chat/completions", async (request, reply) => {
  const apiKey = process.env.OPENAI_API_KEY; if (!apiKey) return reply.code(503).send({ error: { message: "No model provider is configured. Set OPENAI_API_KEY on the model-gateway service." } });
  const configuredBase = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
  const base = configuredBase.endsWith("/") ? configuredBase.slice(0, -1) : configuredBase;
  try {
    const upstream = await fetch(`${base}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify({ model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini", messages: request.body.messages, stream: false }), signal: AbortSignal.timeout(55000) });
    const data = await upstream.json().catch(() => ({ error: { message: "Provider returned invalid JSON." } }));
    return reply.code(upstream.status).send(data);
  } catch (error) { request.log.error(error); return reply.code(502).send({ error: { message: "Model provider request failed." } }); }
});
app.listen({ port, host: "0.0.0.0" }).catch(error => { app.log.error(error); process.exit(1); });
