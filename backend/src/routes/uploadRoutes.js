import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
const uploadDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../uploads");

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many uploads. Please try again later." },
});

// Trust the bytes, not the file name or the Content-Type header.
function imageExtension(data) {
  if (data.length < 12) return null;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

router.post(
  "/",
  uploadLimiter,
  requireAuth,
  express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "8mb" }),
  asyncHandler(async (req, res) => {
    const extension = Buffer.isBuffer(req.body) ? imageExtension(req.body) : null;
    if (!extension) return res.status(400).json({ message: "Upload a JPG, PNG or WebP photo (up to 8 MB)" });

    await mkdir(uploadDir, { recursive: true });
    const name = `${crypto.randomUUID()}.${extension}`;
    await writeFile(path.join(uploadDir, name), req.body);
    return res.status(201).json({ url: `/api/uploads/${name}` });
  }),
);

// The live site loads these photos from another address
router.use((_req, res, next) => {
  res.set("Cross-Origin-Resource-Policy", "cross-origin");
  next();
});
router.use(express.static(uploadDir, { index: false, maxAge: "30d", immutable: true }));

export default router;
