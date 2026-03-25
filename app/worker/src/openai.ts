import { CrawlError } from "./errors";

const DEFAULT_MODEL = "gpt-4.1-mini";
const PROMPT =
  "Fornisci una descrizione dettagliata di UI e UX. Descrivi tipografia, colori, layout, componenti UI e CTA. Non descrivere il contenuto testuale o semantico della pagina.";

function extractOutputText(payload: any): string | null {
  if (payload && typeof payload.output_text === "string") {
    return payload.output_text;
  }
  if (Array.isArray(payload?.output)) {
    const parts: string[] = [];
    for (const item of payload.output) {
      if (!item || !Array.isArray(item.content)) continue;
      for (const content of item.content) {
        if (!content) continue;
        if (content.type === "output_text" && typeof content.text === "string") {
          parts.push(content.text);
        }
        if (content.type === "text" && typeof content.text === "string") {
          parts.push(content.text);
        }
      }
    }
    const joined = parts.join("\n").trim();
    if (joined) return joined;
  }
  return null;
}

export async function describeImage(buffer: Buffer): Promise<string> {
  if (process.env.OPENAI_MOCK === "1") {
    return "Mocked description: layout con card centrale, palette neutra, CTA evidente, tipografia sans-serif.";
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new CrawlError("OPENAI_API_KEY mancante", { code: "openai_key", retryable: false });
  }

  const model = process.env.OPENAI_MODEL || DEFAULT_MODEL;
  const imageBase64 = buffer.toString("base64");

  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: PROMPT },
            { type: "input_image", image_url: `data:image/jpeg;base64,${imageBase64}` }
          ]
        }
      ],
      max_output_tokens: 400
    })
  });

  const payload = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message = payload?.error?.message || `OpenAI error ${res.status}`;
    const retryable = res.status >= 500;
    throw new CrawlError(message, { code: "openai", retryable });
  }

  const text = extractOutputText(payload);
  if (!text) {
    throw new CrawlError("Risposta OpenAI vuota", { code: "openai_empty", retryable: true });
  }

  return text.trim();
}
