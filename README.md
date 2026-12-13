# EventHub

A reserved-seating demo for Indian live events. Explore the catalog, sign in, select up to ten seats and simulate a payment. All displayed event times use IST. The organizer enters new dates in their browser's local time. Prices are whole INR. Sample shows and schedules are fictional.

## Windows quick start

Use 64-bit Node 24 (tested on 24.21), npm and MySQL Community Server 8.0 (tested on 8.0.46). Run PowerShell in this directory. The local setup assumes the standard MySQL 8.0 installation path. Adjust $exe in db/local.ps1 for another installation.

```powershell
npm.cmd ci
.\db\local.ps1
```

Keep this terminal open. If PowerShell disallows local scripts, run the reviewed script with `& "$PSHOME\powershell.exe" -ExecutionPolicy Bypass -File db/local.ps1`. The helper initializes a separate InnoDB data directory in localdb on first run, generates .env and init.sql with random local credentials, and starts mysqld on loopback port 33307. It uses initial offline initialization followed by a password-setting startup file. Keep both files private and together. The startup file reapplies this local root password on each launch. Never use this helper with a shared database. If the workspace is already configured, reuse these files. Skip the launch if this instance is already running.

In a second terminal after MySQL reports ready for connections, run

```powershell
npm.cmd run db
npm.cmd run dev
```

Open [EventHub](http://localhost:5173). Use that hostname exactly for origin checks. Vite forwards /api and Socket.IO to 127.0.0.1:3000. Stop the servers with Ctrl+C in their respective terminals. On later starts just launch the local database and dev server.

Register a customer with a password of at least eight characters (maximum 72 UTF-8 bytes). For admin access use **admin@eventhub.local** and the ADMIN_PASSWORD in your private .env. Seeding preserves an existing admin password and skips sample events when any event exists. Use the dashboard to publish fresh dates after sample shows have passed.

### Existing MySQL alternative

Skip the local helper. Start the chosen MySQL Windows service, copy .env.example to .env in a fresh checkout and edit it. Use a dedicated account with privileges scoped to eventhub and, for tests only, eventhub_test. Setup needs schema creation and DDL. Tests require DROP and TRIGGER privileges on eventhub_test. Runtime needs SELECT, INSERT, UPDATE and DELETE on eventhub. Use separate database accounts for deployed environments.

```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=eventhub
DB_PASSWORD=your-local-password
JWT_SECRET=generate-a-long-random-secret-before-running
ADMIN_PASSWORD=choose-a-unique-admin-password
ORIGIN=http://localhost:5173
PORT=3000
```

Generate separate random values with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Use a 12–72 byte admin password. The driver permits RSA key retrieval only on IPv4 loopback. This local demo assumes a trusted machine. Configure verified database TLS for remote connections. Run `npm.cmd run migrate` for just the initial schema or `npm.cmd run db` for schema and seed. CREATE IF NOT EXISTS supports repeat setup. Existing table definitions require explicit migrations when changed.

### Build and verify

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run e2e
```

**Both test commands drop and recreate eventhub_test** on the configured server. Reserve this schema solely for disposable tests. Run suites sequentially. The browser suite needs the latest dist build, Microsoft Edge and free port 5188. Set BROWSER_CHANNEL=chrome for installed Chrome. It saves ignored desktop and mobile screenshots. To serve dist locally, set ORIGIN=http://127.0.0.1:3000 in the environment before `npm.cmd start` and open that URL. Restore the development origin before using Vite again.

## Architecture

```mermaid
flowchart LR
  React -->|JSON and cookie| Router[Express routes]
  Router --> Middleware --> Controllers
  Controllers --> Repositories --> Pool[mysql2 pool]
  Controllers --> Services[Booking transactions]
  Cron --> Services --> Pool --> DB[(MySQL InnoDB)]
  Controllers -->|after commit| Socket[Socket.IO rooms]
  Cron -->|after commit| Socket
  Socket -->|changed| React
```

```mermaid
erDiagram
  USERS ||--o{ BOOKINGS : owns
  VENUES ||--o{ EVENTS : hosts
  EVENTS ||--|{ SEATS : offers
  EVENTS ||--o{ BOOKINGS : receives
  BOOKINGS ||--|{ BOOKING_SEATS : includes
  SEATS ||--o{ BOOKING_SEATS : history
  BOOKINGS ||--o| PAYMENTS : attempts
```

|Table|Keys and data|
|---|---|
|users|id PK, unique email, name, bcrypt hash, role|
|venues|id PK, unique city and name|
|events|id PK, venueId FK, starts UTC, title, description, category, price, published. Unique venue and start|
|seats|id PK, eventId FK, unique label per show|
|bookings|id PK, userId and eventId FKs, unique userId and requestKey, amount, status, expires. Index on status and expires|
|booking_seats|bookingId and seatId composite PK and FKs, unique seatId and active. Released rows use NULL|
|payments|bookingId PK and FK, unique requestKey, success, created|

See [DDL](db/schema.sql) for types, constraints and indexes. Each show gets its own seat inventory. The service checks that every requested seat belongs to the booked event.

## HTTP contract

Prefix all routes with /api. POST requests use JSON and the exact configured Origin. Send {} when no fields are listed. Authentication uses the session cookie. Send a fresh Idempotency-Key header (12–80 letters, digits, underscores or hyphens, e.g. crypto.randomUUID()) for each new hold and payment. Reuse that key and body on retries.

|Method and path|Access|Input or result|
|---|---|---|
|POST /register|Public|name, email, password. Sets session|
|POST /login, /logout|Public|email and password for login. Logout clears cookie|
|GET /me|Public|User or null|
|GET /events|Public|Published upcoming catalog. React filters locally|
|GET /events/:id|Public|Show and seat map with null, held or confirmed status|
|POST /bookings|Signed in|eventId and ids array of numeric seat IDs. Returns booking id|
|GET /bookings, /bookings/:id|Owner|History or one booking with database clock and signed ticket code if confirmed|
|POST /bookings/:id/pay|Owner|success boolean. One terminal simulated attempt|
|POST /bookings/:id/cancel|Owner or admin|Release held or confirmed seats before start|
|GET /admin|Admin|Venues, events, booking list, confirmed revenue and seat counts|
|POST /venues, /venues/:venue/remove|Admin|name and city to create. Only unused venues can be removed|
|POST /events|Admin|venueId, title, category, description, ISO starts, price and rows (1–20)|
|POST /events/:id|Admin|published boolean pauses or resumes sales. Existing holds remain payable|

Responses use JSON. Common errors include 400 validation, 401 missing session, 403 role or origin, 404 missing or inaccessible record, 409 conflict or expiry and 429 rate limit. Simulated failure is a successful API operation with status failed.

Socket.IO accepts **watch** with numeric event ID and an acknowledgement callback. It switches the socket to one public event room. **changed** carries the event ID after a commit. Clients fetch authoritative state on acknowledgement, notification, reconnect and periodically. No personal information travels through rooms.

## Verification and scope

Executed locally on Windows with real MySQL. ESLint and Vite build passed. All five integration tests passed including two distinct blocked MySQL sessions racing for one seat, overlapping batches, forced rollback after an insert, ownership, price integrity, concurrent retries, expiry and live notification. Edge verified customer checkout in two isolated browser contexts, live seat updates, QR rendering and persistence on reload. The admin browser flow verified revenue, occupancy, venue creation, publishing and pausing sales. Vite reported dependency-level use client directive warnings. No load or deployment benchmark was run.

This is a single-process demo. The ticket QR encodes a signed booking reference. A gate scanner with online cancellation and redemption checks is outside scope. Payment failure releases inventory, and cancellation removes confirmed revenue without a real refund. Expired holds can remain visible until the next five-second worker pass. Capacity uses rows of ten. Pausing sales preserves historical bookings. Simultaneous shows with identical venue and time are rejected, but the model has no duration-based overlap check.

Read [the learning guide](LEARNING_GUIDE.md) and [interview questions](INTERVIEW_PREP.md). Event photography is cached locally from Unsplash. The following links correspond to public/0.jpg through public/8.jpg in order.

[Photo 0](https://images.unsplash.com/photo-1501386761578-eac5c94b800a) · [Photo 1](https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3) · [Photo 2](https://images.unsplash.com/photo-1589903308904-1010c2294adc) · [Photo 3](https://images.unsplash.com/photo-1574629810360-7efbbe195018) · [Photo 4](https://images.unsplash.com/photo-1503095396549-807759245b35) · [Photo 5](https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261) · [Photo 6](https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f) · [Photo 7](https://images.unsplash.com/photo-1516280440614-37939bbacd81) · [Photo 8](https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0)

