import crypto from "node:crypto";
import express, { Router } from "express";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { requireAdmin, requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  clientOrigin,
  easypaisaCharge,
  easypaisaStatus,
  enabledProviders,
  isJazzCashReply,
  jazzCashForm,
  rupeeRate,
  stripe,
  stripeEvent,
} from "../utils/gateways.js";

const router = Router();
const fail = (status, message) => Object.assign(new Error(message), { status });

const payLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user._id.toString(),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many payment attempts. Please try again later." },
});

// The only place where a booking becomes paid. Safe to call twice for the same payment.
async function settle(payment) {
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["created", "failed"] } },
    { status: "paid", paidAt: new Date() },
    { new: true },
  );
  if (!claimed) return;
  const booking = await Booking.findOneAndUpdate(
    { _id: payment.booking, status: "confirmed", paymentStatus: { $ne: "paid" } },
    { paymentStatus: "paid" },
  );
  if (!booking) {
    await Payment.updateOne({ _id: payment._id }, { status: "refund_due" });
    await Booking.updateOne({ _id: payment.booking, status: "cancelled" }, { paymentStatus: "refund_due" });
  }
}

const setFailed = (payment) => Payment.updateOne({ _id: payment._id, status: "created" }, { status: "failed" });

async function settleStripe(session) {
  const payment = await Payment.findOne({ provider: "stripe", providerId: session.id });
  if (payment && session.payment_status === "paid") await settle(payment);
  return payment;
}

async function payableBooking(req) {
  const { bookingId } = req.body;
  const booking = mongoose.isValidObjectId(bookingId)
    ? await Booking.findOne({ _id: bookingId, guest: req.user._id }).populate("listing", "title")
    : null;
  if (!booking) throw fail(404, "Booking not found");
  if (booking.paymentStatus === "paid") throw fail(409, "This booking is already paid");
  if (booking.status !== "confirmed") throw fail(400, "You can pay once the host has confirmed your booking");
  if (booking.totalPrice <= 0) throw fail(400, "There is nothing to pay for this booking");
  return booking;
}

function createPayment(booking, provider) {
  const rupees = provider !== "stripe";
  return Payment.create({
    booking: booking._id,
    guest: booking.guest,
    provider,
    // Letters and digits only, at most 20 characters (JazzCash limit)
    reference: `T${crypto.randomBytes(9).toString("hex")}`,
    amount: rupees ? Math.ceil(booking.totalPrice * rupeeRate()) : booking.totalPrice,
    currency: rupees ? "PKR" : "USD",
  });
}

const needs = (provider) => (_req, _res, next) =>
  next(enabledProviders()[provider] ? undefined : fail(503, "This payment method is not set up yet"));

router.get("/methods", (_req, res) => res.json({ methods: enabledProviders(), rupeeRate: rupeeRate() }));

/* ---------- Card ---------- */
router.post(
  "/stripe",
  requireAuth,
  needs("stripe"),
  payLimiter,
  asyncHandler(async (req, res) => {
    const booking = await payableBooking(req);

    // Go back to a page that is still open instead of creating a second charge
    const earlier = await Payment.findOne({ booking: booking._id, provider: "stripe", status: "created" }).sort({ createdAt: -1 });
    if (earlier?.providerId) {
      const session = await stripe().checkout.sessions.retrieve(earlier.providerId);
      if (session.payment_status === "paid") {
        await settle(earlier);
        throw fail(409, "This booking is already paid");
      }
      if (session.status === "open") return res.json({ url: session.url });
    }

    const payment = await createPayment(booking, "stripe");
    const session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        payment_method_types: ["card"],
        client_reference_id: payment.reference,
        customer_email: req.user.email,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: Math.round(payment.amount * 100),
              product_data: { name: booking.listing?.title || "Stay booking" },
            },
          },
        ],
        success_url: `${clientOrigin()}/trips?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: `${clientOrigin()}/trips?payment=cancelled`,
      },
      { idempotencyKey: payment.reference },
    );
    payment.providerId = session.id;
    await payment.save();
    return res.json({ url: session.url });
  }),
);

// The guest is back from the card page. Ask Stripe, never trust the address bar.
router.post(
  "/stripe/confirm",
  requireAuth,
  needs("stripe"),
  asyncHandler(async (req, res) => {
    const id = typeof req.body.sessionId === "string" ? req.body.sessionId : "";
    const payment = id && (await Payment.findOne({ provider: "stripe", providerId: id, guest: req.user._id }));
    if (!payment) throw fail(404, "Payment not found");
    await settleStripe(await stripe().checkout.sessions.retrieve(id));
    const { status } = await Payment.findById(payment._id);
    return res.json({ status });
  }),
);

// Mounted in server.js before the JSON parser, because the signature covers the raw body
export const stripeWebhook = [
  express.raw({ type: "application/json", limit: "1mb" }),
  asyncHandler(async (req, res) => {
    if (!enabledProviders().stripe || !process.env.STRIPE_WEBHOOK_SECRET) throw fail(503, "Webhook is not set up");
    let event;
    try {
      event = stripeEvent(req.body, req.headers["stripe-signature"]);
    } catch {
      throw fail(400, "Invalid signature");
    }
    if (event.type === "checkout.session.completed") await settleStripe(event.data.object);
    return res.json({ received: true });
  }),
];

/* ---------- JazzCash ---------- */
router.post(
  "/jazzcash",
  requireAuth,
  needs("jazzcash"),
  payLimiter,
  asyncHandler(async (req, res) => {
    const payment = await createPayment(await payableBooking(req), "jazzcash");
    res.json(jazzCashForm(payment));
  }),
);

// JazzCash sends the guest's browser back here with a signed form
router.post(
  "/jazzcash/return",
  express.urlencoded({ extended: false }),
  asyncHandler(async (req, res) => {
    let result = "failed";
    if (isJazzCashReply(req.body)) {
      const payment = await Payment.findOne({ provider: "jazzcash", reference: String(req.body.pp_TxnRefNo) });
      const code = req.body.pp_ResponseCode;
      if (payment && Number(req.body.pp_Amount) === Math.round(payment.amount * 100)) {
        if (code === "000") {
          await settle(payment);
          result = "success";
        } else if (code === "124" || code === "157") {
          result = "pending";
        } else {
          await setFailed(payment);
        }
      }
    }
    res.redirect(303, `${clientOrigin()}/trips?payment=${result}`);
  }),
);

/* ---------- Easypaisa ---------- */
async function refreshEasypaisa(payment) {
  const status = await easypaisaStatus(payment);
  if (status === "paid") await settle(payment);
  if (status === "failed") await setFailed(payment);
  return status;
}

router.post(
  "/easypaisa",
  requireAuth,
  needs("easypaisa"),
  payLimiter,
  asyncHandler(async (req, res) => {
    const mobile = String(req.body.mobile || "").replace(/[\s-]/g, "").replace(/^(\+92|0092)/, "0");
    if (!/^03\d{9}$/.test(mobile)) throw fail(400, "Enter an Easypaisa number like 03451234567");
    const booking = await payableBooking(req);

    // An earlier request may still be waiting on the guest's phone
    const recent = await Payment.findOne({
      booking: booking._id,
      provider: "easypaisa",
      status: "created",
      createdAt: { $gt: new Date(Date.now() - 10 * 60 * 1000) },
    }).sort({ createdAt: -1 });
    if (recent) {
      const status = await refreshEasypaisa(recent);
      if (status !== "failed") return res.json({ status });
    }

    const payment = await createPayment(booking, "easypaisa");
    let approved = false;
    try {
      approved = (await easypaisaCharge(payment, mobile, req.user.email)).responseCode === "0000";
    } catch (error) {
      console.error("Easypaisa request failed:", error.message);
    }
    if (approved) {
      await settle(payment);
      return res.json({ status: "paid" });
    }
    return res.json({ status: await refreshEasypaisa(payment) });
  }),
);

/* ---------- Refunds: sent by hand in the gateway's own portal, then ticked off here ---------- */
router.patch(
  "/:id/refunded",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw fail(400, "Invalid payment identifier");
    const payment = await Payment.findOneAndUpdate({ _id: req.params.id, status: "refund_due" }, { status: "refunded" });
    if (!payment) throw fail(404, "No refund is due for this payment");
    await Booking.updateOne({ _id: payment.booking, paymentStatus: "refund_due" }, { paymentStatus: "refunded" });
    return res.json({ status: "refunded" });
  }),
);

export default router;
