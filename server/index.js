import express from "express";
import { createServer } from "node:http";
import { resolve } from "node:path";
import router from "./routes.js";
import { errors } from "./middleware.js";
import { sockets } from "./sockets.js";
import { schedule } from "./jobs.js";
export function createApp() {
  const app = express(),
    http = createServer(app);
  const { io, notify } = sockets(http);
  app.locals.notify = notify;
  app.use("/api", router, (req, res) => res.sendStatus(404), errors);
  app.use(express.static("dist"));
  app.get("/{*path}", (req, res) => res.sendFile(resolve("dist/index.html")));
  return { http, io, notify };
}
if (import.meta.main) {
  const { http, notify } = createApp();
  schedule(notify);
  http.listen(+process.env.PORT, "127.0.0.1", () =>
    console.log("API listening", process.env.PORT),
  );
  if (process.argv.includes("--dev")) {
    const { createServer } = await import("vite");
    const target = "http://127.0.0.1:" + process.env.PORT;
    const vite = await createServer({
      server: {
        strictPort: true,
        watch: { ignored: ["**/localdb/**"] },
        proxy: { "/api": target, "/socket.io": { target, ws: true } },
        fs: {
          deny: [
            "**/.env*",
            "**/localdb/**",
            "**/*.sql",
            "**/*.pem",
            "**/*.key",
            "**/.git/**",
          ],
        },
      },
    });
    await vite.listen();
    vite.printUrls();
  }
}
