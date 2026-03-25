import mongoose, { Schema } from "mongoose";

export interface CrawlLockDoc extends mongoose.Document {
  _id: string;
  uid: string;
  expiresAt: Date;
}

const CrawlLockSchema = new Schema<CrawlLockDoc>(
  {
    _id: { type: String, required: true },
    uid: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: true }
  },
  { versionKey: false }
);

CrawlLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const CrawlLock = mongoose.model<CrawlLockDoc>("CrawlLock", CrawlLockSchema);
