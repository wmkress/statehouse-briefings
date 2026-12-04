import { Link } from "react-router-dom";

export function Wordmark() {
  return (
    <Link to="/" className="group flex items-center gap-3 text-navy no-underline">
      <svg viewBox="0 0 64 64" className="h-11 w-11 shrink-0" aria-hidden="true">
        <circle cx="32" cy="32" r="30" fill="none" stroke="#1a3866" strokeWidth="1.5" />
        <text x="32" y="40" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontSize="22" fill="#1a3866">
          KH
        </text>
      </svg>
      <span className="leading-tight">
        <span className="block text-[0.68rem] font-medium uppercase tracking-[0.22em] text-navy/70">Kress Hammen</span>
        <span className="block font-serif text-lg tracking-tight text-navy group-hover:text-navy-deep sm:text-xl">Statehouse Briefings</span>
      </span>
    </Link>
  );
}
