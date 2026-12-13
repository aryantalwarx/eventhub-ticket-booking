# Studying EventHub

Start with one question. Alice and Bob both see A1 as available. Which line of code makes one of them wait? Trace reserve in server/services.js, then read the second test in tests/core.js. The important boundary is the lifetime of a transaction on one MySQL connection.

## File map

|File|What to study|
|---|---|
|package.json, package-lock.json|Commands, module format and reproducible dependency versions. Vite transforms JSX. Node reads .env before imports.|
|.env.example, .gitignore|Configuration names and local files excluded from version control.|
|db/local.ps1|Windows-only optional MySQL launcher. Separate data directory, port and loopback binding.|
|db/local.js|First-run random secrets and local MySQL password initialization.|
|db/schema.sql|Initial DDL. Trace foreign keys from booking_seats towards both parent rows.|
|db/setup.js|Schema creation, guarded test reset, bcrypt admin seed, future shows and reusable event creation.|
|server/config.js|Pool, prepared statement helper, status-bearing errors and transaction retry loop.|
|server/index.js|Composition root. Express and Socket.IO share HTTP. Production serves dist. Development starts Vite with proxies. Importing createApp in tests avoids starting cron.|
|server/routes.js|Middleware order, rate limits, public endpoints, signed-in routes, then admin routes.|
|server/middleware.js|Origin and content type checks, session resolution, access guards, centralized JSON errors.|
|server/controllers.js|Converts HTTP input into validated arguments. Translates committed results into notifications and responses.|
|server/repositories.js|Catalog and ticket projections, seat availability, aggregate statistics, transactional event creation.|
|server/services.js|Booking-specific SQL stays next to its lock order and state transitions. Read both functions before editing a query.|
|server/jobs.js|Due-row scan and scheduler. The same transition function handles worker and request races.|
|server/sockets.js|One public room per show, acknowledgement and invalidation messages.|
|index.html, src/main.jsx|HTML mount point, session context, navigation, routes and account forms.|
|src/common.jsx|Request wrapper, reusable load and mutation hooks, date and amount formatting. Effect cleanup ignores stale responses.|
|src/Discover.jsx|Featured carousel and client-side filters over upcoming shows.|
|src/Booking.jsx|Seat selection, subscription cleanup, history, countdown, checkout and QR generation.|
|src/Admin.jsx|Venue and event forms, publication status, analytics and cancellation.|
|src/style.css, public/*.jpg|Responsive layout, seat states and cached catalog images.|
|eslint.config.js|Static checks for JavaScript and JSX.|
|tests/core.js|Real API, database contention and transaction tests. Each client tracks its own cookie.|
|tests/browser.js|Production build in separate Edge contexts, desktop and mobile widths, organizer workflow.|

## Follow a request

1. Open a show. GET /api/events/:id loads the event and inventory. A LEFT JOIN preserves seats without an active link. Filtering active in the join condition matters. Putting active=1 in WHERE would hide available seats.
2. The socket joins an event room. Its acknowledgement triggers another fetch, covering changes between the first read and joining. Each changed message invalidates the map. A periodic refresh covers missed notifications. A click changes React state locally. Other users can still click that seat.
3. Reserve sends integer IDs and a random key. The browser attaches its cookie. The router limits traffic, parses JSON, checks origin, resolves the user and runs auth. The controller validates the list, rejects duplicates and sorts numerically. It never reads a user ID or price from the request body.
4. The service uses one pooled connection until commit or rollback. The controller emits only after the service resolves. React opens the booking by ID, so a reload can reconstruct checkout from MySQL.
5. Checkout compares database expiry and serverTime, then counts down locally. The display may lag by network latency. The server checks time again under lock. The browser periodically refreshes status. Confirmed bookings get a signed reference rendered locally as a QR code.

## Identity and trust

Registration normalizes email, validates password length, hashes with bcrypt cost 10 and inserts only name, email and hash. A unique index handles concurrent registrations. The database default assigns customer. Login compares the password against the stored hash. The session JWT contains a subject and session audience, expires in eight hours and travels in an HttpOnly, SameSite Strict cookie. Secure is enabled for HTTPS origins. Each authenticated request reloads the database role. Ownership appears in ticket SQL and the locked transition check. Only cancellation has an admin override.

Mutations require the exact configured Origin and JSON content type. Keep the SPA and API on one browser origin. The middleware rejects missing Origin on writes too. Logout clears the browser cookie. Immediate global revocation would require server-side state such as a per-user session version. Entry tokens have a distinct audience. A real gate should verify the signature and audience, look up current confirmation and atomically record first use. A static QR can be copied.

## Relational model and queries

A venue can host many shows. Each event owns its own labeled inventory, so seat A1 at two performances has two different IDs. A booking has many seats and a seat has many historical bookings. The join table resolves that many-to-many relationship. Amount is a snapshot in whole rupees. Event price times seat count is evaluated server-side. If fractional pricing is needed, store integer paise.

The unique index on (seatId, active) is a final invariant. An active row stores 1. Release sets active to NULL. MySQL permits multiple NULL entries in a unique composite index. Using zero for every inactive row would make the second cancellation violate uniqueness. Active is maintained alongside booking status within one transaction. Cross-event seat membership and correspondence between active and status are service invariants, so avoid ad hoc writes.

The catalog index starts with published equality then starts range. The job uses status equality then expiry range. Use EXPLAIN on representative data before adding indexes. Each additional index incurs storage and write maintenance. The ticket query aggregates historical labels in a correlated subquery. Analytics counts confirmed seat links, but sums amounts over bookings separately. Joining a two-seat booking to its seats before summing would double revenue. Cancelled bookings drop out of both numbers even though the simulated payment record remains.

## Concurrency walkthrough

Imagine Alice requests [12, 11] and Bob requests [11, 13]. Both take a lock on their own users row, then a shared lock on the event. Shared locks can coexist and prevent an organizer from closing sales mid-reservation. Both now try to lock seat 11 first.

|Time|Alice|Bob|
|---|---|---|
|1|Locks seat 11 by primary key using SELECT FOR UPDATE|Waits for the same record|
|2|Checks occupancy, locks seat 12 and checks it|Still waiting|
|3|Inserts one booking and two active links, commits|Acquires the released seat lock|
|4|Emits changed|Reads committed active link, raises 409 and rolls back|

The winner can be either caller. If Alice rolls back, Bob can proceed. Locking a stable seat row works even when no booking exists. Checking for an absent booking alone is unreliable because there may be no record to lock. A JavaScript flag would protect only one process.

InnoDB READ COMMITTED gives a fresh committed view per consistent read. After waiting for seat 11 the separate occupancy query sees the winner. A stale snapshot would be dangerous. The unique active index still prevents a second claim. Sorted exact primary-key queries make the acquisition order explicit and avoid relying on an optimizer's scan order. The ten-seat limit bounds round trips. Sorting reduces cycles but secondary indexes and foreign key checks can still cause deadlocks.

The pool can lend up to 16 connections. A transaction begins, executes all queries and ends on the same connection. Pool-level calls inside that block might execute on another session and auto-commit independently. The wrapper rolls back errors, releases in finally, and retries deadlocks (1213) and lock wait timeouts (1205) at most twice with jitter. A timeout may roll back only one statement, so explicit rollback matters. External effects inside a retried callback could run twice. Unknown commit outcomes should be reconciled with the original idempotency key.

### ACID applied

- **Atomicity** covers the booking and every seat link. The test trigger deliberately fails on the second link. The first link and parent disappear together.
- **Consistency** comes from keys, checks and validation plus legal state transitions. A transaction alone cannot define a valid price or role.
- **Isolation** comes from locks on the competing records and fresh reads. READ COMMITTED still permits nonrepeatable reads outside the critical section.
- **Durability** relies on InnoDB commit and redo logging. Crash guarantees depend on server flush settings and storage. Browser reload verifies persistence across requests, not physical power-loss recovery.

## State machine and retries

```mermaid
stateDiagram-v2
 [*] --> held
 held --> confirmed : successful simulation
 held --> failed : rejected simulation
 held --> expired : deadline reached
 held --> cancelled : release
 confirmed --> cancelled : before show
```

The hold ends at the earlier of five minutes or show start. Checkout is a durable row with an expiry. No transaction remains open while the customer decides. Payment, cancellation and the worker all lock the booking by ID. They recheck state and database time after acquiring it. A late payment commits expiry and seat release before the controller returns a conflict. Throwing inside the transaction for that case would undo the release.

Cron scans up to 200 due IDs every five seconds with local overlap prevention. Each transition rechecks eligibility because the scan may already be stale. Multiple workers can discover the same ID safely. A delayed worker temporarily blocks resale. A larger deployment could partition work or claim batches with SKIP LOCKED.

The user-row lock serializes simultaneous hold retries for one account. The unique user and key pair identifies the operation. Replaying the same event and sorted IDs returns the original booking, even if it later expired. A changed payload conflicts. The trade-off is serialized independent reservations by the same account. Payment uses one row per booking and a globally unique key. Matching retries return current status. A different outcome or key conflicts. Failed attempts release inventory and require a new reservation. A real provider needs a pending state, provider idempotency, verified callbacks and reconciliation.

## Study exercises

Run the tests only against the disposable schema described in README. In tests/core.js locate the independent blocking connection and SHOW FULL PROCESSLIST. Explain why observing two distinct waiting connection IDs provides stronger evidence than launching two promises. Then inspect the trigger that forces failure after one insert. Notice the expiration test moves the database deadline into the past and calls the worker directly. It avoids waiting five minutes and does not test wall-clock scheduling accuracy.

For a scaling discussion, separate availability reads from authoritative writes. Cache static event metadata, paginate history, index measured bottlenecks, keep checkout decisions on the primary, add a transactional outbox for reliable notifications and share room delivery and rate limits across instances. Monitor lock wait latency, connection queue time, expiry backlog and conflicts before increasing pool size. More connections can increase contention at one popular seat.
