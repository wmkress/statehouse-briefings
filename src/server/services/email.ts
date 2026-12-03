import type { AppConfig } from "../config.js";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
};

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export class ResendEmailSender implements EmailSender {
  constructor(private readonly config: AppConfig) {}

  async send(message: EmailMessage): Promise<void> {
    if (!this.config.resendApiKey) {
      if (this.config.nodeEnv === "production") {
        throw new Error("RESEND_API_KEY is not set.");
      }
      console.log(`[statehouse] Email not sent (no RESEND_API_KEY). To: ${message.to}\nSubject: ${message.subject}\n${message.text}\n`);
      return;
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.config.mailFrom,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Resend returned ${response.status}: ${detail.slice(0, 300)}`);
    }
  }
}
