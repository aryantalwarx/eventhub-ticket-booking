import { transaction, check } from "./config.js";
const conflict = (ok, msg) => check(ok, msg, 409);
export function reserve(userId, eventId, ids, key) {
  return transaction(async (q) => {
    // Serialize retries from one account, even before the booking exists.
    await q("SELECT id FROM users WHERE id=? FOR UPDATE", [userId]);
    const [old] = await q(
      "SELECT id,eventId FROM bookings WHERE userId=? AND requestKey=?",
      [userId, key],
    );
    if (old) {
      const seats = await q(
        "SELECT seatId FROM booking_seats WHERE bookingId=? ORDER BY seatId",
        [old.id],
      );
      conflict(
        old.eventId === eventId &&
          seats.map((s) => s.seatId).join() === ids.join(),
        "Key already used",
      );
      return { id: old.id };
    }
    const [event] = await q(
      "SELECT price FROM events WHERE id=? AND published AND starts>UTC_TIMESTAMP() FOR SHARE",
      [eventId],
    );
    conflict(event, "Sales closed");
    for (const id of ids) {
      const [seat] = await q(
        "SELECT eventId FROM seats WHERE id=? FOR UPDATE",
        [id],
      );
      check(seat?.eventId === eventId, "Invalid seat");
      conflict(
        !(
          await q(
            "SELECT bookingId FROM booking_seats WHERE seatId=? AND active=1",
            [id],
          )
        ).length,
        "Seat unavailable. Please select again.",
      );
    }
    const { insertId: id } = await q(
      "INSERT INTO bookings(userId,eventId,requestKey,amount,expires) SELECT ?,?,?,?,LEAST(starts,UTC_TIMESTAMP(3)+INTERVAL 5 MINUTE) FROM events WHERE id=? AND starts>UTC_TIMESTAMP(3)",
      [userId, eventId, key, event.price * ids.length, eventId],
    );
    conflict(id, "Sales closed");
    for (const seatId of ids)
      await q("INSERT INTO booking_seats(bookingId,seatId) VALUES(?,?)", [
        id,
        seatId,
      ]);
    return { id, eventId };
  });
}
export function transition(id, action, user, key, success) {
  return transaction(async (q) => {
    const [b] = await q("SELECT * FROM bookings WHERE id=? FOR UPDATE", [id]);
    check(
      b &&
        (action === "expire" ||
          b.userId === user.id ||
          (action === "cancel" && user.role === "admin")),
      "Booking not found",
      404,
    );
    if (action === "pay") {
      const [old] = await q("SELECT * FROM payments WHERE bookingId=?", [id]);
      if (old) {
        conflict(
          old.requestKey === key && Boolean(old.success) === success,
          "Payment already processed",
        );
        return { id, status: b.status };
      }
    }
    if (action === "expire" && b.status !== "held") return {};
    if (action === "cancel" && b.status === "cancelled")
      return { id, status: b.status };
    conflict(
      b.status === "held" || (action === "cancel" && b.status === "confirmed"),
      "Booking is " + b.status,
    );
    // Read database time after waiting for the row lock.
    const [clock] = await q(
      "SELECT ?<=UTC_TIMESTAMP(3) expired,starts<=UTC_TIMESTAMP(3) started FROM events WHERE id=?",
      [b.expires, b.eventId],
    );
    let status;
    if (b.status === "held" && clock.expired) status = "expired";
    else if (action === "expire") return {};
    else if (action === "cancel") {
      conflict(!clock.started, "Event already started");
      status = "cancelled";
    } else {
      await q(
        "INSERT INTO payments(bookingId,requestKey,success) VALUES(?,?,?)",
        [id, key, success],
      );
      status = success ? "confirmed" : "failed";
    }
    await q("UPDATE bookings SET status=? WHERE id=?", [status, id]);
    if (status !== "confirmed")
      await q("UPDATE booking_seats SET active=NULL WHERE bookingId=?", [id]);
    return { id, status, eventId: b.eventId };
  });
}
