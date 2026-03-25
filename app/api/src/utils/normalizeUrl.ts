import { domainToASCII } from "url";

export class UrlValidationError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function normalizeUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new UrlValidationError("invalid_url", "URL non valida");
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") {
    throw new UrlValidationError("unsupported_protocol", "Sono supportati solo http e https");
  }

  parsed.hash = "";
  parsed.hostname = domainToASCII(parsed.hostname);

  if ((parsed.protocol === "http:" && parsed.port === "80") || (parsed.protocol === "https:" && parsed.port === "443")) {
    parsed.port = "";
  }

  return parsed.toString();
}
