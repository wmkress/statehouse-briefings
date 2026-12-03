import { Link } from "react-router-dom";
import { usePageMeta } from "../meta";

export function NotFoundPage() {
  usePageMeta("Not found | Statehouse Briefings");
  return (
    <div className="mx-auto max-w-reading px-4 py-20 sm:px-6">
      <h1 className="font-serif text-4xl text-navy">That page is not in the library</h1>
      <Link to="/" className="mt-8 inline-flex min-h-11 items-center text-navy underline decoration-gold underline-offset-4">Back to this week</Link>
    </div>
  );
}
