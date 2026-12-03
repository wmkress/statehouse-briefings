import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { formatLongDate } from "../format";
import { usePageMeta } from "../meta";

type WeekCard = {
  weekOf: string;
  status: "draft" | "published";
  publishedAt: string | null;
  briefings: Array<{
    id: string;
    title: string;
    body: string;
    meetingDate: string;
    tags: string[];
    hasSummaryAudio: boolean;
    hasFullAudio: boolean;
    hasDocx: boolean;
    hasPdf: boolean;
  }>;
};

type AllowEntry = { id: string; email: string; name: string | null; organization: string | null; notes: string | null };
type Inquiry = {
  id: string;
  name: string;
  organization: string;
  email: string;
  practiceAreas: string[];
  message: string;
  status: "new" | "reviewed" | "closed";
  createdAt: string;
};

export function AdminPage() {
  usePageMeta("Desk | Statehouse Briefings");
  const { user, ready } = useAuth();
  const [weeks, setWeeks] = useState<WeekCard[]>([]);
  const [entries, setEntries] = useState<AllowEntry[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [packetErrors, setPacketErrors] = useState<Array<{ file: string; message: string }>>([]);
  const [busy, setBusy] = useState("");

  async function reload() {
    const [weekData, listData, inquiryData] = await Promise.all([
      api<{ weeks: WeekCard[] }>("/api/admin/weeks"),
      api<{ entries: AllowEntry[] }>("/api/admin/allowlist"),
      api<{ inquiries: Inquiry[] }>("/api/admin/inquiries"),
    ]);
    setWeeks(weekData.weeks);
    setEntries(listData.entries);
    setInquiries(inquiryData.inquiries);
  }

  useEffect(() => {
    if (!ready || user?.role !== "admin") return;
    reload().catch((caught) => setError(caught instanceof ApiError ? caught.message : "The desk could not be loaded."));
  }, [ready, user?.role]);

  if (!ready) return <div className="mx-auto max-w-page px-4 py-16"><p role="status">Loading the desk…</p></div>;
  if (!user) {
    return (
      <div className="mx-auto max-w-reading px-4 py-16">
        <h1 className="font-serif text-4xl text-navy">Desk</h1>
        <p className="mt-4">Sign in with an editor address to stage and publish a week.</p>
        <Link to="/login?next=/admin" className="mt-6 inline-flex min-h-11 items-center bg-navy px-4 text-cream">Sign in</Link>
      </div>
    );
  }
  if (user.role !== "admin") {
    return (
      <div className="mx-auto max-w-reading px-4 py-16">
        <h1 className="font-serif text-4xl text-navy">Desk</h1>
        <p className="mt-4">This desk is for the firm.</p>
      </div>
    );
  }

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem("packet");
    if (!(input instanceof HTMLInputElement) || !input.files?.[0]) return;
    setBusy("upload");
    setPacketErrors([]);
    setNotice("");
    setError("");
    try {
      const body = new FormData();
      body.set("packet", input.files[0]);
      const result = await api<{ weekOf: string; briefingIds: string[]; status: string }>("/api/admin/packets", {
        method: "POST",
        body,
      });
      setNotice(`Staged ${result.briefingIds.length} briefing${result.briefingIds.length === 1 ? "" : "s"} for the week of ${formatLongDate(result.weekOf)}. Nothing is public until you publish.`);
      form.reset();
      await reload();
    } catch (caught) {
      if (caught instanceof ApiError && caught.body && typeof caught.body === "object" && "errors" in caught.body) {
        const errors = (caught.body as { errors?: Array<{ file: string; message: string }> }).errors ?? [];
        setPacketErrors(errors);
        setError(caught.message);
      } else {
        setError(caught instanceof ApiError ? caught.message : "The packet could not be staged.");
      }
    } finally {
      setBusy("");
    }
  }

  async function publish(weekOf: string, live: boolean) {
    setBusy(weekOf);
    setError("");
    setNotice("");
    try {
      const result = await api<{ warnings?: string[] }>(`/api/admin/weeks/${weekOf}/${live ? "unpublish" : "publish"}`, { method: "POST" });
      const warnings = result.warnings?.filter(Boolean) ?? [];
      setNotice(live
        ? `The week of ${formatLongDate(weekOf)} is back on the desk.`
        : `The week of ${formatLongDate(weekOf)} is published.${warnings.length ? ` ${warnings.join(" ")}` : ""}`);
      await reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The week could not be updated.");
    } finally {
      setBusy("");
    }
  }

  async function narrate(id: string) {
    setBusy(id);
    setError("");
    try {
      const result = await api<{ ok: boolean; warnings: string[] }>(`/api/admin/briefings/${id}/audio`, {
        method: "POST",
        body: JSON.stringify({ scope: "both" }),
      });
      setNotice(result.ok ? "Narration is ready." : result.warnings.join(" "));
      await reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Narration could not be generated.");
    } finally {
      setBusy("");
    }
  }

  async function addClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy("allow");
    setError("");
    try {
      await api("/api/admin/allowlist", {
        method: "POST",
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          name: String(data.get("name") ?? ""),
          organization: String(data.get("organization") ?? ""),
          notes: String(data.get("notes") ?? ""),
        }),
      });
      form.reset();
      await reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The address could not be saved.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="mx-auto max-w-page px-4 py-12 sm:px-6">
      <p className="text-xs uppercase tracking-[0.2em] text-navy/60">Firm desk</p>
      <h1 className="mt-2 font-serif text-4xl text-navy md:text-5xl">Publish the week</h1>
      <p className="mt-4 max-w-2xl leading-relaxed">
        Upload a zip of briefing files, open each preview, then publish. Drafts stay off the public library and out of client accounts until you do.
      </p>
      <nav className="mt-6 flex flex-wrap gap-4 text-sm" aria-label="Desk sections">
        <a className="min-h-11 text-navy underline decoration-gold underline-offset-4" href="#packet">Packet</a>
        <a className="min-h-11 text-navy underline decoration-gold underline-offset-4" href="#weeks">Weeks</a>
        <a className="min-h-11 text-navy underline decoration-gold underline-offset-4" href="#allowlist">Allow-list</a>
        <a className="min-h-11 text-navy underline decoration-gold underline-offset-4" href="#inquiries">Inquiries</a>
      </nav>
      {error ? <p role="alert" className="mt-6 max-w-3xl border-b border-gold pb-3">{error}</p> : null}
      {notice ? <p role="status" className="mt-6 max-w-3xl">{notice}</p> : null}

      <section id="packet" className="mt-12 border-t border-rule pt-8">
        <h2 className="font-serif text-3xl text-navy">Upload a packet</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-navy/80">
          One JSON file per briefing, plus any Word, PDF, or MP3 files it names. A sample packet is in the repository at <span className="font-medium">examples/sample-packet.zip</span>.
        </p>
        <form className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center" onSubmit={onUpload}>
          <label className="text-sm text-navy">
            Zip file
            <input className="mt-1 block w-full text-sm" type="file" name="packet" accept=".zip,application/zip" required />
          </label>
          <button type="submit" className="min-h-11 bg-navy px-4 text-cream disabled:opacity-60" disabled={busy === "upload"}>
            {busy === "upload" ? "Checking…" : "Stage this packet"}
          </button>
        </form>
        {packetErrors.length > 0 ? (
          <ul className="mt-4 space-y-2 text-sm" role="alert">
            {packetErrors.map((item) => (
              <li key={`${item.file}-${item.message}`}><span className="font-medium">{item.file}.</span> {item.message}</li>
            ))}
          </ul>
        ) : null}
      </section>

      <section id="weeks" className="mt-14">
        <h2 className="font-serif text-3xl text-navy">Weeks</h2>
        {weeks.length === 0 ? <p className="mt-4">No packets have been staged.</p> : null}
        <div className="mt-6 space-y-10">
          {weeks.map((week) => (
            <article key={week.weekOf} className="border-t border-rule pt-6">
              <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <div>
                  <h3 className="font-serif text-2xl text-navy">Week of {formatLongDate(week.weekOf)}</h3>
                  <p className="mt-1 text-sm uppercase tracking-[0.16em] text-navy/60">{week.status}</p>
                </div>
                <button
                  type="button"
                  className="min-h-11 border border-navy px-4 text-navy disabled:opacity-60"
                  disabled={busy === week.weekOf}
                  onClick={() => void publish(week.weekOf, week.status === "published")}
                >
                  {week.status === "published" ? "Unpublish" : "Publish this week"}
                </button>
              </div>
              <ul className="mt-5 divide-y divide-rule">
                {week.briefings.map((briefing) => (
                  <li key={briefing.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-navy/60">{briefing.body}</p>
                      <p className="font-serif text-xl text-navy">{briefing.title}</p>
                      <p className="text-sm text-navy/70">
                        {formatLongDate(briefing.meetingDate)}
                        {" · "}
                        {briefing.hasSummaryAudio ? "Summary audio" : "No summary audio"}
                        {" · "}
                        {briefing.hasFullAudio ? "Full audio" : "No full audio"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <Link className="inline-flex min-h-11 items-center text-navy underline decoration-gold underline-offset-4" to={`/briefings/${briefing.id}`}>Preview</Link>
                      <button type="button" className="min-h-11 px-2 text-sm text-navy disabled:opacity-60" disabled={busy === briefing.id} onClick={() => void narrate(briefing.id)}>
                        {busy === briefing.id ? "Generating…" : "Generate audio"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section id="allowlist" className="mt-16 border-t border-rule pt-8">
        <h2 className="font-serif text-3xl text-navy">Client allow-list</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">Only these addresses, and the editor addresses in the environment, can request a sign-in link.</p>
        <form className="mt-5 grid gap-3 md:grid-cols-4" onSubmit={addClient}>
          <input className="min-h-11 border border-rule bg-cream-paper px-3" name="email" type="email" required placeholder="Email" aria-label="Email" />
          <input className="min-h-11 border border-rule bg-cream-paper px-3" name="name" placeholder="Name" aria-label="Name" />
          <input className="min-h-11 border border-rule bg-cream-paper px-3" name="organization" placeholder="Organization" aria-label="Organization" />
          <button type="submit" className="min-h-11 bg-navy px-4 text-cream disabled:opacity-60" disabled={busy === "allow"}>Add</button>
        </form>
        <ul className="mt-6 divide-y divide-rule">
          {entries.length === 0 ? <li className="py-4 text-sm">No client addresses yet.</li> : null}
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-navy">{entry.email}</p>
                <p className="text-sm text-navy/70">{[entry.name, entry.organization].filter(Boolean).join(" · ") || entry.notes}</p>
              </div>
              <button
                type="button"
                className="min-h-11 self-start text-sm text-navy underline decoration-gold underline-offset-4"
                onClick={() => {
                  void api(`/api/admin/allowlist/${entry.id}`, { method: "DELETE" }).then(reload).catch((caught) => {
                    setError(caught instanceof ApiError ? caught.message : "The address could not be removed.");
                  });
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section id="inquiries" className="mt-16 border-t border-rule pt-8">
        <h2 className="font-serif text-3xl text-navy">Inquiries</h2>
        {inquiries.length === 0 ? <p className="mt-4">No inquiries yet.</p> : null}
        <ul className="mt-6 space-y-8">
          {inquiries.map((inquiry) => (
            <li key={inquiry.id} className="border-b border-rule pb-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
                <h3 className="font-serif text-2xl text-navy">{inquiry.name}</h3>
                <p className="text-sm text-navy/70">{formatLongDate(inquiry.createdAt.slice(0, 10))}</p>
              </div>
              <p className="mt-1 text-sm">{inquiry.organization} · <a className="underline decoration-rule underline-offset-4" href={`mailto:${inquiry.email}`}>{inquiry.email}</a></p>
              <p className="mt-2 text-sm text-navy/70">{inquiry.practiceAreas.join(" · ") || "No practice area marked"}</p>
              <p className="mt-3 max-w-3xl whitespace-pre-wrap">{inquiry.message}</p>
              <label className="mt-3 block text-sm text-navy">
                Status
                <select
                  className="mt-1 block min-h-11 border border-rule bg-cream-paper px-3"
                  value={inquiry.status}
                  onChange={(event) => {
                    const status = event.target.value;
                    void api(`/api/admin/inquiries/${inquiry.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ status }),
                    }).then(reload).catch((caught) => setError(caught instanceof ApiError ? caught.message : "The status could not be saved."));
                  }}
                >
                  <option value="new">New</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="closed">Closed</option>
                </select>
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
