
import { useEffect, useRef, useState } from "react";
import { MapPin, Menu, Search, UserRound, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import NavIllustration from "./NavIllustration.jsx";

const sections = [
  { label: "All", to: "/all", illustration: "all" },
  { label: "Homes", to: "/homes", illustration: "homes" },
  { label: "Hotels", to: "/hotels", illustration: "hotels" },
  { label: "Experiences", to: "/experiences", illustration: "experiences" },
  { label: "Services", to: "/services", illustration: "services" },
];

const suggestedDestinations = [
  { city: "Islamabad", country: "Pakistan", description: "Guests interested in Lahore also looked here" },
  { city: "Rawalpindi", country: "Pakistan", description: "Guests interested in Lahore also looked here" },
  { city: "Murree", country: "Pakistan", description: "For a trip abroad" },
  { city: "Nathia Gali", country: "Pakistan", description: "A hidden gem" },
  { city: "Faisalabad", country: "Pakistan", description: "Near you" },
  { city: "Karachi", country: "Pakistan", description: "Guests interested in Lahore also looked here" },
  { city: "Dubai", country: "United Arab Emirates", description: "Popular beach destination" },
  { city: "Bhurban", country: "Pakistan", description: "Guests interested in Lahore also looked here" },
  { city: "Kuala Lumpur", country: "Malaysia", description: "For sights like Petronas Twin Towers" },
  { city: "Abbottabad", country: "Pakistan", description: "For a trip abroad" },
  { city: "Al Madinah al Munawwarah", country: "Saudi Arabia", description: "For sights like Al-Masjid an-Nabawi" },
  { city: "Jeddah", country: "Saudi Arabia", description: "For its stunning architecture" },
  { city: "Baku", country: "Azerbaijan", description: "For its bustling nightlife" },
  { city: "Karachi Central", country: "Pakistan", description: "For a trip abroad" },
  { city: "Peshawar", country: "Pakistan", description: "A hidden gem" },
  { city: "Istanbul", country: "Türkiye", description: "For sights like Galata Tower" },
  { city: "London", country: "United Kingdom", description: "For its top-notch dining" },
  { city: "Riyadh", country: "Saudi Arabia", description: "For a trip abroad" },
  { city: "Casablanca", country: "Morocco", description: "For sights like Hassan II Mosque" },
  { city: "Bangkok", country: "Thailand", description: "For its bustling nightlife" },
];

const shiftDay = (value, days) => new Date(new Date(value).getTime() + days * 86400000).toISOString().slice(0, 10);
const nextDay = (value) => shiftDay(value, 1);

export default function Navbar() {
  const { user, signOut } = useAuth();

  const [destination, setDestination] = useState("");
  const [date, setDate] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [unread, setUnread] = useState(0);
  const [type, setType] = useState("");
  const today = new Date().toLocaleDateString("en-CA");
  const [menuOpen, setMenuOpen] = useState(false);
  const [destinationSuggestionsOpen, setDestinationSuggestionsOpen] = useState(false);
  const destinationSearchRef = useRef(null);

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return undefined;
    }
    const check = () =>
      api("/messages/unread")
        .then((data) => setUnread(data.unread))
        .catch(() => {});
    check();
    const timer = setInterval(check, 30000);
    return () => clearInterval(timer);
  }, [user, location.pathname]);

  const isServicePage = location.pathname === "/services";

  const activeSection = location.pathname === "/all"
    ? "/all"
    : location.pathname.startsWith("/services")
    ? "/services"
    : location.pathname.startsWith("/hotels")
    ? "/hotels"
    : location.pathname.startsWith("/experiences")
    ? "/experiences"
    : location.pathname.startsWith("/homes") ||
      location.pathname.startsWith("/stays") ||
      location.pathname.startsWith("/explore")
    ? "/homes"
    : null;

  useEffect(() => {
    function closeSuggestions(event) {
      if (!destinationSearchRef.current?.contains(event.target)) {
        setDestinationSuggestionsOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") setDestinationSuggestionsOpen(false);
    }

    document.addEventListener("pointerdown", closeSuggestions);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeSuggestions);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

function submitSearch(event) {
  event.preventDefault();

  const text = destination.trim();
  const params = new URLSearchParams();

  if (isServicePage) {
    // Services have their own results: the services list + map (empty "Where" = all services)
    params.set("kind", "Service");
    params.set("title", text ? `Services in ${text}` : "Services");
    if (text) params.set("search", text);
    if (type) params.set("service", type);
  } else {
    const searchLocation = text || "Faisalabad";
    params.set("where", searchLocation);
    params.set("search", searchLocation);
    if (type) params.set("guests", type);
  }
  if (isServicePage) {
    if (date) params.set("date", date);
  } else if (date || checkOut) {
    // Only one of the two dates chosen: search for a one-night stay
    params.set("checkIn", date || shiftDay(checkOut, -1));
    params.set("checkOut", checkOut || nextDay(date));
  }

  navigate(`/explore?${params.toString()}`);

  setMenuOpen(false);
  setDestinationSuggestionsOpen(false);
}

  function chooseDestination(value) {
    setDestination(value);
    setDestinationSuggestionsOpen(false);
      if (!isServicePage) {
        navigate(`/explore?search=${encodeURIComponent(value)}`);
      }
    }

  function changeSection(section) {
    setType("");
    setDate("");
    setCheckOut("");
    setMenuOpen(false);
    navigate(section.to);
  }

  function logout() {
    signOut();
    setMenuOpen(false);
    navigate("/");
  }

  // The date input is invisible and sits on top of "Add dates": open the calendar when it is clicked.
  function openDatePicker(event) {
    const input = event.currentTarget;

    try {
      if (typeof input.showPicker === "function") input.showPicker();
    } catch {
      // some browsers only allow showPicker() right after a click; the normal date field still works
    }
  }

  function dateField(label, value, min, onChange) {
    return (
      <label className={`search-field date-field${value ? " has-date" : ""}`}>
        <span>{label}</span>
        <span className="date-display">
          {value
            ? new Date(`${value}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })
            : "Add date"}
        </span>
        <input
          className="date-picker-input"
          type="date"
          aria-label={label}
          value={value}
          min={min}
          onChange={(event) => onChange(event.target.value)}
          onClick={openDatePicker}
          onFocus={openDatePicker}
        />
      </label>
    );
  }

  return (
    <header className="site-header">

      {/* Brand */}
      <Link to="/" className="brand bnb-brand" aria-label="The bnb home">
        <img src="/bnb-logo.svg" alt="" className="bnb-logo" />
        <span className="bnb-name">The bnb</span>
      </Link>

      {/* Categories */}
      <nav className="primary-nav" aria-label="Explore The bnb">
        {sections.map(({ label, to, illustration }) => (
          <button
            className={`primary-nav-link${
              activeSection === to ? " active" : ""
            }`}
            key={to}
            onClick={() => changeSection({ to })}
            type="button"
            aria-current={activeSection === to ? "page" : undefined}
          >
            <NavIllustration type={illustration} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Account Actions */}
      <div className="nav-actions">
        <Link
          className="host-link"
          to={user ? "/host/new" : "/register"}
        >
          Become a host
        </Link>

        <button
          className="profile-button"
          type="button"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Open account menu"
        >
          {menuOpen ? (
            <X size={19} />
          ) : (
            <>
              <Menu size={18} />
              <UserRound size={19} />
            </>
          )}
        </button>
      </div>

      {/* Search Bar */}
      <form
        className={`nav-search${isServicePage ? " service-search" : ""}`}
        role="search"
        onSubmit={submitSearch}
      >
        <div
          className="destination-search-wrap"
          ref={destinationSearchRef}
          onClick={() => setDestinationSuggestionsOpen(true)}
        >
          <label className="search-field destination-field">
            <span>Where</span>
            <input
              aria-label="Search destinations"
              value={destination}
              onFocus={() => setDestinationSuggestionsOpen(true)}
              onChange={(event) => {
                setDestination(event.target.value);
                setDestinationSuggestionsOpen(true);
              }}
              placeholder="Search destinations"
              aria-expanded={destinationSuggestionsOpen}
              aria-controls="destination-suggestions"
              autoComplete="off"
            />
          </label>
          {destinationSuggestionsOpen && (
            <div className="destination-suggestions" id="destination-suggestions">
              {!destination.trim() && (
                <>
                  <p className="destination-suggestions-heading">Recent searches</p>
                  <button className="destination-suggestion" type="button" onClick={() => chooseDestination("Lahore")}>
                    <span className="suggestion-icon"><MapPin size={20} /></span>
                    <span><strong>Lahore</strong><small>Nov 6 – 8 · Nov 6 – 8</small></span>
                  </button>
                </>
              )}
              <p className="destination-suggestions-heading">Suggested destinations</p>
              {!destination.trim() && (
                <button className="destination-suggestion" type="button" onClick={() => chooseDestination("Lahore")}>
                  <span className="suggestion-icon"><MapPin size={20} /></span>
                  <span><strong>Nearby</strong><small>Find what’s around you</small></span>
                </button>
              )}
              {suggestedDestinations
                .filter(({ city, country }) => !destination.trim() || `${city}, ${country}`.toLowerCase().includes(destination.trim().toLowerCase()))
                .map(({ city, country, description }) => (
                  <button className="destination-suggestion" type="button" key={city} onClick={() => chooseDestination(city)}>
                    <span className="suggestion-icon"><MapPin size={20} /></span>
                    <span><strong>{city}, {country}</strong><small>{description}</small></span>
                  </button>
                ))}
              {destination.trim() && !suggestedDestinations.some(({ city, country }) => `${city}, ${country}`.toLowerCase().includes(destination.trim().toLowerCase())) && (
                <p className="destination-suggestions-empty">No suggested destinations. Press Search to find stays.</p>
              )}
            </div>
          )}
        </div>

        <span className="nav-search-divider" aria-hidden="true" />
        
{dateField(isServicePage ? "When" : "Check in", date, today, (value) => {
          setDate(value);
          if (checkOut && checkOut <= value) setCheckOut("");
        })}
        {!isServicePage && (
          <>
            <span className="nav-search-divider" aria-hidden="true" />
            {dateField("Check out", checkOut, nextDay(date || today), setCheckOut)}
          </>
        )}

        <span className="nav-search-divider" aria-hidden="true" />

        <label className="search-field type-field">
          <span>{isServicePage ? "Type of service" : "Who"}</span>

          {isServicePage ? (
            <select
              aria-label="Choose a service"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="">Add service</option>
              <option value="chef">Private chef</option>
              <option value="photography">Photography</option>
              <option value="wellness">Wellness</option>
              <option value="tours">Local tours</option>
            </select>
          ) : (
            <select
              aria-label="Number of guests"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="">Add guests</option>
              {Array.from({ length: 12 }, (_, index) => index + 1).map((guest) => (
                <option value={guest} key={guest}>
                  {guest} {guest === 1 ? "guest" : "guests"}
                </option>
              ))}
            </select>
          )}
        </label>

        <button type="submit" aria-label="Search">
          <Search size={19} />
          <span>Search</span>
        </button>
      </form>

      {/* Account Menu */}
      {menuOpen && (
        <div className="account-menu">
          {user ? (
            <>
              <span className="menu-greeting">
                Hi, {user.name.split(" ")[0]}
              </span>

              <Link to="/dashboard" onClick={() => setMenuOpen(false)}>
                Dashboard
              </Link>

              <Link to="/trips" onClick={() => setMenuOpen(false)}>
                My trips
              </Link>

              <Link to="/messages" onClick={() => setMenuOpen(false)}>
                Messages {unread > 0 && <span className="menu-badge">{unread}</span>}
              </Link>

              <Link to="/profile" onClick={() => setMenuOpen(false)}>
                Profile
              </Link>

              <Link to="/favorites" onClick={() => setMenuOpen(false)}>
                Wish list
              </Link>

              {user.isAdmin && (
                <Link to="/admin" onClick={() => setMenuOpen(false)}>
                  Admin
                </Link>
              )}

              <button onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <Link to="/login" onClick={() => setMenuOpen(false)}>
                Log in
              </Link>

              <Link to="/register" onClick={() => setMenuOpen(false)}>
                Sign up
              </Link>

              <span className="menu-rule" />

              <Link to="/register" onClick={() => setMenuOpen(false)}>
                Host a stay
              </Link>
            </>
          )}
        </div>
      )}
    </header>
  );
}
