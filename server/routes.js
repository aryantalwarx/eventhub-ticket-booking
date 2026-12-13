import express from "express";
import { rateLimit } from "express-rate-limit";
import { session, auth, admin, cookie } from "./middleware.js";
import * as c from "./controllers.js";
const router = express.Router();
const limit = (limit) =>
  rateLimit({
    limit,
    windowMs: 60000,
    message: { error: "Try again in a minute" },
  });
router.use(
  limit(300),
  express.json({ limit: "16kb" }),
  session,
  (req, res, next) => {
    req.body ??= {};
    next();
  },
);
router.post(["/register", "/login"], limit(20), c.account);
router.get("/me", (req, res) => res.json(req.user || null));
router.post("/logout", (req, res) =>
  res.clearCookie("session", cookie).json(null),
);
router.get("/events", c.events);
router.get("/events/:id", c.detail);
router.use(auth);
router.get(["/bookings", "/bookings/:id"], c.history);
router.post("/bookings", c.hold);
router.post(["/bookings/:id/pay", "/bookings/:id/cancel"], c.change);
router.use(admin);
router.get("/admin", c.dashboard);
router.post(
  ["/venues", "/venues/:venue/remove", "/events", "/events/:id"],
  c.manage,
);
export default router;
