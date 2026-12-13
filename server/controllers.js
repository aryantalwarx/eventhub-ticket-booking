import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { check, query, secret } from "./config.js";
import { cookie } from "./middleware.js";
import {
  catalog,
  tickets,
  layout,
  addEvent,
  analytics,
} from "./repositories.js";
import { reserve, transition } from "./services.js";
function string(value, max = 80) {
  check(typeof value === "string" && value.trim() && value.length <= max);
  return value.trim();
}
function number(n, max = 2147483647) {
  check(Number.isInteger(n) && n > 0 && n <= max);
  return n;
}
function key(req) {
  const k = req.get("Idempotency-Key");
  check(k && /^[\w-]{12,80}$/.test(k), "Invalid idempotency key");
  return k;
}
export async function account(req, res) {
  const email = string(req.body.email, 180).toLowerCase(),
    password = req.body.password;
  check(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      typeof password === "string" &&
      password.length >= 8 &&
      Buffer.byteLength(password) <= 72,
    "Use a valid email and password of 8–72 bytes",
  );
  if (req.path === "/register")
    await query("INSERT INTO users(name,email,hash) VALUES(?,?,?)", [
      string(req.body.name),
      email,
      await bcrypt.hash(password, 10),
    ]);
  const [user] = await query("SELECT * FROM users WHERE email=?", [email]);
  check(
    user && (await bcrypt.compare(password, user.hash)),
    "Incorrect credentials",
    401,
  );
  delete user.hash;
  res
    .cookie(
      "session",
      jwt.sign({ sub: user.id }, secret, {
        expiresIn: "8h",
        audience: "session",
      }),
      { ...cookie, maxAge: 28800000 },
    )
    .json(user);
}
export async function events(req, res) {
  res.json(
    await query(
      catalog + " WHERE published AND starts>UTC_TIMESTAMP() ORDER BY starts",
    ),
  );
}
export async function detail(req, res) {
  const id = number(+req.params.id);
  const [event] = await query(catalog + " WHERE e.id=? AND published", [id]);
  check(event, "Event unavailable", 404);
  res.json({ ...event, seats: await layout(id) });
}
function respond(req, res, result) {
  req.app.locals.notify(result);
  if (result.status === "expired")
    return res.status(409).json({ error: "Reservation expired" });
  res.json(result);
}
export async function hold(req, res) {
  const { eventId, ids } = req.body;
  check(
    Array.isArray(ids) &&
      ids.length &&
      ids.length <= 10 &&
      new Set(ids).size === ids.length,
  );
  respond(
    req,
    res,
    await reserve(
      req.user.id,
      number(eventId),
      ids.map((x) => number(x)).sort((a, b) => a - b),
      key(req),
    ),
  );
}
export async function change(req, res) {
  const pay = req.path.endsWith("/pay");
  if (pay) check(typeof req.body.success === "boolean");
  respond(
    req,
    res,
    await transition(
      number(+req.params.id),
      pay ? "pay" : "cancel",
      req.user,
      pay ? key(req) : null,
      req.body.success,
    ),
  );
}
export async function history(req, res) {
  if (!req.params.id)
    return res.json(
      await query(tickets + " WHERE b.userId=? ORDER BY b.id DESC", [
        req.user.id,
      ]),
    );
  const [b] = await query(tickets + " WHERE b.id=? AND b.userId=?", [
    number(+req.params.id),
    req.user.id,
  ]);
  check(b, "Booking not found", 404);
  if (b.status === "confirmed")
    b.code = jwt.sign({ ticket: b.id }, secret, { audience: "entry" });
  res.json(b);
}
export async function dashboard(req, res) {
  res.json({
    venues: await query("SELECT * FROM venues"),
    events: await query(catalog + " ORDER BY starts"),
    stats: await query(analytics),
    bookings: await query(tickets + " ORDER BY b.id DESC"),
  });
}
export async function manage(req, res) {
  const b = req.body;
  if (req.params.id) {
    check(typeof b.published === "boolean");
    const eventId = number(+req.params.id);
    const result = await query("UPDATE events SET published=? WHERE id=?", [
      b.published,
      eventId,
    ]);
    check(result.affectedRows, "Missing event", 404);
    req.app.locals.notify({ eventId });
  } else if (req.path === "/venues") {
    await query("INSERT INTO venues(name,city) VALUES(?,?)", [
      string(b.name),
      string(b.city),
    ]);
  } else if (req.params.venue) {
    const r = await query(
      "DELETE FROM venues WHERE id=? AND NOT EXISTS(SELECT 1 FROM events WHERE venueId=?)",
      [number(+req.params.venue), +req.params.venue],
    );
    check(r.affectedRows, "Venue missing or in use", 409);
  } else {
    check(
      ["Music", "Comedy", "Sports", "Theatre", "Workshops"].includes(
        b.category,
      ),
    );
    const starts = new Date(b.starts);
    check(
      starts > Date.now() && starts.getUTCFullYear() < 9999,
      "Choose a future date",
    );
    check(
      (await query("SELECT id FROM venues WHERE id=?", [number(b.venueId)]))
        .length,
      "Invalid venue",
    );
    await addEvent(
      [
        b.venueId,
        string(b.title, 100),
        b.category,
        string(b.description, 600),
        starts,
        number(b.price, 1000000),
      ],
      number(b.rows, 20),
    );
  }
  res.json({ ok: true });
}
