import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  MapPin,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Music2,
  Mic,
  Trophy,
  Drama,
  Palette,
  LayoutGrid,
  Search,
  ChevronDown,
  Flame,
} from "lucide-react";
import { categories, photo, date, money, useData } from "./common";
function Hero({ events }) {
  const [i, set] = useState(0);
  const list = events.slice(0, 4),
    e = list[i % list.length];
  return (
    <section
      className="hero"
      style={{
        backgroundImage:
          "linear-gradient(90deg,#100c22f7,#160d26aa 40%,#22002211 85%),linear-gradient(0deg,#11071888,transparent 45%),url(" +
          (e.id === 1 ? "/0.jpg" : photo(e)) +
          ")",
      }}
    >
      <span className="feature">
        <Flame size={15} fill="currentColor" /> Featured event
      </span>
      <h1>{e.title}</h1>
      <div className="row meta">
        <span>
          <CalendarDays />
          {date(e.starts)}
        </span>
        <span>
          <MapPin />
          {e.venue}, {e.city}
        </span>
      </div>
      <Link className="primary" to={"/events/" + e.id}>
        Book tickets <ArrowRight />
      </Link>
      <div className="slides">
        {list.map((item, n) => (
          <button
            key={item.id}
            aria-label={item.title}
            className={n === i ? "dot on" : "dot"}
            onClick={() => set(n)}
          />
        ))}
      </div>
      <div className="arrows row">
        {[-1, 1].map((d) => (
          <button
            key={d}
            aria-label={d === 1 ? "Next" : "Previous"}
            onClick={() => set((i + d + list.length) % list.length)}
          >
            {d === 1 ? <ChevronRight /> : <ChevronLeft />}
          </button>
        ))}
      </div>
    </section>
  );
}
export default function Discover() {
  const [events, , fallback] = useData("events");
  const [search, S] = useState(""),
    [category, C] = useState("All"),
    [city, L] = useState(""),
    [day, D] = useState("");
  if (!events) return fallback;
  const results = events.filter(
    (e) =>
      (!city || city === e.city) &&
      (category === "All" || category === e.category) &&
      (!day ||
        new Date(e.starts).toLocaleDateString("sv-SE", {
          timeZone: "Asia/Kolkata",
        }) === day) &&
      [e.title, e.city, e.venue, e.category]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <>
      {events.length > 0 && <Hero events={events} />}
      <div className="row split heading">
        <h2>Explore events</h2>
        <div className="row filters">
          <label>
            <Search />
            <input
              type="search"
              aria-label="Search events"
              placeholder="Search events…"
              value={search}
              onChange={(e) => S(e.target.value)}
            />
          </label>
          <label>
            <MapPin />
            <select
              aria-label="City"
              value={city}
              onChange={(e) => L(e.target.value)}
            >
              <option value="">All cities</option>
              {[...new Set(events.map((e) => e.city))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <label className="day">
            <CalendarDays />
            {day || "Any date"}
            <input
              type="date"
              aria-label="Date"
              value={day}
              onChange={(e) => D(e.target.value)}
            />
            {day ? (
              <button onClick={() => D("")} aria-label="Clear date">
                ×
              </button>
            ) : (
              <ChevronDown />
            )}
          </label>
        </div>
      </div>
      <div className="tabs row">
        {["All", ...categories].map((cat, i) => {
          const Icon = [LayoutGrid, Music2, Mic, Trophy, Drama, Palette][i];
          return (
            <button
              key={cat}
              aria-pressed={category === cat}
              onClick={() => C(cat)}
            >
              <Icon />
              {cat}
            </button>
          );
        })}
      </div>
      <div className="grid">
        {results.map((e) => (
          <Link className="card" key={e.id} to={"/events/" + e.id}>
            <div
              className="image"
              style={{ backgroundImage: "url(" + photo(e) + ")" }}
            >
              <span>
                {date(e.starts, true)
                  .split(" ")
                  .slice(1, 3)
                  .map((part, i) => (
                    <b key={i}>{part}</b>
                  ))}
              </span>
            </div>
            <div className="info">
              <small>{e.category}</small>
              <h3>{e.title}</h3>
              <p>
                <MapPin />
                {e.venue}, {e.city}
              </p>
              <strong>{money(e.price)}</strong> per seat
            </div>
          </Link>
        ))}
      </div>
      {!results.length && (
        <div className="box">
          No matching events.{" "}
          <button
            onClick={() => {
              D("");
              S("");
              L("");
              C("All");
            }}
          >
            Clear filters
          </button>
        </div>
      )}
    </>
  );
}
