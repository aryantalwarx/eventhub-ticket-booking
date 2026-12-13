import React, { useContext, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Routes,
  Route,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { Ticket as Logo, Compass, Tickets, LogOut } from "lucide-react";
import { Session, useData, useAction, api } from "./common";
import Discover from "./Discover";
import { Details, History, Ticket } from "./Booking";
import Admin from "./Admin";
import "./style.css";
function Login({ register }) {
  const { setUser } = useContext(Session),
    navigate = useNavigate(),
    { state } = useLocation();
  const [run, busy, error] = useAction();
  function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    run(async () => {
      const user = await api(register ? "register" : "login", body);
      setUser(user);
      navigate(state?.back || (user.role === "admin" ? "/admin" : "/"));
    });
  }
  return (
    <form className="box narrow" onSubmit={submit}>
      <h2>{register ? "Create account" : "Welcome back"}</h2>
      {register && (
        <label>
          Name
          <input name="name" required maxLength="80" />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength="8"
          placeholder="At least 8 characters"
        />
      </label>
      {error}
      <button className="primary" disabled={busy}>
        {register ? "Register" : "Sign in"}
      </button>
      <Link state={state} to={register ? "/login" : "/register"}>
        {register ? "Sign in instead" : "Create account"}
      </Link>
    </form>
  );
}
function App() {
  const [me, , fallback] = useData("me"),
    [current, setUser] = useState();
  const user = current === undefined ? me : current;
  const navigate = useNavigate(),
    location = useLocation();
  const [run, busy, error] = useAction();
  if (fallback && me === undefined) return fallback;
  return (
    <Session.Provider value={{ user, setUser }}>
      <header>
        <nav className="wrap row">
          <Link className="brand" to="/">
            <Logo />
            Event<span>Hub</span>
          </Link>
          <NavLink to="/">
            <Compass />
            Explore
          </NavLink>
          <NavLink
            to={user ? "/bookings" : "/login"}
            state={{ back: "/bookings" }}
          >
            <Tickets />
            My bookings
          </NavLink>
          {user?.role === "admin" && <NavLink to="/admin">Admin</NavLink>}
          {user ? (
            <button
              aria-label="Sign out"
              title="Sign out"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api("logout", {});
                  setUser(null);
                  navigate("/");
                })
              }
            >
              <LogOut />
            </button>
          ) : (
            <Link className="primary" to="/login">
              Sign in
            </Link>
          )}
        </nav>
      </header>
      <main className="wrap" key={location.pathname}>
        {error}
        <Routes>
          <Route path="/" element={<Discover />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Login register />} />
          <Route path="/events/:id" element={<Details />} />
          <Route path="/bookings" element={user ? <History /> : <Login />} />
          <Route path="/bookings/:id" element={user ? <Ticket /> : <Login />} />
          <Route
            path="/admin"
            element={user?.role === "admin" ? <Admin /> : <Login />}
          />
          <Route
            path="*"
            element={<Link to="/">Page missing · Explore events</Link>}
          />
        </Routes>
      </main>
    </Session.Provider>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
