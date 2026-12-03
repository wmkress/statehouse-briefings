import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatClock } from "./format";

export type Track = {
  src: string;
  title: string;
  kind: "summary" | "full";
};

type PlayerValue = {
  track: Track | null;
  playing: boolean;
  play: (track: Track) => void;
};

const PlayerContext = createContext<PlayerValue | null>(null);
const RATES = [1, 1.25, 1.5, 2] as const;

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState<(typeof RATES)[number]>(1);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seeking, setSeeking] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
  }, [rate, track]);

  function play(next: Track) {
    const audio = audioRef.current;
    setTrack(next);
    if (!audio) return;
    if (audio.src !== new URL(next.src, window.location.origin).toString()) {
      audio.src = next.src;
    }
    audio.playbackRate = rate;
    void audio.play();
  }

  function toggle() {
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  }

  const value = useMemo(() => ({ track, playing, play }), [track, playing]);

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => {
          if (!seeking) setProgress(event.currentTarget.currentTime || 0);
        }}
      />
      {track ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-cream-paper/95 backdrop-blur-sm" role="region" aria-label="Briefing audio">
          <div className="mx-auto flex max-w-page flex-col gap-3 px-4 py-3 sm:px-6 md:flex-row md:items-center">
            <button
              type="button"
              className="min-h-11 min-w-11 border border-navy px-4 text-sm text-navy"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? "Pause" : "Play"}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-serif text-lg leading-tight text-navy">{track.title}</p>
              <p className="text-sm text-navy/70">{track.kind === "full" ? "Full briefing" : "Summary"}</p>
            </div>
            <label className="flex items-center gap-3 text-sm text-navy/80">
              <span className="sr-only">Seek</span>
              <input
                className="w-36 accent-navy sm:w-48"
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={Math.min(progress, duration || 0)}
                aria-valuetext={formatClock(progress)}
                onPointerDown={() => setSeeking(true)}
                onPointerUp={() => setSeeking(false)}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setProgress(next);
                  if (audioRef.current) audioRef.current.currentTime = next;
                }}
              />
              <span className="tabular-nums">{formatClock(progress)} / {formatClock(duration)}</span>
            </label>
            <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
              {RATES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={rate === value}
                  className={`min-h-11 px-2 text-sm ${rate === value ? "text-navy underline decoration-gold decoration-2 underline-offset-4" : "text-navy/60"}`}
                  onClick={() => setRate(value)}
                >
                  {value}x
                </button>
              ))}
            </div>
            <button
              type="button"
              className="min-h-11 px-2 text-sm text-navy/70"
              onClick={() => {
                audioRef.current?.pause();
                setTrack(null);
              }}
            >
              Close
            </button>
          </div>
        </div>
      ) : null}
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerValue {
  const value = useContext(PlayerContext);
  if (!value) throw new Error("Player is unavailable.");
  return value;
}
