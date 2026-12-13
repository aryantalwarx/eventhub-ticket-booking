import React, { useContext, useState, useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { io } from "socket.io-client";
import QR from "qrcode";
import { Session, api, date, money, photo, useData, useAction } from "./common";
export function Details() {
  const { id } = useParams(),
    navigate = useNavigate(),
    { user } = useContext(Session);
  const [event, reload, fallback] = useData("events/" + id);
  const [selected, set] = useState([]),
    [live, online] = useState(false);
  const [run, busy, error] = useAction();
  const key = useRef(null);
  useEffect(() => {
    const socket = io();
    socket.on("connect", () =>
      socket.emit("watch", +id, () => {
        online(true);
        reload();
      }),
    );
    socket.on("disconnect", () => online(false));
    socket.on("changed", reload);
    const timer = setInterval(reload, 30000);
    return () => {
      socket.removeAllListeners();
      socket.close();
      clearInterval(timer);
    };
  }, [id, reload]);
  if (!event) return fallback;
  const chosen = event.seats.filter(
    (s) => selected.includes(s.id) && !s.status,
  );
  function toggle(s) {
    key.current = null;
    set([
      ...chosen.filter((x) => x !== s).map((x) => x.id),
      ...(chosen.includes(s) ? [] : [s.id]),
    ]);
  }
  function reserve() {
    run(async () => {
      key.current ??= crypto.randomUUID();
      try {
        const b = await api(
          "bookings",
          { eventId: +id, ids: chosen.map((s) => s.id) },
          key.current,
        );
        navigate("/bookings/" + b.id);
      } catch (e) {
        reload();
        throw e;
      }
    });
  }
  return (
    <div className="columns">
      <article className="box">
        <img className="cover" src={photo(event)} alt="" />
        <small>{event.category}</small>
        <h2>{event.title}</h2>
        <p>
          {date(event.starts)} IST
          <br />
          {event.venue}, {event.city}
        </p>
        {event.description}
      </article>
      <section className="box">
        <div className="row split">
          <h2>Choose seats</h2>
          <small>{live ? "● Live" : "Connecting…"}</small>
        </div>
        <div className="stage">STAGE</div>
        <div className="seats">
          {event.seats.map((s) => (
            <button
              key={s.id}
              className={s.status || ""}
              aria-pressed={chosen.includes(s)}
              aria-label={s.label + " " + (s.status || "available")}
              disabled={
                busy ||
                !!s.status ||
                (!chosen.includes(s) && chosen.length >= 10)
              }
              onClick={() => toggle(s)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="legend row">
          {["Available", "Selected", "Held", "Confirmed"].map((v) => (
            <span key={v}>
              <i className={v.toLowerCase()} />
              {v}
            </span>
          ))}
        </div>
        {selected.length !== chosen.length && (
          <p role="alert">Some seats are no longer available.</p>
        )}
        <p>
          {chosen.map((s) => s.label).join(", ") || "Select up to 10 seats"} ·{" "}
          {money(event.price)} each
        </p>
        <div className="row split">
          <h3>Total {money(chosen.length * event.price)}</h3>
          {user ? (
            <button
              className="primary"
              disabled={busy || !chosen.length}
              onClick={reserve}
            >
              Reserve seats
            </button>
          ) : (
            <Link
              className="primary"
              state={{ back: "/events/" + id }}
              to="/login"
            >
              Sign in to reserve
            </Link>
          )}
        </div>
        {error}
      </section>
    </div>
  );
}
function Summary({ b }) {
  return (
    <>
      <small>
        {b.status} · #{b.id}
      </small>
      <h2>{b.title}</h2>
      <p>
        {date(b.starts)} IST
        <br />
        {b.venue}, {b.city}
      </p>
      <strong>
        Seats {b.labels} · {money(b.amount)}
      </strong>
    </>
  );
}
export function History() {
  const [rows, , fallback] = useData("bookings");
  return (
    <>
      <h2>My bookings</h2>
      {fallback}
      {rows?.length === 0 && (
        <p>
          No bookings yet. <Link to="/">Explore events</Link>
        </p>
      )}
      {rows?.map((b) => (
        <Link key={b.id} className="box row split" to={"/bookings/" + b.id}>
          <div>
            <Summary b={b} />
          </div>
          View →
        </Link>
      ))}
    </>
  );
}
export function Ticket() {
  const { id } = useParams(),
    path = "bookings/" + id;
  const [b, reload, fallback] = useData(path);
  const [seconds, set] = useState(null),
    [qr, image] = useState("");
  const [run, busy, error] = useAction(),
    keys = useRef({});
  useEffect(() => {
    if (!b) return;
    if (b.code) QR.toDataURL(b.code, { width: 220 }).then(image);
    if (b.status !== "held") return;
    const end = Date.now() + Date.parse(b.expires) - Date.parse(b.serverTime);
    function tick() {
      set(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    }
    tick();
    const timer = setInterval(tick, 500),
      refresh = setInterval(reload, 10000);
    return () => {
      clearInterval(timer);
      clearInterval(refresh);
    };
  }, [b, reload]);
  if (!b) return fallback;
  function update(action, success) {
    run(async () => {
      const k = (keys.current[success] ??= crypto.randomUUID());
      try {
        await api(path + "/" + action, { success }, k);
      } finally {
        reload();
      }
    });
  }
  return (
    <article className="box narrow">
      <h1>
        {b.status === "held"
          ? "Checkout"
          : b.code
            ? "Booking confirmed"
            : "Booking " + b.status}
      </h1>
      <Summary b={b} />
      {b.code && (
        <>
          <img
            className="qr"
            src={qr || undefined}
            alt="Signed ticket QR code"
          />
          <p>Digital ticket for {b.customer}</p>
        </>
      )}
      {b.status === "held" && (
        <>
          <h2>
            {seconds === null
              ? "…"
              : seconds
                ? Math.floor(seconds / 60) +
                  ":" +
                  String(seconds % 60).padStart(2, "0") +
                  " remaining"
                : "Reservation expired"}
          </h2>
          <p>Simulated payment · No money will be charged.</p>
          <div className="row">
            <button
              className="primary"
              disabled={busy || !seconds}
              onClick={() => update("pay", true)}
            >
              Pay {money(b.amount)}
            </button>
            <button
              disabled={busy || !seconds}
              onClick={() => update("pay", false)}
            >
              Simulate failure
            </button>
          </div>
        </>
      )}
      {["held", "confirmed"].includes(b.status) && (
        <p>
          <button
            disabled={busy}
            onClick={() => confirm("Release these seats?") && update("cancel")}
          >
            Cancel booking
          </button>
        </p>
      )}
      {error}
      <hr />
      <Link to="/bookings">My bookings →</Link>
    </article>
  );
}
