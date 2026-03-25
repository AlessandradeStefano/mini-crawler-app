import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";
import { ulid } from "ulid";
import { requestId } from "./middleware/requestId";
import { connectRabbit, publishCrawlRequest } from "./rabbit";
import { normalizeUrl, UrlValidationError } from "./utils/normalizeUrl";
import { Page } from "./models/Page";
import { CrawlLock, CrawlLockDoc } from "./models/CrawlLock";

const PORT = Number(process.env.PORT || 8080);
const MONGO_URI = process.env.MONGO_URI || "mongodb://mongo:27017/mini-crawler";
const RABBIT_URL = process.env.RABBIT_URL || "amqp://rabbit:5672";

async function start() {
  const app = express();

  app.use(express.json({ limit: "1mb" }));
  app.use(requestId);

  app.use((req, res, next) => {
    const startTime = Date.now();
    res.on("finish", () => {
      const duration = Date.now() - startTime;
      const id = req.requestId || "-";
      console.log(`[${id}] ${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
    });
    next();
  });

  app.use(
    "/crawl",
    rateLimit({
      windowMs: 60_000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false
    })
  );

  await mongoose.connect(MONGO_URI);
  const rabbit = await connectRabbit(RABBIT_URL);

  app.get("/healthz", async (_req, res) => {
    const mongoOk = mongoose.connection.readyState === 1;
    let rabbitOk = false;
    try {
      await rabbit.channel.checkQueue("crawl.requests");
      rabbitOk = true;
    } catch {
      rabbitOk = false;
    }

    const ok = mongoOk && rabbitOk;
    res.status(ok ? 200 : 503).json({ ok, mongo: mongoOk, rabbit: rabbitOk });
  });

  app.post("/crawl", async (req, res) => {
    const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!rawUrl) {
      res.status(400).json({ error: "url richiesta" });
      return;
    }

    let normalized: string;
    try {
      normalized = normalizeUrl(rawUrl);
    } catch (err) {
      if (err instanceof UrlValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: "url non valida" });
      return;
    }

    const now = new Date();
    const uid = ulid();
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);

    let lock: mongoose.HydratedDocument<CrawlLockDoc> | null = await CrawlLock.findOneAndUpdate(
      { _id: normalized, $or: [{ expiresAt: { $lt: now } }, { expiresAt: { $exists: false } }] },
      { $set: { uid, expiresAt } },
      { new: true, upsert: true }
    );

    if (!lock) {
      lock = await CrawlLock.findById(normalized);
    }

    if (!lock) {
      res.status(500).json({ error: "impossibile creare il job" });
      return;
    }

    const isNew = lock.uid === uid;
    if (isNew) {
      await Page.create({ uid: lock.uid, url: normalized, status: "pending" });
      publishCrawlRequest(rabbit.channel, { uid: lock.uid, url: normalized });
    }

    res.json({ uid: lock.uid });
  });

  app.get("/crawl/:uid", async (req, res) => {
    const { uid } = req.params;
    const page = await Page.findOne({ uid });

    if (!page) {
      res.status(404).json({ error: "not found" });
      return;
    }

    if (page.status === "pending") {
      res.json({ uid, status: "pending" });
      return;
    }

    if (page.status === "error") {
      res.json({ uid, status: "error", errorMessage: page.errorMessage || "Errore sconosciuto" });
      return;
    }

    const image = page.image ? `data:image/jpeg;base64,${page.image.toString("base64")}` : null;

    res.json({
      uid,
      status: "done",
      result: {
        url: page.url,
        image,
        description: page.description || "",
        tookMs: page.tookMs || null
      }
    });
  });

  const publicDir = path.join(__dirname, "..", "public");
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir));
    const indexPath = path.join(publicDir, "index.html");
    app.get("*", (req, res) => {
      if (req.method !== "GET") {
        res.status(404).end();
        return;
      }
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
        return;
      }
      res.status(404).end();
    });
  }

  const server = app.listen(PORT, () => {
    console.log(`API listening on ${PORT}`);
  });

  const shutdown = async () => {
    server.close();
    await mongoose.disconnect();
    await rabbit.connection.close();
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
