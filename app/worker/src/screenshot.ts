import { chromium, Page } from "playwright";
import { CrawlError } from "./errors";

const VIEWPORT = { width: 1440, height: 900 };
const USER_AGENT = "MiniCrawler/1.0";

async function gotoWithFallback(page: Page, url: string) {
  try {
    return await page.goto(url, { waitUntil: "networkidle", timeout: 10_000 });
  } catch {
    return await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
  }
}

export async function captureScreenshot(url: string): Promise<{
  buffer: Buffer;
  finalUrl: string;
  viewport: { width: number; height: number };
  userAgent: string;
}> {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: VIEWPORT, userAgent: USER_AGENT });

  try {
    const response = await gotoWithFallback(page, url);
    if (response) {
      const status = response.status();
      const headers = response.headers();
      const authHeader = headers["www-authenticate"];
      if (status === 401 && authHeader && authHeader.toLowerCase().includes("basic")) {
        throw new CrawlError("Autenticazione richiesta", { code: "auth", retryable: false });
      }
    }

    const buffer = await page.screenshot({ fullPage: true, type: "jpeg", quality: 50 });
    return {
      buffer,
      finalUrl: page.url(),
      viewport: VIEWPORT,
      userAgent: USER_AGENT
    };
  } finally {
    await page.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}
