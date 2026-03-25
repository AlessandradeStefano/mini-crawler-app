import { CrawlError } from "./errors";

export async function assertRobotsAllowed(targetUrl: string): Promise<void> {
  const url = new URL(targetUrl);
  const robotsUrl = `${url.origin}/robots.txt`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(robotsUrl, { signal: controller.signal });
    if (res.status === 404) {
      return;
    }
    if (!res.ok) {
      return;
    }

    const text = await res.text();
    const lines = text.split(/\r?\n/);

    let appliesToAll = false;
    for (const rawLine of lines) {
      const line = rawLine.split("#")[0].trim();
      if (!line) continue;
      const [keyRaw, ...rest] = line.split(":");
      const key = keyRaw.trim().toLowerCase();
      const value = rest.join(":").trim();

      if (key === "user-agent") {
        appliesToAll = value === "*";
        continue;
      }

      if (key === "disallow" && appliesToAll) {
        if (value === "/") {
          throw new CrawlError("Bloccato da robots.txt", { code: "robots", retryable: false });
        }
      }
    }
  } catch (err) {
    if (err instanceof CrawlError) {
      throw err;
    }
    return;
  } finally {
    clearTimeout(timeout);
  }
}
