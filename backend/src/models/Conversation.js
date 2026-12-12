import mongoose from "mongoose";

// One thread per guest and listing.
const conversationSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    host: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    lastMessage: { type: String, maxlength: 2000 },
    lastMessageAt: { type: Date },
    guestUnread: { type: Number, default: 0 },
    hostUnread: { type: Number, default: 0 },
  },
  { timestamps: true },
);

conversationSchema.index({ listing: 1, guest: 1 }, { unique: true });
conversationSchema.index({ guest: 1, lastMessageAt: -1 });
conversationSchema.index({ host: 1, lastMessageAt: -1 });

export default mongoose.model("Conversation", conversationSchema);
