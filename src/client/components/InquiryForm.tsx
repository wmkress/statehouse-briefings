import { useRef, useState, type FormEvent } from "react";
import { PRACTICE_AREAS, type PracticeArea } from "@shared/practice-areas";
import { api, ApiError } from "../api";

const field = "mt-1 w-full border border-rule bg-cream-paper px-3 py-2.5 text-navy";

export function InquiryForm({
  idPrefix = "inquiry",
  initialEmail = "",
  onDone,
}: {
  idPrefix?: string;
  initialEmail?: string;
  onDone?: () => void;
}) {
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [areas, setAreas] = useState<PracticeArea[]>([]);
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const honeypot = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  function toggle(area: PracticeArea) {
    setAreas((current) => (current.includes(area) ? current.filter((item) => item !== area) : [...current, area]));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus("sending");
    setError("");
    try {
      await api("/api/inquiries", {
        method: "POST",
        body: JSON.stringify({
          name,
          organization,
          email,
          practiceAreas: areas,
          message,
          company_website: honeypot.current?.value || website,
        }),
      });
      setStatus("sent");
      onDone?.();
    } catch (caught) {
      setStatus("error");
      setError(caught instanceof ApiError ? caught.message : "The note could not be sent.");
    }
  }

  if (status === "sent") {
    return (
      <p role="status" className="max-w-reading text-lg leading-relaxed">
        Thank you. The firm has your note and will reply if access can be arranged.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-sm text-navy">
          Name
          <input className={field} name="name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="block text-sm text-navy">
          Organization
          <input className={field} name="organization" autoComplete="organization" required value={organization} onChange={(event) => setOrganization(event.target.value)} />
        </label>
      </div>
      <label className="block text-sm text-navy">
        Email
        <input className={field} type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <fieldset>
        <legend className="text-sm text-navy">Practice areas of interest</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PRACTICE_AREAS.map((area) => (
            <label key={area} className="inline-flex min-h-11 items-center gap-2 border border-rule px-3 text-sm text-navy">
              <input
                type="checkbox"
                name="practiceAreas"
                value={area}
                checked={areas.includes(area)}
                onChange={() => toggle(area)}
              />
              {area}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm text-navy">
        Message
        <textarea className={`${field} min-h-32`} name="message" required value={message} onChange={(event) => setMessage(event.target.value)} />
      </label>
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${idPrefix}-website`}>Website</label>
        <input
          ref={honeypot}
          id={`${idPrefix}-website`}
          name="company_website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>
      {status === "error" ? <p role="alert" className="text-sm text-navy">{error} You may also call the office.</p> : null}
      <button type="submit" className="min-h-11 bg-navy px-5 text-cream disabled:opacity-60" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Send inquiry"}
      </button>
    </form>
  );
}
