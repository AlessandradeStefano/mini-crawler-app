export class CrawlError extends Error {
  public readonly code?: string;
  public readonly retryable: boolean;

  constructor(message: string, options: { code?: string; retryable: boolean }) {
    super(message);
    this.code = options.code;
    this.retryable = options.retryable;
  }
}

export function toCrawlError(err: unknown): CrawlError {
  if (err instanceof CrawlError) {
    return err;
  }

  const message = err instanceof Error ? err.message : String(err);

  if (/robots/i.test(message)) {
    return new CrawlError("Bloccato da robots.txt", { code: "robots", retryable: false });
  }

  if (/auth/i.test(message) || /401/.test(message)) {
    return new CrawlError("Autenticazione richiesta", { code: "auth", retryable: false });
  }

  if (/TLS|SSL|CERT|certificate/i.test(message)) {
    return new CrawlError("Errore TLS/SSL", { code: "tls", retryable: false });
  }

  if (/timeout/i.test(message)) {
    return new CrawlError("Timeout durante il crawl", { code: "timeout", retryable: true });
  }

  return new CrawlError(message || "Errore sconosciuto", { retryable: true });
}
