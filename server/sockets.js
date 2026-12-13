import { Server } from "socket.io";
import { origin } from "./config.js";
export function sockets(http) {
  const io = new Server(http, {
    allowRequest: (req, cb) =>
      cb(null, !req.headers.origin || req.headers.origin === origin),
  });
  io.on("connection", (socket) =>
    socket.on("watch", (id, ack) => {
      if (!Number.isSafeInteger(id) || typeof ack !== "function") return;
      if (socket.data.room) socket.leave(socket.data.room);
      socket.data.room = "event:" + id;
      socket.join(socket.data.room);
      ack();
    }),
  );
  function notify({ eventId }) {
    if (eventId) io.to("event:" + eventId).emit("changed", eventId);
  }
  return { io, notify };
}
