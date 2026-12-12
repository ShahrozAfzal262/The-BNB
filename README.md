# Stayora

An original stay marketplace built with React, Express, and MongoDB. It includes a responsive browse experience, listing details, account registration and login, wish lists, bookings, and a host dashboard for managing properties.

## Requirements

- Node.js 20+
- MongoDB locally, or a MongoDB Atlas connection string

## Setup

1. Copy `backend/.env.example` to `backend/.env`.
2. Set `MONGODB_URI` and a long, random `JWT_SECRET` in `backend/.env`.
3. Install dependencies from the project root: `npm install`, `npm --prefix frontend install`, and `npm --prefix backend install`.
4. Run both apps with `npm run dev`.
5. (Optional) Load sample stays with `npm run seed`.
6. Open the Vite URL printed in your terminal (usually `http://localhost:5173`).

The Express API listens on port 5000 by default. Vite proxies `/api` requests to it. Create an account in the UI to try protected features. Listings are created by signed-in hosts; bookings and saved stays are attached to the signed-in user.

The top navigation has All, Homes, Hotels, Experiences, and Services pages. The Homes page uses MongoDB stay listings; the Hotels, Experiences, and Services pages are styled, working page shells ready for the details you want to provide later.

## Other commands

- `npm run build` builds the React app for production.
- `npm start` starts the API server.

## API overview

- `GET /api/health`
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/listings`, `GET /api/listings/:id`, `POST /api/listings`, `PUT /api/listings/:id`, `DELETE /api/listings/:id`
- `GET /api/bookings`, `POST /api/bookings`, `PATCH /api/bookings/:id/cancel`
- `GET /api/users/me`, `GET /api/users/me/favorites`, `PUT /api/users/me/favorites/:listingId`

All write operations except registration/login require a bearer token. Hosts can modify only their own listings; booking users can view and cancel only their own bookings.

## New: bookable rows, list + map page

- Every photo in every row (Home, Hotels, Experiences, Services) opens its own page with photo viewer, dates (check-in / check-out), guests, price and booking.
- The arrow next to a row title opens a 2-column page: list on the left, map (OpenStreetMap) on the right.
- Run `npm run seed` once (or `npm run seed:reset` to rebuild the demo data) so all rows have listings. Demo listings belong to a separate demo host, so your own account can book them.

## Reviews, messages, profile and smarter search

- **Search**: check-in / check-out dates hide homes that are already booked. Filters can be combined, with price range, bedrooms and sorting.
- **Booking**: the total includes the host's cleaning fee. Listings with Instant Book are confirmed right away, others wait for the host. Guest limits follow each listing.
- **Reviews**: a guest can review a confirmed trip once, after check-out (`POST /api/reviews`, `GET /api/listings/:id/reviews`).
- **Messages**: one thread per guest and listing (`/api/messages`). The page refreshes every 5 seconds.
- **Profile**: name, bio and password (`PATCH /api/users/me`, `PUT /api/users/me/password`).
- **Photos**: hosts upload JPG, PNG or WebP files up to 8 MB (`POST /api/uploads`). They are stored in `backend/uploads`, so include that folder in backups.

## Payments

Guests pay from **Your trips** after a booking is confirmed, by card (Stripe), JazzCash or Easypaisa. Fill in the keys in `backend/.env` (see `.env.example`) and restart the backend. A method without keys is shown as "Not available yet".

- Prices are in dollars. JazzCash and Easypaisa charge rupees at `PKR_PER_DOLLAR`.
- Keep `PAYMENTS_LIVE=false` until sandbox payments work. Stripe test mode depends on the key (`sk_test_...`).
- Stripe webhook: `/api/payments/stripe/webhook`, event `checkout.session.completed`. Set it up before going live, so a payment counts even if the guest closes the browser.
- JazzCash return URL: `API_PUBLIC_URL` (or `CLIENT_ORIGIN` + `/api`) + `/payments/jazzcash/return`.
- Refunds are sent by hand in the provider's portal. The admin page lists the ones that are due.

## Going live

1. Put the database on MongoDB Atlas.
2. Run `backend` on a host that keeps a Node server running (`npm start`) and has a permanent disk for `backend/uploads`. Set `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN` (the site address), `API_PUBLIC_URL` and `TRUST_PROXY=true` there.
3. On Vercel set `VITE_API_BASE_URL` to the backend address ending in `/api`, then redeploy.
