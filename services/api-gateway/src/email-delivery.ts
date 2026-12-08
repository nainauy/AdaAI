export type TransactionalEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export type EmailSender = (message: TransactionalEmail) => Promise<void>;

export type ResendEmailOptions = {
  apiKey: string;
  from: string;
  fetcher?: typeof fetch;
  maxRetries?: number;
  retryDelayMs?: number;
};

/** Resend-backed adapter. Secrets and message bodies are never logged by this module. */
export function createResendEmailSender(options: ResendEmailOptions): EmailSender {
  if (!options.apiKey.trim() || !options.from.trim()) {
    throw new Error("Email delivery requires RESEND_API_KEY and RESEND_FROM_EMAIL.");
  }
  const fetcher = options.fetcher ?? fetch;
  const maxRetries = options.maxRetries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 250;
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 5) throw new Error("maxRetries must be between 0 and 5.");
  if (!Number.isFinite(retryDelayMs) || retryDelayMs < 0 || retryDelayMs > 10000) throw new Error("retryDelayMs must be between 0 and 10000.");
  return async message => {
    if (!message.to.trim() || !message.subject.trim() || !message.html.trim() || !message.text.trim()) {
      throw new Error("Transactional email is missing a required field.");
    }
    const idempotencyKey = crypto.randomUUID();
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      let response: Response | undefined;
      try {
        response = await fetcher("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
          body: JSON.stringify({ from: options.from, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
          signal: AbortSignal.timeout(10000)
        });
      } catch {
        if (attempt === maxRetries) throw new Error("Transactional email provider is unavailable.");
      }
      if (response) {
        if (response.ok) return;
        const error = new Error(`Transactional email delivery failed (HTTP ${response.status}).`);
        if ((response.status !== 429 && response.status < 500) || attempt === maxRetries) throw error;
      }
      const delay = retryDelayMs * (2 ** attempt);
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    }
    throw new Error("Transactional email provider is unavailable.");
  };
}

export function createEmailSenderFromEnvironment(fetcher?: typeof fetch): EmailSender {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    throw new Error("Email delivery is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.");
  }
  return createResendEmailSender({ apiKey, from, ...(fetcher ? { fetcher } : {}) });
}
