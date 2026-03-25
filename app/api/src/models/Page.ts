import mongoose, { Schema } from "mongoose";

export type PageStatus = "pending" | "done" | "error";

export interface PageDoc extends mongoose.Document {
  uid: string;
  url: string;
  status: PageStatus;
  description?: string;
  image?: Buffer;
  errorMessage?: string;
  tookMs?: number;
  meta?: {
    viewport?: { width: number; height: number };
    userAgent?: string;
    finalUrl?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const PageSchema = new Schema<PageDoc>(
  {
    uid: { type: String, required: true, unique: true, index: true },
    url: { type: String, required: true, index: true },
    status: { type: String, required: true, enum: ["pending", "done", "error"], index: true },
    description: { type: String },
    image: { type: Buffer },
    errorMessage: { type: String },
    tookMs: { type: Number },
    meta: {
      viewport: {
        width: Number,
        height: Number
      },
      userAgent: String,
      finalUrl: String
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

PageSchema.index({ url: 1, status: 1, createdAt: -1 });

export const Page = mongoose.model<PageDoc>("Page", PageSchema);
