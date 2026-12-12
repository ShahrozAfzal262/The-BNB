import crypto from "node:crypto";
import Stripe from "stripe";

const env = (name) => (process.env[name] || "").trim();
const isLive = () => env("PAYMENTS_LIVE") === "true";

// Public address of this API. Only needed when it is not served from the same address as the site.
const apiUrl = () => env("API_PUBLIC_URL").replace(/\/+$/, "") || `${clientOrigin()}/api`;

export const clientOrigin = () => env("CLIENT_ORIGIN") || "http://localhost:5173";

// Site prices are in dollars, the Pakistani wallets charge rupees.
export function rupeeRate() {
  const rate = Number(env("PKR_PER_DOLLAR"));
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

// A method is offered only when all of its keys are in backend/.env
export function enabledProviders() {
  const has = (...names) => names.every((name) => env(name));
  return {
    stripe: has("STRIPE_SECRET_KEY"),
    jazzcash: has("JAZZCASH_MERCHANT_ID", "JAZZCASH_PASSWORD", "JAZZCASH_INTEGRITY_SALT") && Boolean(rupeeRate()),
    easypaisa:
      has("EASYPAISA_STORE_ID", "EASYPAISA_USERNAME", "EASYPAISA_PASSWORD", "EASYPAISA_ACCOUNT_NUMBER") &&
      Boolean(rupeeRate()),
  };
}

/* ---------- Stripe ---------- */
export const stripe = () => new Stripe(env("STRIPE_SECRET_KEY"), { httpClient: Stripe.createFetchHttpClient() });

export function stripeEvent(rawBody, signature) {
  return stripe().webhooks.constructEvent(rawBody, signature, env("STRIPE_WEBHOOK_SECRET"));
}

/* ---------- JazzCash (hosted page) ---------- */
export function jazzCashHash(fields) {
  const salt = env("JAZZCASH_INTEGRITY_SALT");
  const values = Object.keys(fields)
    .filter((key) => /^pp/i.test(key) && key !== "pp_SecureHash" && String(fields[key] ?? "") !== "")
    .sort()
    .map((key) => String(fields[key]));
  return crypto.createHmac("sha256", salt).update([salt, ...values].join("&"), "utf8").digest("hex").toUpperCase();
}

export function isJazzCashReply(fields) {
  if (!env("JAZZCASH_INTEGRITY_SALT") || typeof fields?.pp_SecureHash !== "string") return false;
  const given = Buffer.from(fields.pp_SecureHash.toUpperCase());
  const expected = Buffer.from(jazzCashHash(fields));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

// yyyyMMddHHmmss in Pakistan time (UTC+5)
const pakistanStamp = (time) =>
  new Date(time + 5 * 3600000).toISOString().replace(/\D/g, "").slice(0, 14);

export function jazzCashForm(payment) {
  const now = Date.now();
  const fields = {
    pp_Version: "1.1",
    pp_TxnType: "",
    pp_Language: "EN",
    pp_MerchantID: env("JAZZCASH_MERCHANT_ID"),
    pp_SubMerchantID: "",
    pp_Password: env("JAZZCASH_PASSWORD"),
    pp_TxnRefNo: payment.reference,
    pp_Amount: String(Math.round(payment.amount * 100)),
    pp_TxnCurrency: "PKR",
    pp_TxnDateTime: pakistanStamp(now),
    pp_TxnExpiryDateTime: pakistanStamp(now + 3600000),
    pp_BillReference: "booking",
    pp_Description: "Stay booking",
    pp_ReturnURL: `${apiUrl()}/payments/jazzcash/return`,
  };
  fields.pp_SecureHash = jazzCashHash(fields);
  const host = isLive() ? "payments.jazzcash.com.pk" : "sandbox.jazzcash.com.pk";
  return { action: `https://${host}/CustomerPortal/transactionmanagement/merchantform/`, fields };
}

/* ---------- Easypaisa (guest approves in the app) ---------- */
async function easypaisaCall(path, body) {
  const host = isLive() ? "easypay.easypaisa.com.pk" : "easypaystg.easypaisa.com.pk";
  const credentials = Buffer.from(`${env("EASYPAISA_USERNAME")}:${env("EASYPAISA_PASSWORD")}`).toString("base64");
  const response = await fetch(`https://${host}/easypay-service/rest/v4/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Credentials: credentials },
    body: JSON.stringify({ storeId: env("EASYPAISA_STORE_ID"), ...body }),
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`Easypaisa answered ${response.status}`);
  return response.json();
}

export const easypaisaCharge = (payment, mobile, email) =>
  easypaisaCall("initiate-ma-transaction", {
    orderId: payment.reference,
    transactionAmount: payment.amount.toFixed(1),
    transactionType: "MA",
    mobileAccountNo: mobile,
    emailAddress: email,
  });

// "paid", "failed" or "pending". Anything unclear counts as pending, so nobody is charged twice.
export async function easypaisaStatus(payment) {
  try {
    const reply = await easypaisaCall("inquire-transaction", {
      orderId: payment.reference,
      accountNum: env("EASYPAISA_ACCOUNT_NUMBER"),
    });
    const status = String(reply.transactionStatus || "").toUpperCase();
    if (reply.responseCode === "0000" && status === "PAID") {
      const amount = Number(reply.transactionAmount);
      if (!Number.isFinite(amount) || Math.abs(amount - payment.amount) < 0.01) return "paid";
      console.error(`Easypaisa amount mismatch for ${payment.reference}`);
      return "pending";
    }
    return ["FAILED", "EXPIRED", "REVERSED", "DROPPED", "BLOCKED"].includes(status) ? "failed" : "pending";
  } catch (error) {
    console.error("Easypaisa status check failed:", error.message);
    return "pending";
  }
}
