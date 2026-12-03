import { Link } from "react-router-dom";
import type { BriefingCard } from "@shared/briefing";
import { formatLongDate } from "../format";
import { usePlayer } from "../player";

export function HearingCard({ briefing }: { briefing: BriefingCard }) {
  const player = usePlayer();
  const label = `hearing-${briefing.id}`;
  return (
    <article aria-labelledby={label} className="border-b border-rule py-10 first:pt-0">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
        <p className="text-xs uppercase tracking-[0.18em] text-navy/70">{briefing.body}</p>
        <time dateTime={briefing.meetingDate} className="text-sm text-navy/70">{formatLongDate(briefing.meetingDate)}</time>
      </div>
      <h2 id={label} className="mt-3 font-serif text-3xl leading-tight text-navy md:text-4xl">
        <Link to={`/briefings/${briefing.id}`} className="hover:text-navy-deep">{briefing.title}</Link>
      </h2>
      <p className="mt-3 text-sm tracking-wide text-navy/80">{briefing.tags.join(" · ")}</p>
      <ul className="mt-5 max-w-3xl list-disc space-y-2 pl-5 text-navy-ink/90">
        {briefing.summaryBullets.map((bullet) => (
          <li key={bullet}>{bullet}</li>
        ))}
      </ul>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link to={`/briefings/${briefing.id}`} className="inline-flex min-h-11 items-center justify-center border border-rule px-4 text-navy hover:border-navy">
          Read
        </Link>
        <button
          type="button"
          className="inline-flex min-h-11 items-center justify-center border border-rule px-4 text-navy hover:border-navy disabled:cursor-not-allowed disabled:opacity-45"
          disabled={!briefing.listen}
          onClick={() => {
            if (!briefing.listen) return;
            player.play({
              src: briefing.listen.url,
              title: briefing.title,
              kind: briefing.listen.kind,
            });
          }}
        >
          Listen
        </button>
        {briefing.recordingUrl ? (
          <a
            className="inline-flex min-h-11 items-center justify-center border border-rule px-4 text-navy hover:border-navy"
            href={briefing.recordingUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Watch source
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
      </div>
    </article>
  );
}
