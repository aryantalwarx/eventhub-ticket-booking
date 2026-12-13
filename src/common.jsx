import React, { createContext, useState, useEffect, useCallback } from "react";
export const Session = createContext(null);
export const categories = ["Music", "Comedy", "Sports", "Theatre", "Workshops"];
export const photo = (e) =>
  "/" + (e.id <= 8 ? e.id : 1 + categories.indexOf(e.category)) + ".jpg";
export const date = (time, short = false) =>
  new Date(time).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(!short && { hour: "numeric", minute: "2-digit" }),
    timeZone: "Asia/Kolkata",
  });
export const money = (n) => "₹" + Number(n).toLocaleString("en-IN");
export async function api(path, data, key) {
  const response = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    headers: data
      ? {
          "Content-Type": "application/json",
          ...(key && { "Idempotency-Key": key }),
        }
      : {},
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Please try again");
  return result;
}
export function useData(path) {
  const [version, setVersion] = useState(0),
    [state, set] = useState({});
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => {
    let alive = true;
    api(path)
      .then((data) => alive && set({ path, data }))
      .catch((e) => alive && set({ path, error: e.message }));
    return () => {
      alive = false;
    };
  }, [path, version]);
  const data = state.path === path ? state.data : undefined;
  return [
    data,
    reload,
    data === undefined &&
      (state.path === path && state.error ? (
        <p role="alert">
          {state.error} <button onClick={reload}>Retry</button>
        </p>
      ) : (
        <p role="status">Loading…</p>
      )),
  ];
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return [run, busy, error && <p role="alert">{error}</p>];
}
