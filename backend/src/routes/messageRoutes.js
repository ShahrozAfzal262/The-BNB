import { Router } from "express";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import Booking from "../models/Booking.js";
import Conversation from "../models/Conversation.js";
import Listing from "../models/Listing.js";
import Message from "../models/Message.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
router.use(requireAuth);

const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user._id.toString(),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "You are sending messages too quickly. Please wait a moment." },
});

const people = [
  { path: "listing", select: "title image location" },
  { path: "guest", select: "name" },
  { path: "host", select: "name" },
];

// Only the two people in a thread can open it.
function findMine(id, userId) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Conversation.findOne({ _id: id, $or: [{ guest: userId }, { host: userId }] });
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const conversations = await Conversation.find({
      $or: [{ guest: req.user._id }, { host: req.user._id }],
      lastMessageAt: { $exists: true },
    })
      .populate(people)
      .sort({ lastMessageAt: -1 })
      .limit(100);
    res.json({ conversations });
  }),
);

router.get(
  "/unread",
  asyncHandler(async (req, res) => {
    const [asGuest, asHost] = await Promise.all([
      Conversation.countDocuments({ guest: req.user._id, guestUnread: { $gt: 0 } }),
      Conversation.countDocuments({ host: req.user._id, hostUnread: { $gt: 0 } }),
    ]);
    res.json({ unread: asGuest + asHost });
  }),
);

// Guests start from a listing; a host can start from one of their reservations.
router.post(
  "/start",
  asyncHandler(async (req, res) => {
    const { listingId, bookingId } = req.body;
    let listing;
    let guest = req.user._id;

    if (bookingId) {
      const booking = mongoose.isValidObjectId(bookingId) ? await Booking.findById(bookingId) : null;
      listing = booking && (await Listing.findById(booking.listing));
      if (!listing || !(booking.guest.equals(req.user._id) || listing.host.equals(req.user._id))) {
        return res.status(404).json({ message: "Booking not found" });
      }
      guest = booking.guest;
    } else {
      listing = mongoose.isValidObjectId(listingId) ? await Listing.findById(listingId) : null;
      if (!listing) return res.status(404).json({ message: "Stay not found" });
    }
    if (listing.host.equals(guest)) return res.status(400).json({ message: "This is your own listing" });

    const conversation = await Conversation.findOneAndUpdate(
      { listing: listing._id, guest },
      { $setOnInsert: { host: listing.host } },
      { upsert: true, new: true },
    );
    return res.json({ id: conversation._id });
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const conversation = await findMine(req.params.id, req.user._id);
    if (!conversation) return res.status(404).json({ message: "Conversation not found" });

    const messages = await Message.find({ conversation: conversation._id }).sort({ createdAt: -1 }).limit(200);
    const unreadField = conversation.guest.equals(req.user._id) ? "guestUnread" : "hostUnread";
    if (conversation[unreadField]) {
      await Conversation.updateOne({ _id: conversation._id }, { $set: { [unreadField]: 0 } });
      conversation[unreadField] = 0;
    }
    await conversation.populate(people);
    return res.json({ conversation, messages: messages.reverse() });
  }),
);

router.post(
  "/:id",
  sendLimiter,
  asyncHandler(async (req, res) => {
    const text = typeof req.body.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 2000) {
      return res.status(400).json({ message: "Write a message of up to 2000 characters" });
    }
    const conversation = await findMine(req.params.id, req.user._id);
    if (!conversation) return res.status(404).json({ message: "Conversation not found" });

    const message = await Message.create({ conversation: conversation._id, sender: req.user._id, text });
    const otherUnread = conversation.guest.equals(req.user._id) ? "hostUnread" : "guestUnread";
    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { lastMessage: text, lastMessageAt: message.createdAt }, $inc: { [otherUnread]: 1 } },
    );
    return res.status(201).json({ message });
  }),
);

export default router;
