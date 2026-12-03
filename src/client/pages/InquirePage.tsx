import { useSearchParams } from "react-router-dom";
import { usePageMeta } from "../meta";
import { InquiryForm } from "../components/InquiryForm";

export function InquirePage() {
  usePageMeta(
    "Inquire about access | Statehouse Briefings",
    "Request access to full Statehouse Briefings from Kress Hammen Government Affairs in Annapolis.",
  );
  const [params] = useSearchParams();
  const initialEmail = params.get("email") ?? "";
  return (
    <div className="mx-auto max-w-reading px-4 py-16 sm:px-6">
      <p className="text-xs uppercase tracking-[0.2em] text-navy/60">The firm</p>
      <h1 className="mt-3 font-serif text-4xl text-navy md:text-5xl">Inquire about access</h1>
      <p className="mt-4 leading-relaxed">
        Summaries are open to anyone. The full briefing, documents, and complete narration are for clients. Tell the firm what you follow in Annapolis.
      </p>
      <div className="mt-10">
        <InquiryForm idPrefix="page" initialEmail={initialEmail} />
      </div>
    </div>
  );
}
