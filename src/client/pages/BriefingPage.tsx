import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { BriefingDetail } from "@shared/briefing";
import { api, ApiError } from "../api";
import { formatClock, formatLongDate } from "../format";
import { usePageMeta } from "../meta";
import { usePlayer } from "../player";

export function BriefingPage() {
  const { id = "" } = useParams();
  const player = usePlayer();
  const [briefing, setBriefing] = useState<BriefingDetail | null>(null);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setBriefing(null);
    setError("");
    setMissing(false);
    api<{ briefing: BriefingDetail }>(`/api/briefings/${encodeURIComponent(id)}`)
      .then((data) => setBriefing(data.briefing))
      .catch((caught) => {
        if (caught instanceof ApiError && caught.status === 404) setMissing(true);
        else setError(caught instanceof ApiError ? caught.message : "The briefing could not be loaded.");
      });
  }, [id]);

  usePageMeta(
    briefing ? `${briefing.title} | Statehouse Briefings` : "Briefing | Statehouse Briefings",
    briefing?.summaryBullets[0],
  );

  if (missing) {
    return (
      <div className="mx-auto max-w-reading px-4 py-20 sm:px-6">
        <h1 className="font-serif text-4xl text-navy">This briefing is not available</h1>
        <p className="mt-4">It may be unpublished, or the address may be out of date.</p>
        <Link to="/" className="mt-8 inline-flex min-h-11 items-center text-navy underline decoration-gold underline-offset-4">Back to this week</Link>
      </div>
    );
  }

  if (error) {
    return <div className="mx-auto max-w-reading px-4 py-20 sm:px-6"><p role="alert">{error}</p></div>;
  }

  if (!briefing) {
    return <div className="mx-auto max-w-reading px-4 py-20 sm:px-6"><p role="status">Loading the briefing…</p></div>;
  }

  function play(kind: "summary" | "full", src: string) {
    player.play({ src, title: briefing!.title, kind });
  }

  return (
    <article className="mx-auto max-w-reading px-4 py-12 sm:px-6 md:py-16">
      {!briefing.published ? (
        <p className="mb-8 border-b border-gold pb-3 text-sm uppercase tracking-[0.16em] text-navy">
          Draft — not visible to clients or the public
        </p>
      ) : null}
      <p className="text-xs uppercase tracking-[0.18em] text-navy/60">{briefing.body}</p>
      <h1 className="mt-3 font-serif text-4xl leading-tight text-navy md:text-5xl">{briefing.title}</h1>
      <p className="mt-4 text-sm text-navy/75">
        <time dateTime={briefing.meetingDate}>{formatLongDate(briefing.meetingDate)}</time>
        <span aria-hidden="true"> · </span>
        {briefing.tags.join(" · ")}
      </p>
      <h2 className="mt-12 font-serif text-2xl text-navy">Summary</h2>
      <ul className="mt-4 list-disc space-y-2 pl-5">
        {briefing.summaryBullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
      </ul>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          className="inline-flex min-h-11 items-center justify-center border border-rule px-4 text-navy hover:border-navy disabled:opacity-45"
          disabled={!briefing.listen}
          onClick={() => briefing.listen && play(briefing.listen.kind, briefing.listen.url)}
        >
          Listen
        </button>
        {briefing.recordingUrl ? (
          <a className="inline-flex min-h-11 items-center justify-center border border-rule px-4 text-navy hover:border-navy" href={briefing.recordingUrl} target="_blank" rel="noopener noreferrer">
            Watch source<span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
        {briefing.summaryAudioUrl && briefing.fullAudioUrl ? (
          <button type="button" className="inline-flex min-h-11 items-center px-2 text-sm text-navy underline decoration-gold underline-offset-4" onClick={() => play("summary", briefing.summaryAudioUrl!)}>
            Play the summary instead
          </button>
        ) : null}
      </div>
      {briefing.bodyHtml ? (
        <>
          <h2 className="mt-14 font-serif text-3xl text-navy">Full briefing</h2>
          <div className="briefing-body" dangerouslySetInnerHTML={{ __html: briefing.bodyHtml }} />
          {(briefing.docxUrl || briefing.pdfUrl) ? (
            <div className="mt-8 flex flex-wrap gap-3">
              {briefing.docxUrl ? <a className="inline-flex min-h-11 items-center border border-navy px-4 text-navy" href={briefing.docxUrl}>Word</a> : null}
              {briefing.pdfUrl ? <a className="inline-flex min-h-11 items-center border border-navy px-4 text-navy" href={briefing.pdfUrl}>PDF</a> : null}
            </div>
          ) : null}
        </>
      ) : (
        <section className="mt-14 border-t border-rule pt-8">
          <h2 className="font-serif text-3xl text-navy">Full briefing</h2>
          <p className="mt-4 max-w-reading leading-relaxed">
            The complete note, the Word and PDF copies, and the full narration are prepared for clients of the firm.
          </p>
          <div className="mt-6 flex flex-wrap gap-4">
            <Link to="/login" className="inline-flex min-h-11 items-center bg-navy px-4 text-cream">Sign in</Link>
            <Link to="/inquire" className="inline-flex min-h-11 items-center text-navy underline decoration-gold underline-offset-4">Inquire about access</Link>
          </div>
        </section>
      )}
      {briefing.timestamps.length > 0 && briefing.recordingUrl ? (
        <section className="mt-14">
          <h2 className="font-serif text-2xl text-navy">Places in the recording</h2>
          <ul className="mt-4 space-y-2">
            {briefing.timestamps.map((mark) => (
              <li key={`${mark.seconds}-${mark.label}`}>
                <a className="text-navy underline decoration-rule underline-offset-4 hover:decoration-navy" href={withTime(briefing.recordingUrl!, mark.seconds)} target="_blank" rel="noopener noreferrer">
                  {mark.label} <span className="tabular-nums text-navy/70">[{formatClock(mark.seconds)}]</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {briefing.sources.length > 0 ? (
        <section className="mt-14 border-t border-rule pt-8">
          <h2 className="font-serif text-2xl text-navy">Sources</h2>
          <ul className="mt-4 space-y-2">
            {briefing.sources.map((source) => (
              <li key={source.url}>
                <a className="text-navy underline decoration-rule underline-offset-4 hover:decoration-navy" href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.label}<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}

function withTime(url: string, seconds: number): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
      parsed.searchParams.set("t", String(seconds));
      return parsed.toString();
    }
    parsed.hash = `t=${seconds}`;
    return parsed.toString();
  } catch {
    return url;
  }
}
