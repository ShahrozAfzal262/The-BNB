import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { requireAuth } from "../middleware/authMiddleware.js";
import Listing from "../models/Listing.js";
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isAdminUser } from "../utils/admin.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/me",
  asyncHandler(async (req, res) => {
    const [listings, bookings, savedStays] = await Promise.all([
      Listing.countDocuments({ host: req.user._id }),
      Booking.countDocuments({ guest: req.user._id, status: { $in: ["pending", "confirmed"] } }),
      User.findById(req.user._id).select("favorites").lean(),
    ]);
    res.json({
      user: { id: req.user._id, name: req.user.name, email: req.user.email, bio: req.user.bio || "", isAdmin: isAdminUser(req.user) },
      stats: { listings, bookings, favorites: savedStays.favorites.length },
    });
  }),
);

router.patch(
  "/me",
  asyncHandler(async (req, res) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const bio = typeof req.body.bio === "string" ? req.body.bio.trim() : "";
    if (!name || name.length > 80 || bio.length > 500) {
      return res.status(400).json({ message: "Enter your name (up to 80 characters) and a bio of up to 500 characters" });
    }
    req.user.name = name;
    req.user.bio = bio;
    await req.user.save();
    return res.json({ user: { id: req.user._id, name, email: req.user.email, bio, isAdmin: isAdminUser(req.user) } });
  }),
);

const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many attempts. Please try again later." },
});

router.put(
  "/me/password",
  passwordLimiter,
  asyncHandler(async (req, res) => {
    const current = typeof req.body.currentPassword === "string" ? req.body.currentPassword : "";
    const next = typeof req.body.newPassword === "string" ? req.body.newPassword : "";
    if (next.length < 8 || next.length > 72) {
      return res.status(400).json({ message: "The new password must be between 8 and 72 characters" });
    }
    const account = await User.findById(req.user._id).select("+passwordHash");
    if (!(await bcrypt.compare(current, account.passwordHash))) {
      return res.status(400).json({ message: "Your current password is not correct" });
    }
    account.passwordHash = await bcrypt.hash(next, 12);
    await account.save();
    return res.json({ message: "Password updated" });
  }),
);

router.get(
  "/me/listings",
  asyncHandler(async (req, res) => {
    const listings = await Listing.find({ host: req.user._id }).sort({ createdAt: -1 });
    res.json({ listings });
  }),
);

router.get(
  "/me/favorites",
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).populate({
      path: "favorites",
      populate: { path: "host", select: "name" },
    });
    res.json({ listings: user.favorites });
  }),
);

router.put(
  "/me/favorites/:listingId",
  asyncHandler(async (req, res) => {
    const { listingId } = req.params;
    if (!mongoose.isValidObjectId(listingId)) {
      return res.status(400).json({ message: "Invalid listing identifier" });
    }
    const listingExists = await Listing.exists({ _id: listingId });
    if (!listingExists) return res.status(404).json({ message: "Stay not found" });

    const alreadySaved = req.user.favorites.some((id) => id.toString() === listingId);
    if (alreadySaved) {
      await User.updateOne({ _id: req.user._id }, { $pull: { favorites: listingId } });
    } else {
      await User.updateOne({ _id: req.user._id }, { $addToSet: { favorites: listingId } });
    }
    return res.json({ saved: !alreadySaved });
  }),
);

export default router;
