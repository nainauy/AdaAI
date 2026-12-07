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
};

/** Resend-backed adapter. Secrets and message bodies are never logged by this module. */
export function createResendEmailSender(options: ResendEmailOptions): EmailSender {
  if (!options.apiKey.trim() || !options.from.trim()) {
    throw new Error("Email delivery requires RESEND_API_KEY and RESEND_FROM_EMAIL.");
  }
  const fetcher = options.fetcher ?? fetch;
  return async message => {
    if (!message.to.trim() || !message.subject.trim() || !message.html.trim() || !message.text.trim()) {
      throw new Error("Transactional email is missing a required field.");
    }
    let response: Response;
    try {
      response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: options.from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text
        }),
        signal: AbortSignal.timeout(10000)
      });
    } catch {
      throw new Error("Transactional email provider is unavailable.");
    }
    if (!response.ok) {
      throw new Error(`Transactional email delivery failed (HTTP ${response.status}).`);
    }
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
