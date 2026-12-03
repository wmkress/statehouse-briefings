import type { AppConfig } from "../config.js";

export type TtsRequest = {
  text: string;
  voice: string;
  model: string;
};

export type TtsAudio = {
  audio: Buffer;
  contentType: string;
};

export interface TtsProvider {
  readonly id: string;
  synthesize(request: TtsRequest): Promise<TtsAudio>;
}

export function narrationChunks(text: string, size = 3500): { chunks: string[]; truncated: boolean } {
  const clean = text.replace(/\s+/g, " ").trim();
  const maxChunks = 8;
  const chunks: string[] = [];
  let rest = clean;
  let truncated = false;
  while (rest.length > size) {
    if (chunks.length === maxChunks - 1) {
      truncated = true;
      break;
    }
    let cut = rest.lastIndexOf(" ", size);
    if (cut < size * 0.5) cut = size;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest && chunks.length < maxChunks) {
    if (rest.length > size) {
      chunks.push(rest.slice(0, size).trim());
      truncated = true;
    } else {
      chunks.push(rest);
    }
  } else if (rest) {
    truncated = true;
  }
  if (truncated && chunks.length > 0) {
    chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} The written briefing continues past this narration.`;
  }
  return { chunks: chunks.filter(Boolean), truncated };
}

export class OpenAiTtsProvider implements TtsProvider {
  readonly id = "openai";

  constructor(private readonly apiKey: string) {}

  async synthesize(request: TtsRequest): Promise<TtsAudio> {
    const { chunks } = narrationChunks(request.text);
    if (chunks.length === 0) throw new Error("There is no text to narrate.");
    const parts: Buffer[] = [];
    for (const chunk of chunks) {
      const response = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: request.model,
          voice: request.voice,
          input: chunk,
          response_format: "mp3",
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Speech synthesis returned ${response.status}: ${detail.slice(0, 240)}`);
      }
      parts.push(Buffer.from(await response.arrayBuffer()));
    }
    return { audio: Buffer.concat(parts), contentType: "audio/mpeg" };
  }
}

export function createTtsProvider(config: AppConfig): TtsProvider {
  if (!config.openaiApiKey) {
    return {
      id: "openai",
      async synthesize() {
        throw new Error("OPENAI_API_KEY is not set, so narration cannot be generated.");
      },
    };
  }
  return new OpenAiTtsProvider(config.openaiApiKey);
}

export function summaryNarration(input: { title: string; body: string; bullets: string[] }): string {
  return [input.title, input.body, ...input.bullets].join(". ").replace(/\s+/g, " ").trim();
}

export function fullNarration(input: { title: string; plain: string }): string {
  return `${input.title}. ${input.plain}`.replace(/\s+/g, " ").trim();
}
