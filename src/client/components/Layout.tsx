import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { usePlayer } from "../player";
import { InquiryForm } from "./InquiryForm";
import { Wordmark } from "./Wordmark";

export function Layout() {
  const { user, logout } = useAuth();
  const { track } = usePlayer();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const location = useLocation();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className={`flex min-h-screen flex-col ${track ? "pb-36" : ""}`}>
      <a className="skip-link" href="#content">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-rule/80 bg-cream/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-page flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
          <Wordmark />
          <nav className="flex items-center justify-end gap-1 sm:gap-4" aria-label="Primary">
            <button type="button" className="min-h-11 whitespace-nowrap px-2 text-sm text-navy underline decoration-gold decoration-1 underline-offset-4" onClick={() => setOpen(true)}>
              <span className="sm:hidden">Inquire</span>
              <span className="hidden sm:inline">Inquire about access</span>
            </button>
            {user?.role === "admin" ? (
              <Link to="/admin" className="inline-flex min-h-11 items-center whitespace-nowrap px-2 text-sm text-navy">Desk</Link>
            ) : null}
            {user ? (
              <button type="button" className="min-h-11 whitespace-nowrap px-2 text-sm text-navy/80" onClick={() => void logout()}>
                Sign out
              </button>
            ) : (
              <Link to="/login" className="inline-flex min-h-11 items-center whitespace-nowrap px-2 text-sm text-navy">Sign in</Link>
            )}
          </nav>
        </div>
      </header>
      <main id="content" className="flex-1">
        <Outlet />
      </main>
      <footer className="mt-16 bg-navy-deep text-cream">
        <div className="mx-auto grid max-w-page gap-10 px-4 py-14 sm:px-6 md:grid-cols-3">
          <div>
            <p className="font-serif text-2xl text-gold">Kress Hammen</p>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-cream/80">
              A government affairs firm in Annapolis. Statehouse Briefings is its weekly record of hearings and agency meetings.
            </p>
          </div>
          <div>
            <h2 className="text-sm uppercase tracking-[0.18em] text-gold">Office</h2>
            <address className="mt-3 text-sm not-italic leading-relaxed text-cream/80">
              204 Duke of Gloucester Street<br />
              Annapolis, Maryland 21401<br />
              <a className="text-cream underline-offset-4 hover:underline" href="tel:4103758548">410.375.8548</a><br />
              <a className="text-cream underline-offset-4 hover:underline" href="mailto:bill@kresshammen.com">bill@kresshammen.com</a>
            </address>
          </div>
          <div>
            <h2 className="text-sm uppercase tracking-[0.18em] text-gold">The library</h2>
            <ul className="mt-3 space-y-2 text-sm text-cream/80">
              <li><Link className="hover:text-cream" to="/">This week</Link></li>
              <li><Link className="hover:text-cream" to="/inquire">Inquire about access</Link></li>
              <li><a className="hover:text-cream" href="https://kresshammen.com">kresshammen.com</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-page flex-col gap-2 px-4 py-6 text-xs leading-relaxed text-cream/55 sm:px-6 md:flex-row md:justify-between">
            <p>© {new Date().getFullYear()} Kress Hammen Government Affairs.</p>
            <p>
              Photograph: “Maryland State House located in Annapolis, Maryland,” Carol M. Highsmith, Library of Congress. Public domain.{" "}
              <a className="underline-offset-2 hover:underline" href="https://www.loc.gov/item/2011631168/">loc.gov/item/2011631168</a>
            </p>
          </div>
        </div>
      </footer>
      <dialog
        ref={dialogRef}
        className="sheet"
        aria-labelledby="inquire-title"
        onClose={() => setOpen(false)}
      >
        <div className="max-h-[90vh] overflow-y-auto px-6 py-7 sm:px-8">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-navy/60">Kress Hammen</p>
              <h2 id="inquire-title" className="mt-2 font-serif text-3xl text-navy">Inquire about access</h2>
            </div>
            <button type="button" className="min-h-11 px-2 text-sm text-navy" onClick={() => setOpen(false)}>Close</button>
          </div>
          <InquiryForm idPrefix="dialog" />
        </div>
      </dialog>
    </div>
  );
}
