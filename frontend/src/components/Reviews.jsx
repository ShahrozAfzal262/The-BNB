import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { api, getErrorMessage } from "../api.js";

export function Stars({ value }) {
  return (
    <span className="stars" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} size={14} fill={star <= value ? "currentColor" : "none"} />
      ))}
    </span>
  );
}

// Written reviews on the detail page
export function ReviewList({ listingId }) {
  const [reviews, setReviews] = useState([]);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;
    setStatus("loading");
    api(`/listings/${listingId}/reviews`)
      .then((data) => {
        if (!active) return;
        setReviews(data.reviews || []);
        setStatus("ready");
      })
      .catch(() => active && setStatus("error"));
    return () => {
      active = false;
    };
  }, [listingId]);

  return (
    <section className="reviews">
      <h2>Guest reviews</h2>
      {status === "loading" && <p className="muted">Loading reviews…</p>}
      {status === "error" && <p className="muted">Reviews could not be loaded.</p>}
      {status === "ready" && !reviews.length && (
        <p className="muted">No written reviews yet. Guests can leave one after their trip.</p>
      )}
      <div className="review-grid">
        {reviews.map((review) => (
          <article key={review._id}>
            <header>
              <span className="host-avatar">{review.guest?.name?.slice(0, 1) || "G"}</span>
              <div>
                <strong>{review.guest?.name || "Guest"}</strong>
                <small>{new Date(review.createdAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })}</small>
              </div>
            </header>
            <Stars value={review.rating} />
            <p>{review.comment}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

// Shown on "Your trips" once a confirmed stay has ended
export function ReviewForm({ bookingId, onDone }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!rating) {
      setError("Choose a star rating.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api("/reviews", { method: "POST", body: { bookingId, rating, comment } });
      onDone();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setSaving(false);
    }
  }

  return (
    <form className="review-form" onSubmit={submit}>
      <div className="star-input" role="group" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            aria-pressed={rating === star}
            onClick={() => setRating(star)}
          >
            <Star size={24} fill={star <= rating ? "currentColor" : "none"} />
          </button>
        ))}
      </div>
      <textarea
        aria-label="Your review"
        rows={3}
        maxLength={1500}
        required
        placeholder="How was your stay?"
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />
      {error && <div className="notice error-notice">{error}</div>}
      <button className="primary-button" disabled={saving}>
        {saving ? "Posting…" : "Post review"}
      </button>
    </form>
  );
}
