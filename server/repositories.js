import { query, transaction } from "./config.js";
export const catalog =
  "SELECT e.*, v.name venue,v.city FROM events e JOIN venues v ON v.id=e.venueId ";
export const tickets = `SELECT b.id,b.eventId,b.status,b.amount,b.expires,UTC_TIMESTAMP(3) serverTime,e.title,e.starts,e.category,v.name venue,v.city,u.name customer,
 (SELECT GROUP_CONCAT(s.label ORDER BY s.id SEPARATOR ', ') FROM booking_seats bs JOIN seats s ON s.id=bs.seatId WHERE bs.bookingId=b.id) labels
 FROM bookings b JOIN events e ON e.id=b.eventId JOIN venues v ON v.id=e.venueId JOIN users u ON u.id=b.userId `;
export function layout(id) {
  return query(
    `SELECT s.id,s.label,b.status FROM seats s LEFT JOIN booking_seats bs ON bs.seatId=s.id AND bs.active=1 LEFT JOIN bookings b ON b.id=bs.bookingId WHERE s.eventId=? ORDER BY s.id`,
    [id],
  );
}
export function addEvent(fields, rows) {
  return transaction(async (q) => {
    const { insertId } = await q(
      "INSERT INTO events(venueId,title,category,description,starts,price) VALUES(?,?,?,?,?,?)",
      fields,
    );
    const labels = Array.from({ length: rows * 10 }, (_, i) => [
      insertId,
      String.fromCharCode(65 + Math.floor(i / 10)) + (1 + (i % 10)),
    ]);
    await q(
      "INSERT INTO seats(eventId,label) VALUES " +
        labels.map(() => "(?,?)").join(","),
      labels.flat(),
    );
    return insertId;
  });
}
export const analytics = `SELECT e.id,COUNT(s.id) capacity,COUNT(IF(b.status='confirmed',1,NULL)) sold,
 (SELECT COALESCE(SUM(amount),0) FROM bookings WHERE eventId=e.id AND status='confirmed') revenue
 FROM events e JOIN seats s ON e.id=s.eventId LEFT JOIN booking_seats bs ON bs.seatId=s.id AND bs.active=1
 LEFT JOIN bookings b ON b.id=bs.bookingId GROUP BY e.id`;
