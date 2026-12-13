import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { io } from "socket.io-client";
process.env.NODE_ENV = "test";
const { migrate, seed } = await import("../db/setup.js");
const { query, pool, origin } = await import("../server/config.js");
const { createApp } = await import("../server/index.js");
const { release } = await import("../server/jobs.js");
const app = createApp();

try {
  await migrate(true);
  await seed();
  app.http.listen(0, "127.0.0.1");
  await once(app.http, "listening");
  const base = "http://127.0.0.1:" + app.http.address().port;
  function client() {
    let cookie = "";
    return async (path, data, key = randomUUID(), source = origin) => {
      const r = await fetch(base + "/api/" + path, {
        method: data ? "POST" : "GET",
        headers: {
          cookie,
          origin: source,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(data),
      });
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      const json = await r.json();
      return { status: r.status, ...json };
    };
  }
  const a = client(),
    b = client(),
    admin = client();
  const user = {
    name: "Ada",
    email: "ada@example.org",
    password: "example123",
    role: "admin",
  };
  const hold = (who, ids, k) =>
    who("bookings", { eventId: 1, ids, amount: 1 }, k);
  await test("origin, login, logout, cookie and role boundaries", async () => {
    assert.equal((await a("bookings")).status, 401);
    assert.equal(
      (await a("register", user, undefined, "https://wrong.example")).status,
      403,
    );
    assert.equal((await a("register", user)).role, "customer");
    await a("logout", {});
    assert.equal((await a("admin")).status, 401);
    assert.equal((await a("login", user)).name, "Ada");
    assert.equal((await a("admin")).status, 403);
    assert.equal(
      (await b("register", { ...user, email: "bob@example.org" })).status,
      200,
    );
    await admin("login", {
      email: "admin@eventhub.local",
      password: process.env.ADMIN_PASSWORD,
    });
    assert.equal((await admin("admin")).events.length, 8);
  });
  await test(
    "two independent MySQL waiters, one winner and committed socket update",
    { timeout: 15000 },
    async () => {
      const watcher = io(base, { transports: ["websocket"] });
      try {
        await watcher.timeout(5000).emitWithAck("watch", 1);
        const changed = once(watcher, "changed", {
          signal: AbortSignal.timeout(8000),
        });
        const blocker = await pool.getConnection();
        let race;
        try {
          await blocker.beginTransaction();
          await blocker.query("SELECT id FROM seats WHERE id=1 FOR UPDATE");
          race = Promise.all([hold(a, [1]), hold(b, [1])]);
          let waiting = [];
          for (let i = 0; i < 100 && waiting.length < 2; i++) {
            await new Promise((r) => setTimeout(r, 25));
            waiting = (await query("SHOW FULL PROCESSLIST")).filter((p) =>
              p.Info?.includes("SELECT eventId FROM seats"),
            );
          }
          assert.equal(new Set(waiting.map((p) => p.Id)).size, 2);
        } finally {
          await blocker.rollback();
          blocker.release();
        }
        assert.deepEqual((await race).map((r) => r.status).sort(), [200, 409]);
        assert.deepEqual(await changed, [1]);
        assert.equal((await a("events/1")).seats[0].status, "held");
      } finally {
        watcher.close();
      }
    },
  );
  await test("overlapping batches and rollback after partial insert", async () => {
    const results = await Promise.all([hold(a, [4, 2]), hold(b, [4, 3])]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      (await query("SELECT * FROM booking_seats WHERE seatId BETWEEN 2 AND 4"))
        .length,
      2,
    );
    await pool.query(
      "CREATE TRIGGER abort_batch BEFORE INSERT ON booking_seats FOR EACH ROW BEGIN IF NEW.seatId=6 THEN SIGNAL SQLSTATE '23000' SET MYSQL_ERRNO=1062; END IF; END",
    );
    const key = randomUUID();
    try {
      assert.equal((await hold(a, [5, 6], key)).status, 409);
    } finally {
      await pool.query("DROP TRIGGER abort_batch");
    }
    assert.equal(
      (await query("SELECT * FROM bookings WHERE requestKey=?", [key])).length,
      0,
    );
    assert.equal(
      (await query("SELECT * FROM booking_seats WHERE seatId IN (5,6)")).length,
      0,
    );
  });
  await test("idempotent checkout, price, ownership, persistence, analytics and cancellation", async () => {
    const k = randomUUID(),
      p = randomUUID();
    const [{ id }, retry] = await Promise.all([
      hold(a, [7, 8], k),
      hold(a, [8, 7], k),
    ]);
    assert.ok(id);
    assert.equal(retry.id, id);
    assert.equal((await hold(a, [9], k)).status, 409);
    const path = "bookings/" + id;
    assert.equal((await b(path)).status, 404);
    assert.equal((await b(path + "/pay", { success: true })).status, 404);
    const pay = () => a(path + "/pay", { success: true }, p);
    for (const result of await Promise.all([pay(), pay()]))
      assert.equal(result.status, "confirmed");
    assert.equal(
      (await query("SELECT * FROM payments WHERE bookingId=?", [id])).length,
      1,
    );
    const fresh = client();
    await fresh("login", user);
    assert.ok((await fresh(path)).code);
    assert.equal(
      +(await admin("admin")).stats.find((x) => x.id === 1).revenue,
      1998,
    );
    assert.equal((await a(path + "/cancel", {})).status, "cancelled");
    assert.equal((await hold(b, [7])).status, 200);
  });
  await test("failed payment, worker expiry and late payment release", async () => {
    for (const mode of ["fail", "job", "late"]) {
      const { id } = await hold(a, [10]);
      assert.ok(id);
      if (mode !== "fail")
        await query(
          "UPDATE bookings SET expires=UTC_TIMESTAMP()-INTERVAL 1 SECOND WHERE id=?",
          [id],
        );
      if (mode === "job") await release(app.notify);
      else await a("bookings/" + id + "/pay", { success: mode === "late" });
      assert.equal(
        (await a("bookings/" + id)).status,
        mode === "fail" ? "failed" : "expired",
      );
      assert.equal((await a("events/1")).seats[9].status, null);
    }
  });
} finally {
  await app.io.close();
  await pool.end();
}
