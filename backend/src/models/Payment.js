import mongoose from "mongoose";

// One row per payment attempt. Kept even if the booking is removed later.
const paymentSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    provider: { type: String, enum: ["stripe", "jazzcash", "easypaisa"], required: true },
    reference: { type: String, required: true, unique: true },
    providerId: { type: String },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true },
    // refund_due = money arrived, but the booking was cancelled or already paid
    status: { type: String, enum: ["created", "paid", "failed", "refund_due", "refunded"], default: "created" },
    paidAt: { type: Date },
  },
  { timestamps: true },
);

export default mongoose.model("Payment", paymentSchema);
