import { chromium } from "playwright";
import assert from "node:assert/strict";
import { once } from "node:events";
process.env.NODE_ENV = "test";
const url = (process.env.ORIGIN = "http://127.0.0.1:5188");
const { migrate, seed } = await import("../db/setup.js");
const { pool } = await import("../server/config.js");
const { createApp } = await import("../server/index.js");
const app = createApp();
let browser;
try {
  await migrate(true);
  await seed();
  app.http.listen(5188, "127.0.0.1");
  await once(app.http, "listening");
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = async (width) => {
    const p = await browser.newPage({ viewport: { width, height: 950 } });
    p.setDefaultTimeout(9000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto(url);
    await p.getByText("Neon Nights", { exact: true }).first().waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.screenshot({ path: width + ".png" });
    return p;
  };
  const a = await page(1320),
    b = await page(390);
  async function register(p, name) {
    await p.getByText("Sign in", { exact: true }).click();
    await p.getByText("Create account").click();
    await p.getByLabel("Name", { exact: true }).fill(name);
    await p.getByLabel("Email").fill(name + "@example.org");
    await p.getByLabel("Password").fill("browser-example");
    await p.getByText("Register", { exact: true }).click();
    await p.getByText("Book tickets").click();
    await p.getByText("● Live").waitFor();
  }
  await register(a, "Alice");
  await register(b, "Bob");
  async function book(p, seat) {
    await p.getByLabel(seat + " available").click();
    await p.getByText("Reserve seats").click();
    await p.getByText("Pay ₹999").click();
    await p.getByText("Booking confirmed").waitFor();
    await p.locator('img.qr[src^="data:image"]').waitFor();
    await p.reload();
    await p.getByText("Booking confirmed").waitFor();
  }
  await book(a, "A1");
  await b.getByLabel("A1 confirmed").waitFor({ timeout: 4000 });
  await book(b, "A2");
  const admin = await page(1200);
  await admin.getByText("Sign in", { exact: true }).click();
  await admin.getByLabel("Email").fill("admin@eventhub.local");
  await admin.getByLabel("Password").fill(process.env.ADMIN_PASSWORD);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await admin.getByText(/2\/60 sold/).waitFor();
  await admin.getByLabel("Venue name").fill("Campus Hall");
  await admin.getByLabel("City", { exact: true }).fill("Pilani");
  await admin.getByText("Add venue").click();
  await admin
    .locator("select[name=venueId] option")
    .filter({ hasText: "Campus Hall" })
    .waitFor({ state: "attached" });
  await admin
    .getByLabel("Venue", { exact: true })
    .selectOption({ label: "Campus Hall, Pilani" });
  await admin.getByLabel("Title").fill("Campus Fest");
  await admin.getByLabel("Description").fill("Open air");
  await admin.getByLabel("Start in your local time").fill("2035-12-01T16:00");
  await admin.getByLabel("Price in ₹").fill("250");
  await admin.getByText("Publish event").click();
  const fest = admin.locator(".box").filter({ hasText: "Campus Fest" });
  await fest.getByText("Pause sales").click();
  await fest.getByText("Resume sales").waitFor();
  console.log("Admin analytics, venue, publish and pause passed");
  console.log("Two sessions, live seat map, checkout, QR and reload passed");
} finally {
  await browser?.close();
  await app.io.close();
  await pool.end();
}
