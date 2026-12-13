import jwt from "jsonwebtoken";
import { check, query, secret, origin } from "./config.js";
export const cookie = {
  httpOnly: true,
  sameSite: "strict",
  secure: origin.startsWith("https:"),
  path: "/",
};
export async function session(req, res, next) {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET")
    check(
      req.get("origin") === origin && req.is("application/json"),
      "Invalid origin or content type",
      403,
    );
  const token = req.headers.cookie?.match(/(?:^|; *)session=([^;]+)/)?.[1];
  if (token) {
    let id;
    try {
      id = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        audience: "session",
      }).sub;
    } catch {
      return next();
    }
    [req.user] = await query(
      "SELECT id,name,email,role FROM users WHERE id=?",
      [id],
    );
  }
  next();
}
export function auth(req, res, next) {
  check(req.user, "Sign in first", 401);
  next();
}
export function admin(req, res, next) {
  check(req.user.role === "admin", "Admin only", 403);
  next();
}
export function errors(err, req, res, next) {
  if (err.errno === 1062)
    return res.status(409).json({ error: "Already exists or key in use" });
  if (!err.status) console.error(err);
  res
    .status(err.status || 500)
    .json({
      error: err.type
        ? "Invalid request body"
        : err.status
          ? err.message
          : "Server error",
    });
}
