import { useEffect, useState } from "react";
import { CreditCard, Smartphone } from "lucide-react";
import { api, getErrorMessage } from "../api.js";

const options = [
  { id: "stripe", label: "Card", note: "Visa or Mastercard", icon: CreditCard },
  { id: "jazzcash", label: "JazzCash", note: "Pay on the JazzCash page", icon: Smartphone },
  { id: "easypaisa", label: "Easypaisa", note: "Approve in your app", icon: Smartphone },
];

// JazzCash expects a normal form post from the browser
function postForm({ action, fields }) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = action;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

// Shown on "Your trips" for a confirmed booking that is not paid yet
export default function PayPanel({ booking, onPaid }) {
  const [setup, setSetup] = useState(null);
  const [method, setMethod] = useState("");
  const [mobile, setMobile] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    api("/payments/methods")
      .then((data) => {
        if (!active) return;
        setSetup(data);
        setMethod(options.find(({ id }) => data.methods[id])?.id || "");
      })
      .catch((error) => active && setMessage(getErrorMessage(error)));
    return () => {
      active = false;
    };
  }, []);

  async function pay(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await api(`/payments/${method}`, { method: "POST", body: { bookingId: booking._id, mobile } });
      if (method === "stripe") {
        window.location.assign(result.url);
        return;
      }
      if (method === "jazzcash") {
        postForm(result);
        return;
      }
      if (result.status === "paid") {
        onPaid();
        return;
      }
      setMessage(
        result.status === "failed"
          ? "The payment did not go through. You can try again."
          : "Waiting for your approval. Approve it in the Easypaisa app, then press the button again to check.",
      );
    } catch (error) {
      setMessage(getErrorMessage(error));
    }
    setBusy(false);
  }

  if (!setup) return message ? <p className="pay-panel muted">{message}</p> : null;

  const rupees = setup.rupeeRate && Math.ceil(booking.totalPrice * setup.rupeeRate);

  return (
    <form className="pay-panel" onSubmit={pay}>
      <strong>Choose how to pay</strong>
      <div className="pay-options">
        {options.map(({ id, label, note, icon: Icon }) => (
          <label key={id} className={method === id ? "selected" : ""}>
            <input
              type="radio"
              name={`pay-${booking._id}`}
              checked={method === id}
              disabled={!setup.methods[id] || busy}
              onChange={() => setMethod(id)}
            />
            <Icon size={18} />
            <span>
              {label}
              <small>{setup.methods[id] ? note : "Not available yet"}</small>
            </span>
          </label>
        ))}
      </div>
      {method === "easypaisa" && (
        <input
          type="tel"
          aria-label="Easypaisa mobile number"
          placeholder="Easypaisa number, 03451234567"
          required
          value={mobile}
          onChange={(event) => setMobile(event.target.value)}
        />
      )}
      {message && <div className="notice error-notice" role="status">{message}</div>}
      {method ? (
        <button className="primary-button" disabled={busy}>
          {busy
            ? method === "easypaisa"
              ? "Approve in your Easypaisa app…"
              : "Opening the payment page…"
            : `Pay ${method === "stripe" ? `$${booking.totalPrice}` : `Rs ${rupees.toLocaleString()}`}`}
        </button>
      ) : (
        <p className="muted">Online payment is not set up yet. Please arrange payment with your host.</p>
      )}
    </form>
  );
}
