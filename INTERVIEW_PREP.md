# EventHub interview preparation

## Resume bullets

- Built a full-stack ticketing application with React, Express and MySQL, supporting live seat maps, timed reservations, simulated checkout and QR tickets.
- Designed atomic multi-seat reservations using InnoDB row locks, deterministic lock ordering, unique active-seat constraints and idempotent request handling.
- Verified contention and rollback against real MySQL using independent connections and injected SQL failures, and tested multi-user checkout with Playwright.

## DBMS and SQL

1. **Why MySQL here?** The core operation touches a booking and several seats. InnoDB provides transactions across these rows, foreign keys and a unique index for exclusivity.

2. **What is the unit of inventory?** A seat for a specific performance. The same physical label can recur at the same venue for another event because uniqueness covers eventId and label.

3. **Why a junction table?** A booking contains several seats. A seat can be released and booked again. booking_seats preserves that history without storing lists inside a column.

4. **How do you prevent double booking at the database level?** UNIQUE(seatId, active) permits just one row with active=1 for that seat. Duplicate claims fail even if an application check misses a conflict.

5. **Why use NULL on release?** MySQL allows multiple NULL values in that unique index. Reusing 0 would collide with the previous inactive claim.

6. **Which business rules live in code?** The service compares every locked seat's eventId with the requested event and updates status and active flags together. The separate foreign keys alone do not enforce these relationships.

7. **How does the availability join work?** Start with seats and LEFT JOIN only active links, then their bookings. An empty match leaves booking status NULL and the seat visible.

8. **Which indexes support expiration?** The composite bookings(status, expires) index narrows to held rows then ranges over due timestamps. LIMIT bounds each scan.

9. **Why store booking amount?** It records the quoted total independently of later catalog changes. The server multiplies integer rupees by validated quantity.

10. **What causes analytics overcounting?** Joining one booking to three seats produces three copies of its amount. EventHub sums confirmed booking amounts separately and counts occupied seats through links.

11. **Would SUM(DISTINCT amount) fix it?** Two different bookings may legitimately have equal amounts. DISTINCT would collapse valid revenue.

12. **How does parameterization work?** mysql2 execute receives SQL and values separately. The bulk seat insert generates placeholder groups from a bounded row count. Database names come from fixed internal constants.

13. **What is the cost of normalization?** Ticket history joins bookings, events, venues and users plus a label aggregation. It avoids repeated venue metadata but current venue details would appear on old tickets if edited.

14. **How would you investigate slow history queries?** Inspect EXPLAIN with realistic volumes, paginate by descending booking ID and check whether the user index supports that traversal before adding another index.

## Transactions and concurrency

15. **What race does a plain availability check allow?** Both callers can read the same empty result before either writes. The checks alone give neither caller ownership.

16. **Which record do you lock first?** reserve locks the user's primary-key row to serialize retries for that account. It then takes a shared event lock followed by ascending seat locks.

17. **Why lock the seat instead of an existing booking?** Every valid seat has a stable row before any booking exists. It gives contenders a common synchronization point.

18. **Why FOR SHARE on events?** Different users may reserve distinct seats concurrently while the event is open. An update that pauses sales waits until those reservations finish.

19. **What isolation level is used?** Each wrapped transaction selects READ COMMITTED. The occupancy query following a lock wait sees newly committed links.

20. **Does this eliminate all anomalies?** Repeated unlocked reads can change and range queries can see phantoms. Correctness relies on locking specific rows and enforcing uniqueness.

21. **How do you avoid a two-seat deadlock?** Normalize [9,4] and [4,9] to [4,9] and acquire exact row locks in that sequence. Neither transaction can hold 9 while waiting to acquire 4 first.

22. **Can deadlocks still happen?** Foreign keys, secondary indexes and other write paths can create cycles. The wrapper retries the whole transaction after rollback for MySQL errors 1213 and 1205.

23. **Why bound retries?** Persistent contention can exhaust connections and amplify load. The implementation makes up to three attempts with short randomized delays.

24. **How is a multi-seat request atomic?** All checks and inserts run on one connection inside one transaction. Any thrown error triggers rollback, including failures after some links have already been inserted.

25. **How did you actually test rollback?** A temporary test-only trigger rejects the second seat insert. Assertions check that neither link nor the parent identified by the key remains.

26. **How do you know the race used separate sessions?** A third connection locks the target first. The test observes two different process-list IDs waiting on the seat query before releasing the blocker and checking for one 200 and one 409.

27. **Why keep locks short?** Keeping a pooled connection and locks during checkout would consume scarce resources while the user thinks. The committed hold records the deadline instead.

28. **What happens when payment races expiry?** Both paths acquire the same booking lock. The winner evaluates current database time and state. A later worker skips a confirmed row, while a late payment cannot revive an expired hold.

29. **Why check time after acquiring the lock?** A request can arrive before the deadline and wait past it. A separate clock query after the wait avoids basing the decision on request arrival.

30. **Why return an expired result instead of throwing immediately?** The release must commit. The controller converts that committed result to a conflict response afterward.

31. **How are duplicate holds recognized?** A unique account and key pair locates the original booking. The service compares event and sorted seat IDs to reject inconsistent reuse.

32. **Are payment retries safe after a lost response?** A matching key and success flag return the current booking state. The payment primary key permits one attempt per booking. A failed simulation requires reserving again.

33. **What if a commit succeeds and the process dies before emitting?** Database state is durable under normal commit settings. Clients recover through refresh or reconnect. A transactional outbox would close the delivery gap for reliable event processing.

## OS and networking

34. **How can one Node process handle concurrent reservations?** While one handler awaits MySQL I/O, the event loop can run another. InnoDB coordinates the independent server sessions.

35. **Does async mean every task runs on another thread?** JavaScript continuations run on the event loop. Socket readiness uses asynchronous I/O. Async native bcrypt work can occupy libuv workers.

36. **What does a pool limit protect?** The 16-connection limit bounds active database sessions per process. Extra work can queue. Production should bound queue growth and monitor waiting time.

37. **What is the difference between a worker thread and a database connection?** A thread executes instructions. A connection represents a database session with its own transaction state. An awaited connection can stay locked while JavaScript runs elsewhere.

38. **Which deadlock conditions apply?** Exclusive seat locks provide mutual exclusion. Transactions can hold and wait, and callers cannot take each other's locks. Opposite acquisition order could create circular wait. Ordering targets that last condition.

39. **Why use Socket.IO alongside HTTP?** HTTP carries authenticated commands with explicit outcomes. Socket.IO pushes lightweight invalidations to browsers viewing the same show.

40. **How does a WebSocket relate to TCP?** An HTTP upgrade can establish a persistent bidirectional channel over TCP. Socket.IO adds event framing, acknowledgements and reconnection and can also use polling.

41. **Does TCP guarantee every UI update arrives?** Ordering applies to bytes on a live connection. A disconnect can miss application messages. The client rejoins and reloads after acknowledgement.

42. **Why send only the event ID?** The seat view can refetch an authoritative snapshot without exposing customer details. The trade-off is extra reads during a popular sale.

43. **What is the difference between 401, 403 and 409 here?** A missing session returns 401, a failed role or origin check returns 403, and a conflicting claim returns 409.

44. **Why do POST requests need idempotency keys?** A timeout cannot distinguish an unprocessed request from a lost success response. The key connects a retry to the original operation.

45. **How does the development proxy help?** Vite forwards API and socket traffic from the page origin. Browser cookies and exact Origin validation work without separate browser-facing API origins.

## Authentication, OOP and low-level design

46. **Why bcrypt?** It hashes passwords with a salt and tunable work factor. The controller checks the 72-byte input bound before hashing and compares via bcrypt on login.

47. **Where does the role come from?** Registration relies on the customer default. Session middleware reloads the role from users using the verified JWT subject. Admin creation is a seed operation.

48. **How is direct access to another ticket prevented?** The ticket lookup includes userId. Changes check the locked booking owner and allow an explicit admin exception only for cancellation.

49. **Why check Origin with HttpOnly cookies?** Browsers attach cookies automatically. HttpOnly restricts script access to the cookie. Exact Origin checks, JSON writes and SameSite Strict address cross-site requests.

50. **Can logout revoke a copied JWT?** Clearing the cookie ends that browser session. Immediate revocation across clients would require additional state such as token versions.

51. **How does encapsulation appear without classes?** The transaction helper owns connection cleanup and retries. Callers receive a query function bound to that session and cannot accidentally forget to release it through that interface.

52. **Where is dependency injection used?** The expiry job accepts a notify callback. The application supplies Socket.IO delivery, while a unit test could pass a recorder.

53. **How would you apply the Strategy pattern?** Extract a payment provider interface with a simulated implementation and a provider-backed one. Real network calls would require a pending state and reconciliation outside database locks.

54. **What is the state machine's central invariant?** Held and confirmed bookings retain active seat links. Failed, cancelled and expired bookings keep history with released links. Terminal bookings cannot be paid again.

55. **Why use React Context sparingly?** Session identity is shared by navigation and pages. Filters, selected seats and checkout state belong to individual views and reset on navigation.

56. **How do hooks avoid stale updates?** The loader invalidates old effects during cleanup. The seat view removes listeners, closes its socket and clears its refresh interval when leaving.

## High-level design

57. **Why a modular monolith?** A single deployable process keeps booking and payment changes within a local transaction. Modules separate transport, business decisions and SQL without distributed coordination.

58. **What changes with multiple API replicas?** Keep MySQL as the shared authority. Coordinate socket fan-out, rate limits and worker scheduling across instances. Budget total database connections across all replicas.

59. **Which reads can tolerate caching?** Catalog descriptions and static imagery tolerate brief staleness. Reservation decisions must read authoritative locked inventory on the primary.

60. **How would you extend tickets to venue entry?** Verify the signed entry audience, check current confirmation and event, then atomically mark first redemption. Choose per-seat redemption if guests may arrive separately.

61. **What would you measure before scaling?** Track latency percentiles, pool queue time, lock waits, deadlock retries, per-event conflicts and worker backlog. The functional tests establish correctness scenarios without establishing throughput.

62. **What is the biggest trade-off of the current checkout?** One terminal simulated payment keeps transitions easy to reason about. Real processors can report delayed success, so a production design needs provider references, pending states, durable callbacks and refund reconciliation.
