import { useEffect } from "react";

export function usePageMeta(title: string, description?: string): void {
  useEffect(() => {
    document.title = title;
    if (!description) return;
    const element = document.querySelector('meta[name="description"]');
    if (element) element.setAttribute("content", description);
  }, [title, description]);
}
