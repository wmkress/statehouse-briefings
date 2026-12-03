import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api";
import { usePageMeta } from "../meta";

const messages: Record<string, string> = {
  invalid: "That sign-in link is not valid. Request a new one.",
  used: "That sign-in link was already used. Request a new one.",
  expired: "That sign-in link expired. Request a new one.",
};

export function LoginPage() {
  usePageMeta("Sign in | Statehouse Briefings", "Sign in to Statehouse Briefings with an emailed link.");
  const [params] = useSearchParams();
  const next = params.get("next") ?? "";
  const errorCode = params.get("error") ?? "";
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "request_access" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus("sending");
    setMessage("");
    try {
      const result = await api<{ result: "sent" | "request_access"; message?: string }>("/api/auth/request", {
        method: "POST",
        body: JSON.stringify({
          email,
          next: next.startsWith("/") && !next.startsWith("//") ? next : "/",
        }),
      });
      if (result.result === "request_access") {
        setStatus("request_access");
        setMessage(result.message ?? "That email is not on the client list.");
        return;
      }
      setStatus("sent");
    } catch (caught) {
      setStatus("error");
      setMessage(caught instanceof ApiError ? caught.message : "The link could not be sent.");
    }
  }

  return (
    <div className="mx-auto max-w-reading px-4 py-16 sm:px-6">
      <p className="text-xs uppercase tracking-[0.2em] text-navy/60">Clients</p>
      <h1 className="mt-3 font-serif text-4xl text-navy">Sign in</h1>
      <p className="mt-4 leading-relaxed">
        Enter the email address on file with the firm. A link arrives by mail, works once, and expires in 15 minutes. There is no password.
      </p>
      {messages[errorCode] ? <p role="alert" className="mt-6 border-b border-gold pb-3 text-navy">{messages[errorCode]}</p> : null}
      {status === "sent" ? (
        <p role="status" className="mt-8 text-lg">Check your inbox for the sign-in link.</p>
      ) : (
        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          <label className="block text-sm text-navy">
            Email
            <input
              className="mt-1 w-full border border-rule bg-cream-paper px-3 py-2.5"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {status === "error" ? <p role="alert">{message}</p> : null}
          {status === "request_access" ? (
            <p role="status">
              {message}{" "}
              <Link className="text-navy underline decoration-gold underline-offset-4" to={`/inquire?email=${encodeURIComponent(email)}`}>Inquire about access</Link>
            </p>
          ) : null}
          <button type="submit" className="min-h-11 bg-navy px-5 text-cream disabled:opacity-60" disabled={status === "sending"}>
            {status === "sending" ? "Sending…" : "Email me a link"}
          </button>
        </form>
      )}
    </div>
  );
}
