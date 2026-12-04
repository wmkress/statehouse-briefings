import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PRACTICE_AREAS, type PracticeArea } from "@shared/practice-areas";
import type { BriefingCard } from "@shared/briefing";
import { api, ApiError } from "../api";
import { formatLongDate } from "../format";
import { usePageMeta } from "../meta";
import { HearingCard } from "../components/HearingCard";

type Feed = {
  weekOf: string | null;
  weeks: string[];
  briefings: BriefingCard[];
};

export function HomePage() {
  usePageMeta(
    "Statehouse Briefings | Kress Hammen Government Affairs",
    "Neutral, on-the-record briefings on Maryland General Assembly committee hearings and state agency meetings.",
  );
  const [params, setParams] = useSearchParams();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState("");
  const week = params.get("week") ?? "";
  const tags = params.getAll("tag").filter((tag): tag is PracticeArea => PRACTICE_AREAS.includes(tag as PracticeArea));

  useEffect(() => {
    const query = new URLSearchParams();
    if (week) query.set("week", week);
    for (const tag of tags) query.append("tag", tag);
    const encoded = query.toString();
    const suffix = encoded ? `?${encoded}` : "";
    setError("");
    api<Feed>(`/api/briefings${suffix}`)
      .then(setFeed)
      .catch((caught) => setError(caught instanceof ApiError ? caught.message : "The briefings could not be loaded."));
  }, [week, tags.join("|")]);

  function toggleTag(tag: PracticeArea) {
    const next = new URLSearchParams(params);
    const current = next.getAll("tag").filter((item) => item !== tag);
    next.delete("tag");
    const selected = tags.includes(tag) ? current : [...current, tag];
    for (const item of selected) next.append("tag", item);
    setParams(next, { replace: true });
  }

  return (
    <>
      <section className="relative min-h-[70vh] bg-navy-deep text-cream md:min-h-[78vh]">
        <img
          src="/images/maryland-state-house.jpg"
          alt="The Maryland State House in Annapolis, its wooden dome rising above the brick facade and spring trees."
          className="absolute inset-0 h-full w-full object-cover object-[center_22%]"
          width={1600}
          height={1987}
          fetchPriority="high"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-deep via-navy-deep/75 to-navy-deep/25" />
        <div className="relative mx-auto flex min-h-[70vh] max-w-page flex-col justify-end px-4 pb-12 pt-28 sm:px-6 md:min-h-[78vh] md:pb-16">
          <div className="h-px w-12 bg-gold" />
          <p className="mt-5 text-xs uppercase tracking-[0.22em] text-gold">Kress Hammen Government Affairs</p>
          <h1 className="mt-3 max-w-3xl font-serif text-5xl leading-[1.05] text-cream md:text-7xl">Statehouse Briefings</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-cream/90">
            Neutral, on-the-record notes from Maryland General Assembly hearings and meetings of the state’s boards and commissions. A new set is published each week.
          </p>
          <p className="mt-8 max-w-xl text-xs leading-relaxed text-cream/70">
            Maryland State House, Annapolis. Photograph by Carol M. Highsmith, Library of Congress. Public domain.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-page px-4 py-14 sm:px-6 md:py-20" aria-labelledby="week-heading">
        <div className="flex flex-col gap-6 border-b border-rule pb-8 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-navy/60">The week</p>
            <h2 id="week-heading" className="mt-2 font-serif text-4xl text-navy">
              {feed?.weekOf ? formatLongDate(feed.weekOf) : "Briefings"}
            </h2>
          </div>
          {feed && feed.weeks.length > 0 ? (
            <label className="text-sm text-navy">
              Week of
              <select
                className="mt-1 block min-h-11 border border-rule bg-cream-paper px-3 text-navy"
                value={feed.weekOf ?? ""}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  next.set("week", event.target.value);
                  setParams(next, { replace: true });
                }}
              >
                {feed.weeks.map((item) => (
                  <option key={item} value={item}>{formatLongDate(item)}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Practice areas">
          <button
            type="button"
            aria-pressed={tags.length === 0}
            className={`min-h-11 px-3 text-sm ${tags.length === 0 ? "text-navy underline decoration-gold decoration-2 underline-offset-8" : "text-navy/60"}`}
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete("tag");
              setParams(next, { replace: true });
            }}
          >
            All
          </button>
          {PRACTICE_AREAS.map((area) => (
            <button
              key={area}
              type="button"
              aria-pressed={tags.includes(area)}
              className={`min-h-11 px-3 text-sm ${tags.includes(area) ? "text-navy underline decoration-gold decoration-2 underline-offset-8" : "text-navy/60"}`}
              onClick={() => toggleTag(area)}
            >
              {area}
            </button>
          ))}
        </div>
        <div className="mt-10">
          {error ? <p role="alert">{error} Refresh the page to try again.</p> : null}
          {!feed && !error ? <p role="status">Loading briefings…</p> : null}
          {feed && feed.briefings.length === 0 && !error ? (
            <p className="max-w-reading text-lg">
              {feed.weekOf
                ? "No briefings in this week match those practice areas."
                : "This week’s briefings are being prepared."}
            </p>
          ) : null}
          {feed?.briefings.map((briefing) => (
            <HearingCard key={briefing.id} briefing={briefing} />
          ))}
        </div>
      </section>
    </>
  );
}
