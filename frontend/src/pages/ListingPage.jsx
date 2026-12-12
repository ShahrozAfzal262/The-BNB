import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Bath,
  BedDouble,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Minus,
  Plus,
  Star,
  Users,
  X,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, getErrorMessage } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useFavorites } from "../context/FavoritesContext.jsx";
import { ErrorState, LoadingState } from "../components/PageStates.jsx";
import MessageButton from "../components/MessageButton.jsx";
import { ReviewList } from "../components/Reviews.jsx";
import ListingMap from "../components/ListingMap.jsx";
import { FALLBACK_IMAGE, imageUrl, listingImages } from "../utils/images.js";

// Click anywhere in a date box (not only the small calendar icon) to open the calendar
function openPicker(event) {
  if (event.currentTarget.tagName !== "INPUT" && event.target.tagName === "INPUT") return;
  const input = event.currentTarget.tagName === "INPUT" ? event.currentTarget : event.currentTarget.querySelector("input");
  try {
    input?.showPicker?.();
  } catch {
    // some browsers only open the calendar from the icon
  }
}

const todayString = () => new Date().toISOString().slice(0, 10);
const dayString = (value) => new Date(value).toISOString().slice(0, 10);
const formatDay = (value) =>
  new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function nightsBetween(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  const diff = Math.ceil((new Date(`${checkOut}T12:00:00`) - new Date(`${checkIn}T12:00:00`)) / 86400000);
  return Math.max(0, diff);
}

export default function ListingPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { ids, toggle } = useFavorites();
  const navigate = useNavigate();

  const [stay, setStay] = useState(null);
  const [booked, setBooked] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(1);
  const [message, setMessage] = useState("");
  const [booking, setBooking] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [failed, setFailed] = useState(() => new Set());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setStay(null);
    // Start with the dates from the search, when there are any
    const wantedIn = params.get("checkIn") || "";
    const wantedOut = params.get("checkOut") || "";
    const validDates = wantedIn >= todayString() && (!wantedOut || wantedOut > wantedIn);
    setCheckIn(validDates ? wantedIn : "");
    setCheckOut(validDates ? wantedOut : "");
    setGuests(1);
    setMessage("");

    Promise.all([api(`/listings/${id}`), api(`/listings/${id}/availability`).catch(() => ({ booked: [] }))])
      .then(([{ listing }, availability]) => {
        if (!active) return;
        setStay(listing);
        const wantedGuests = Math.floor(Number(params.get("guests"))) || 1;
        setGuests(Math.min(Math.max(1, wantedGuests), listing.guests));
        setBooked(Array.isArray(availability.booked) ? availability.booked : []);
      })
      .catch((requestError) => active && setError(getErrorMessage(requestError)))
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
    // The search dates only fill the form when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const photos = useMemo(() => (stay ? listingImages(stay) : []), [stay]);
  const isActivity = stay?.kind === "Experience" || stay?.kind === "Service";
  const maxGuests = stay?.guests || 1;
  const unit = stay?.priceUnit || "night";

  const bookedRanges = useMemo(
    () => booked.map((range) => ({ checkIn: dayString(range.checkIn), checkOut: dayString(range.checkOut) })),
    [booked],
  );

  // Price for the chosen dates / guests
  const cleaningFee = stay?.cleaningFee || 0;
  const nights = isActivity ? 0 : nightsBetween(checkIn, checkOut);
  let total = 0;
  if (stay) {
    if (isActivity) {
      if (checkIn) {
        total = unit === "guest" ? stay.price * guests : stay.price;
        if (stay.minimumSpend) total = Math.max(total, stay.minimumSpend);
      }
    } else {
      total = nights ? stay.price * nights + cleaningFee : 0;
    }
  }

  const conflict =
    !isActivity && checkIn && checkOut
      ? bookedRanges.find((range) => checkIn < range.checkOut && checkOut > range.checkIn)
      : null;
  const currentUserId = user?.id || user?._id;
  const isOwner = Boolean(currentUserId && stay?.host?._id && stay.host._id === currentUserId);

  if (loading) return <LoadingState label="Finding your stay…" />;
  if (error || !stay) return <ErrorState message={error || "This stay could not be found."} />;

  const isFavorite = ids.has(stay._id);

  function showPhoto(index) {
    if (!photos.length) return;
    setLightbox((index + photos.length) % photos.length);
  }

  async function reserveStay(event) {
    event.preventDefault();
    setMessage("");

    if (!checkIn || (!isActivity && !checkOut)) {
      setMessage(isActivity ? "Please choose a date." : "Please select check-in and check-out dates.");
      return;
    }
    if (!isActivity && new Date(checkOut) <= new Date(checkIn)) {
      setMessage("Check-out date must be after check-in date.");
      return;
    }
    if (conflict) {
      setMessage(`Those dates are already booked (${formatDay(conflict.checkIn)} – ${formatDay(conflict.checkOut)}).`);
      return;
    }
    if (guests < 1 || guests > maxGuests) {
      setMessage(`Guests must be between 1 and ${maxGuests}.`);
      return;
    }
    if (!user) {
      navigate("/login", {
        state: { from: `/stays/${stay._id}?${new URLSearchParams({ checkIn, checkOut, guests: String(guests) })}` },
      });
      return;
    }

    setBooking(true);
    try {
      const { booking: created } = await api("/bookings", {
        method: "POST",
        body: JSON.stringify({ listingId: stay._id, checkIn, checkOut: isActivity ? undefined : checkOut, guests }),
      });
      navigate("/trips", { state: { booked: created.status } });
    } catch (requestError) {
      setMessage(getErrorMessage(requestError));
      api(`/listings/${id}/availability`).then((data) => setBooked(data.booked || [])).catch(() => {});
    } finally {
      setBooking(false);
    }
  }

  const reserveLabel = stay.comingSoon
    ? "Coming soon"
    : booking
      ? "Reserving…"
      : stay.instantBook
        ? "Book instantly"
        : "Request to book";

  return (
    <main className="detail-page">
      <button type="button" className="back-link detail-back" onClick={() => navigate(-1)}>
        <ArrowLeft size={16} /> Back
      </button>

      <div className="detail-heading">
        <div>
          <p className="eyebrow">
            {stay.kind === "Stay" ? stay.propertyType || stay.category : stay.kind}
            {stay.badge ? ` · ${stay.badge}` : ""}
          </p>
          <h1>{stay.title}</h1>
          <p className="detail-location">
            <MapPin size={15} /> {stay.location} <span>·</span>
            <Star size={14} fill="currentColor" /> <span>{stay.reviews > 0 ? Number(stay.rating).toFixed(2) : "New"}</span>
            {stay.reviews > 0 && <span className="detail-reviews"> ({stay.reviews} review{stay.reviews === 1 ? "" : "s"})</span>}
          </p>
        </div>

        <button
          className={`outline-button${isFavorite ? " is-saved" : ""}`}
          type="button"
          onClick={() => toggle(stay._id)}
          aria-pressed={isFavorite}
        >
          <Heart size={16} fill={isFavorite ? "currentColor" : "none"} /> {isFavorite ? "Saved" : "Save"}
        </button>
      </div>

      {/* Photos: click any photo to open the big viewer */}
      <div className={`detail-gallery gallery-${Math.min(photos.length, 5)}`}>
        {(photos.length ? photos.slice(0, 5) : [FALLBACK_IMAGE]).map((photo, index) => (
          <button
            type="button"
            key={photo}
            className="gallery-tile"
            onClick={() => showPhoto(index)}
            aria-label={`Open photo ${index + 1} of ${photos.length || 1}`}
          >
            <img
              src={failed.has(photo) ? FALLBACK_IMAGE : imageUrl(photo, index === 0 ? 1200 : 640)}
              alt={`${stay.title} photo ${index + 1}`}
              onError={() => setFailed((current) => new Set(current).add(photo))}
            />
          </button>
        ))}
        {photos.length > 5 && (
          <button type="button" className="gallery-more" onClick={() => showPhoto(0)}>
            Show all {photos.length} photos
          </button>
        )}
      </div>

      {lightbox !== null && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer" onClick={() => setLightbox(null)}>
          <button className="lightbox-close" type="button" onClick={() => setLightbox(null)} aria-label="Close photos">
            <X size={22} />
          </button>
          {photos.length > 1 && (
            <button
              className="lightbox-arrow lightbox-prev"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                showPhoto(lightbox - 1);
              }}
              aria-label="Previous photo"
            >
              <ChevronLeft size={26} />
            </button>
          )}
          <img
            src={imageUrl(photos[lightbox], 1600)}
            alt={`${stay.title} photo ${lightbox + 1}`}
            onClick={(event) => event.stopPropagation()}
            onError={(event) => {
              event.currentTarget.src = FALLBACK_IMAGE;
            }}
          />
          {photos.length > 1 && (
            <button
              className="lightbox-arrow lightbox-next"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                showPhoto(lightbox + 1);
              }}
              aria-label="Next photo"
            >
              <ChevronRight size={26} />
            </button>
          )}
          <span className="lightbox-count">
            {lightbox + 1} / {photos.length}
          </span>
        </div>
      )}

      <div className="detail-layout">
        <section className="detail-copy">
          <div className="host-summary">
            <div className="host-avatar">{stay.host?.name?.slice(0, 1) || "S"}</div>
            <div>
              <h2>Hosted by {stay.host?.name || "a Stayora host"}</h2>
              <p>
                {stay.host?.createdAt
                  ? `Member since ${new Date(stay.host.createdAt).getFullYear()}`
                  : "A local host, ready to welcome you"}
              </p>
            </div>
            {!isOwner && <MessageButton listingId={stay._id}>Message host</MessageButton>}
          </div>

          {stay.host?.bio && <p className="host-bio">{stay.host.bio}</p>}

          <div className="detail-facts">
            <span>
              <Users size={19} /> Up to {maxGuests} guests
            </span>
            {!isActivity && (
              <>
                <span>
                  <BedDouble size={19} /> {stay.bedrooms} bedrooms
                </span>
                <span>
                  <Bath size={19} /> {stay.bathrooms} bathrooms
                </span>
              </>
            )}
            {stay.freeCancellation && (
              <span>
                <Check size={19} /> Free cancellation
              </span>
            )}
          </div>

          <div className="detail-description">
            <h2>{isActivity ? "About this experience" : "About this place"}</h2>
            <p>{stay.description}</p>
          </div>

          {stay.amenities?.length > 0 && (
            <div className="amenities">
              <h2>{isActivity ? "What’s included" : "What this place offers"}</h2>
              <div>
                {stay.amenities.map((amenity) => (
                  <span key={amenity}>
                    <Check size={16} />
                    {amenity}
                  </span>
                ))}
              </div>
            </div>
          )}

          {Number.isFinite(stay.lat) && Number.isFinite(stay.lng) && (
            <div className="detail-map">
              <h2>Where you’ll be</h2>
              <p>{stay.location}</p>
              <div className="detail-map-frame">
                <ListingMap stays={[stay]} single />
              </div>
            </div>
          )}

          <ReviewList listingId={stay._id} />
        </section>

        <aside className="booking-card">
          <div className="booking-price">
            {stay.comingSoon ? (
              <strong>Coming soon</strong>
            ) : (
              <>
                <strong>{stay.price ? `$${stay.price}` : "Free"}</strong>
                {stay.price > 0 && <span> {unit === "night" ? "night" : `/ ${unit}`}</span>}
              </>
            )}
            <span className="rating-inline">
              <Star size={14} fill="currentColor" /> <span>{stay.reviews > 0 ? Number(stay.rating).toFixed(2) : "New"}</span>
            </span>
          </div>

          <form onSubmit={reserveStay}>
            {isActivity ? (
              <div className="booking-dates booking-dates-single">
                <label onClick={openPicker}>
                  DATE
                  <input
                    onClick={openPicker}
                    type="date"
                    min={todayString()}
                    value={checkIn}
                    onChange={(event) => setCheckIn(event.target.value)}
                    required
                  />
                </label>
              </div>
            ) : (
              <div className="booking-dates">
                <label onClick={openPicker}>
                  CHECK-IN
                  <input
                    onClick={openPicker}
                    type="date"
                    min={todayString()}
                    value={checkIn}
                    onChange={(event) => {
                      setCheckIn(event.target.value);
                      if (checkOut && event.target.value >= checkOut) setCheckOut("");
                    }}
                    required
                  />
                </label>
                <label onClick={openPicker}>
                  CHECKOUT
                  <input
                    onClick={openPicker}
                    type="date"
                    min={checkIn || todayString()}
                    value={checkOut}
                    onChange={(event) => setCheckOut(event.target.value)}
                    required
                  />
                </label>
              </div>
            )}

            <div className="booking-guest">
              <label htmlFor="booking-guests">GUESTS</label>
              <div>
                <button type="button" aria-label="Remove guest" onClick={() => setGuests(Math.max(1, guests - 1))}>
                  <Minus size={14} />
                </button>
                <span id="booking-guests">{guests}</span>
                <button type="button" aria-label="Add guest" onClick={() => setGuests(Math.min(maxGuests, guests + 1))}>
                  <Plus size={14} />
                </button>
              </div>
            </div>

            {conflict && (
              <div className="notice error-notice">
                Already booked from {formatDay(conflict.checkIn)} to {formatDay(conflict.checkOut)}. Please pick other dates.
              </div>
            )}
            {message && !conflict && <div className="notice error-notice">{message}</div>}

            <button className="auth-submit" type="submit" disabled={booking || stay.comingSoon || isOwner || Boolean(conflict)}>
              {isOwner ? "This is your listing" : reserveLabel}
            </button>
          </form>

          {total > 0 && !stay.comingSoon && (
            <dl className="booking-lines">
              <div>
                <dt>
                  {isActivity
                    ? unit === "guest"
                      ? `$${stay.price} × ${guests} guest${guests === 1 ? "" : "s"}`
                      : "Group price"
                    : `$${stay.price} × ${nights} night${nights === 1 ? "" : "s"}`}
                </dt>
                <dd>${isActivity ? (unit === "guest" ? stay.price * guests : stay.price) : stay.price * nights}</dd>
              </div>
              {!isActivity && cleaningFee > 0 && (
                <div>
                  <dt>Cleaning fee</dt>
                  <dd>${cleaningFee}</dd>
                </div>
              )}
              {isActivity && stay.minimumSpend > 0 && total === stay.minimumSpend && (
                <div>
                  <dt>Minimum spend</dt>
                  <dd>${stay.minimumSpend}</dd>
                </div>
              )}
              <div className="total">
                <dt>Total</dt>
                <dd>${total}</dd>
              </div>
            </dl>
          )}

          {bookedRanges.length > 0 && !isActivity && (
            <p className="booking-note booking-unavailable">
              <CalendarDays size={14} /> Not available:{" "}
              {bookedRanges.map((range) => `${formatDay(range.checkIn)}–${formatDay(range.checkOut)}`).join(", ")}
            </p>
          )}

          <p className="booking-note">
            <CalendarDays size={14} />{" "}
            {stay.instantBook ? "Confirmed right away" : "The host confirms your request"} · You pay after it is confirmed
          </p>
        </aside>
      </div>
    </main>
  );
}
