import Fastify from "fastify";
const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
const port = Number(process.env.MODEL_GATEWAY_PORT ?? 4100);
const configuredOutputLimit = Number(process.env.MODEL_MAX_OUTPUT_TOKENS ?? 2048);
const maxOutputTokens = Number.isInteger(configuredOutputLimit) && configuredOutputLimit > 0
  ? Math.min(configuredOutputLimit, 8192)
  : 2048;
app.get("/health", async () => ({ status: "ok", service: "model-gateway" }));
app.post<{ Body: { messages?: Array<{ role: "system"|"user"|"assistant"; content: string }> } }>("/internal/chat/completions", async (request, reply) => {
  const apiKey = process.env.OPENAI_API_KEY; if (!apiKey) return reply.code(503).send({ error: { message: "No model provider is configured. Set OPENAI_API_KEY on the model-gateway service." } });
  const configuredBase = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
  const base = configuredBase.endsWith("/") ? configuredBase.slice(0, -1) : configuredBase;
  try {
    const upstream = await fetch(`${base}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify({ model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini", messages: request.body.messages, max_tokens: maxOutputTokens, stream: false }), signal: AbortSignal.timeout(55000) });
    const data = await upstream.json().catch(() => ({ error: { message: "Provider returned invalid JSON." } }));
    return reply.code(upstream.status).send(data);
  } catch (error) { request.log.error(error); return reply.code(502).send({ error: { message: "Model provider request failed." } }); }
});

app.post<{ Body: { messages?: Array<{ role: "system"|"user"|"assistant"; content: string }> } }>("/internal/chat/completions/stream", async (request, reply) => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return reply.code(503).send({ error: { message: "No model provider is configured." } });
  const configuredBase = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
  const base = configuredBase.endsWith("/") ? configuredBase.slice(0, -1) : configuredBase;
  const abort = new AbortController();
  const abortOnClientClose = () => { if (!reply.raw.writableEnded) abort.abort(); };
  const abortOnRequestAbort = () => abort.abort();
  reply.raw.on("close", abortOnClientClose);
  request.raw.on("aborted", abortOnRequestAbort);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const waitForDrain = () => new Promise<void>(resolve => {
    const done = () => {
      reply.raw.off("drain", done);
      reply.raw.off("close", done);
      abort.signal.removeEventListener("abort", done);
      resolve();
    };
    reply.raw.once("drain", done);
    reply.raw.once("close", done);
    abort.signal.addEventListener("abort", done, { once: true });
  });
  try {
    const upstream = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini", messages: request.body.messages, max_tokens: maxOutputTokens, stream: true, stream_options: { include_usage: true } }),
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(55000)])
    });
    if (!upstream.ok) {
      const text = await upstream.text();
      reply.raw.off("close", abortOnClientClose);
      request.raw.off("aborted", abortOnRequestAbort);
      return reply.code(upstream.status).header("content-type", upstream.headers.get("content-type") ?? "application/json").send(text);
    }
    if (!upstream.body) {
      reply.raw.off("close", abortOnClientClose);
      request.raw.off("aborted", abortOnRequestAbort);
      return reply.code(502).send({ error: { message: "Model provider returned no stream." } });
    }
    reader = upstream.body.getReader();
    reply.hijack();
    reply.raw.writeHead(200, {
      "content-type": upstream.headers.get("content-type") ?? "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no"
    });
    while (!abort.signal.aborted && !reply.raw.destroyed) {
      const part = await reader.read();
      if (part.done) break;
      if (!reply.raw.write(part.value)) await waitForDrain();
    }
  } catch (error) {
    if (!reply.sent && !reply.raw.headersSent) {
      request.log.error(error);
      return reply.code(502).send({ error: { message: "Model provider stream failed." } });
    }
  } finally {
    reply.raw.off("close", abortOnClientClose);
    request.raw.off("aborted", abortOnRequestAbort);
    if (abort.signal.aborted) await reader?.cancel().catch(() => {});
    reader?.releaseLock();
    if (!reply.raw.destroyed && !reply.raw.writableEnded) reply.raw.end();
  }
});

app.listen({ port, host: "0.0.0.0" }).catch(error => { app.log.error(error); process.exit(1); });

