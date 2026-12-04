import sanitizeHtml from "sanitize-html";

const TIMESTAMP = /\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]/g;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function recordingHref(url: string, seconds: number): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const host = parsed.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = parsed.pathname.split("/").filter(Boolean)[0];
    if (id) {
      const watch = new URL("https://www.youtube.com/watch");
      watch.searchParams.set("v", id);
      watch.searchParams.set("t", String(seconds));
      return watch.toString();
    }
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    parsed.searchParams.set("t", String(seconds));
    return parsed.toString();
  }
  parsed.hash = `t=${seconds}`;
  return parsed.toString();
}

function timestampSeconds(hoursOrMinutes: string, minutesOrSeconds: string, seconds: string | undefined): number | null {
  const first = Number(hoursOrMinutes);
  const second = Number(minutesOrSeconds);
  if (seconds === undefined) {
    if (second >= 60) return null;
    return first * 60 + second;
  }
  const third = Number(seconds);
  if (second >= 60 || third >= 60) return null;
  return first * 3600 + second * 60 + third;
}

export function linkTimestamps(html: string, recordingUrl: string | null): string {
  if (!recordingUrl) return html;
  return html
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (part.startsWith("<")) return part;
      return part.replace(TIMESTAMP, (match, a: string, b: string, c: string | undefined) => {
        const seconds = timestampSeconds(a, b, c);
        if (seconds === null) return match;
        const href = escapeHtml(recordingHref(recordingUrl, seconds));
        return `<a class="timestamp" href="${href}">${match}</a>`;
      });
    })
    .join("");
}

export function sanitizeBriefingHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "p",
      "br",
      "h2",
      "h3",
      "h4",
      "ul",
      "ol",
      "li",
      "strong",
      "em",
      "a",
      "blockquote",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "hr",
    ],
    allowedAttributes: {
      a: ["href"],
      th: ["colspan", "rowspan"],
      td: ["colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          href: attribs.href ?? "",
          rel: "noopener noreferrer",
          target: "_blank",
        },
      }),
    },
  });
}

export function prepareBriefingHtml(html: string, recordingUrl: string | null): string {
  return linkTimestamps(sanitizeBriefingHtml(html), recordingUrl);
}

export function toPlainText(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
