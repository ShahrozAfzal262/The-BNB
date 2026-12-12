import { Router } from "express";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Listing from "../models/Listing.js";
import Review from "../models/Review.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { bookingId } = req.body;
    const rating = Number(req.body.rating);
    const comment = typeof req.body.comment === "string" ? req.body.comment.trim() : "";

    if (!mongoose.isValidObjectId(bookingId)) return res.status(400).json({ message: "Invalid booking identifier" });
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment || comment.length > 1500) {
      return res.status(400).json({ message: "Choose 1 to 5 stars and write a short review (up to 1500 characters)" });
    }

    const booking = await Booking.findOne({ _id: bookingId, guest: req.user._id });
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    if (booking.status !== "confirmed" || booking.checkOut > new Date()) {
      return res.status(400).json({ message: "You can review a stay after your confirmed trip has ended" });
    }

    let review;
    try {
      review = await Review.create({ listing: booking.listing, guest: req.user._id, booking: booking._id, rating, comment });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: "You have already reviewed this trip" });
      throw error;
    }

    // Fold the new score into the running average in a single atomic update.
    const count = { $ifNull: ["$reviews", 0] };
    await Listing.updateOne({ _id: booking.listing }, [
      {
        $set: {
          rating: {
            $round: [
              { $divide: [{ $add: [{ $multiply: [{ $ifNull: ["$rating", 0] }, count] }, rating] }, { $add: [count, 1] }] },
              4,
            ],
          },
          reviews: { $add: [count, 1] },
        },
      },
    ]);
    return res.status(201).json({ review });
  }),
);

export default router;
