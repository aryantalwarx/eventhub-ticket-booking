import React from "react";
import { useData, useAction, money, api, categories, date } from "./common";
export default function Admin() {
  const [data, reload, fallback] = useData("admin"),
    [run, busy, error] = useAction();
  if (!data) return fallback;
  function save(path, body, form) {
    run(async () => {
      await api(path, body);
      form?.reset();
      reload();
    });
  }
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      b = Object.fromEntries(new FormData(form));
    if (b.title) {
      for (const field of ["venueId", "price", "rows"])
        b[field] = Number(b[field]);
      b.starts = new Date(b.starts).toISOString();
    }
    save(form.getAttribute("name"), b, form);
  }
  return (
    <>
      <h2>Organizer dashboard</h2>
      <p>
        Confirmed revenue{" "}
        <strong>
          {money(data.stats.reduce((sum, x) => sum + Number(x.revenue), 0))}
        </strong>
      </p>
      {error}
      <div className="columns">
        <section className="box">
          <h3>Venues</h3>
          <form name="venues" onSubmit={submit}>
            <input
              required
              name="name"
              placeholder="Venue name"
              aria-label="Venue name"
            />
            <input required name="city" aria-label="City" placeholder="City" />
            <button disabled={busy}>Add venue</button>
          </form>
          {data.venues.map((v) => (
            <p key={v.id}>
              {v.name}, {v.city}{" "}
              {!data.events.some((e) => e.venueId === v.id) && (
                <button onClick={() => save("venues/" + v.id + "/remove", {})}>
                  Remove
                </button>
              )}
            </p>
          ))}
        </section>
        <form className="box" name="events" onSubmit={submit}>
          <h3>New event</h3>
          <input name="title" placeholder="Title" aria-label="Title" required />
          <textarea
            name="description"
            placeholder="Description"
            aria-label="Description"
            required
          />
          <select name="category" aria-label="Category">
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select name="venueId" required aria-label="Venue">
            {data.venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}, {v.city}
              </option>
            ))}
          </select>
          <label>
            Start in your local time
            <input type="datetime-local" name="starts" required />
          </label>
          <label>
            Price in ₹<input type="number" name="price" required min="1" />
          </label>
          <label>
            Rows of ten
            <input
              type="number"
              name="rows"
              min="1"
              max="20"
              defaultValue="6"
              required
            />
          </label>
          <button className="primary" disabled={busy}>
            Publish event
          </button>
        </form>
      </div>
      <h2>Sales & occupancy</h2>
      {data.events.map((e) => {
        const s = data.stats.find((x) => x.id === e.id);
        return (
          <div key={e.id} className="box row split">
            <strong>
              {e.title} · {date(e.starts)}
            </strong>
            {s && (
              <span>
                {s.sold}/{s.capacity} sold ·{" "}
                {Math.round((100 * s.sold) / s.capacity)}% · {money(s.revenue)}
              </span>
            )}
            <button
              disabled={busy}
              onClick={() =>
                save("events/" + e.id, { published: !e.published })
              }
            >
              {e.published ? "Pause sales" : "Resume sales"}
            </button>
          </div>
        );
      })}
      <h2>Bookings</h2>
      {!data.bookings.length && <p>No bookings yet</p>}
      {data.bookings.map((b) => (
        <div className="box row split" key={b.id}>
          #{b.id} · {b.customer} · {b.title} · {b.labels} · {b.status}
          {["held", "confirmed"].includes(b.status) && (
            <button
              disabled={busy}
              onClick={() =>
                confirm("Cancel booking?") &&
                save("bookings/" + b.id + "/cancel", {})
              }
            >
              Cancel
            </button>
          )}
        </div>
      ))}
    </>
  );
}

