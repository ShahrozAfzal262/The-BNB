import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, getErrorMessage } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";

// Opens the thread for a listing (guest) or for a reservation (guest or host)
export default function MessageButton({ listingId, bookingId, children }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);

  async function open() {
    if (!user) {
      navigate("/login", { state: { from: location.pathname + location.search } });
      return;
    }
    setBusy(true);
    try {
      const { id } = await api("/messages/start", { method: "POST", body: { listingId, bookingId } });
      navigate(`/messages/${id}`);
    } catch (error) {
      window.alert(getErrorMessage(error));
      setBusy(false);
    }
  }

  return (
    <button className="outline-button" type="button" onClick={open} disabled={busy}>
      <MessageCircle size={15} /> {children}
    </button>
  );
}
