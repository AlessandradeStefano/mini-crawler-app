import "dotenv/config";
import mongoose from "mongoose";
import { connectRabbit } from "./rabbit";
import { Page } from "./models/Page";
import { assertRobotsAllowed } from "./robots";
import { captureScreenshot } from "./screenshot";
import { describeImage } from "./openai";
import { CrawlError, toCrawlError } from "./errors";

const MONGO_URI = process.env.MONGO_URI || "mongodb://mongo:27017/mini-crawler";
const RABBIT_URL = process.env.RABBIT_URL || "amqp://rabbit:5672";
const MAX_RETRIES = 2;
const HARD_TIMEOUT_MS = 30_000;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: NodeJS.Timeout;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new CrawlError("Timeout durante il crawl", { code: "timeout", retryable: true }));
    }, ms);
  });

  const result = await Promise.race([promise, timeoutPromise]);
  clearTimeout(timeoutId!);
  return result as T;
}

async function processJob(uid: string, url: string) {
  const startedAt = Date.now();

  await assertRobotsAllowed(url);

  const { buffer, finalUrl, viewport, userAgent } = await captureScreenshot(url);
  const description = await describeImage(buffer);

  const tookMs = Date.now() - startedAt;

  await Page.findOneAndUpdate(
    { uid },
    {
      status: "done",
      url: finalUrl,
      description,
      image: buffer,
      tookMs,
      meta: { viewport, userAgent, finalUrl }
    },
    { upsert: true }
  );
}

async function start() {
  await mongoose.connect(MONGO_URI);
  const rabbit = await connectRabbit(RABBIT_URL);

  rabbit.channel.prefetch(1);

  rabbit.channel.consume("crawl.requests", async (msg) => {
    if (!msg) return;

    let payload: { uid?: string; url?: string } = {};
    try {
      payload = JSON.parse(msg.content.toString("utf-8"));
    } catch {
      rabbit.channel.ack(msg);
      return;
    }

    const uid = payload.uid;
    const url = payload.url;

    if (!uid || !url) {
      rabbit.channel.ack(msg);
      return;
    }

    const attemptsHeader = msg.properties.headers?.["x-attempts"];
    const attempts = typeof attemptsHeader === "number" ? attemptsHeader : Number(attemptsHeader || 0);

    try {
      await withTimeout(processJob(uid, url), HARD_TIMEOUT_MS);
      rabbit.channel.ack(msg);
    } catch (err) {
      const crawlError = toCrawlError(err);
      const shouldRetry = crawlError.retryable && attempts < MAX_RETRIES;

      if (shouldRetry) {
        rabbit.channel.publish("crawl", "crawl.requests", msg.content, {
          contentType: "application/json",
          persistent: true,
          headers: { "x-attempts": attempts + 1 }
        });
        rabbit.channel.ack(msg);
        return;
      }

      await Page.findOneAndUpdate(
        { uid },
        { status: "error", errorMessage: crawlError.message },
        { upsert: true }
      );

      rabbit.channel.nack(msg, false, false);
    }
  });

  const shutdown = async () => {
    await rabbit.connection.close();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
