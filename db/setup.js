import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
import bcrypt from "bcrypt";
import { database, options, pool, query } from "../server/config.js";
import { addEvent } from "../server/repositories.js";
export async function migrate(reset = false) {
  const c = await mysql.createConnection(options);
  try {
    if (reset && database === "eventhub_test")
      await c.query("DROP DATABASE IF EXISTS eventhub_test");
    await c.query(
      "CREATE DATABASE IF NOT EXISTS " + database + " CHARACTER SET utf8mb4",
    );
    await c.query("USE " + database);
    for (const statement of (
      await readFile(new URL("schema.sql", import.meta.url), "utf8")
    ).split(";")) {
      if (statement.trim()) await c.query(statement);
    }
  } finally {
    await c.end();
  }
}
export async function seed() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 12 || password.startsWith("replace"))
    throw Error("Set ADMIN_PASSWORD (12-72 bytes)");
  await query(
    "INSERT INTO users(name,email,hash,role) VALUES('Organizer','admin@eventhub.local',?,'admin') ON DUPLICATE KEY UPDATE id=id",
    [await bcrypt.hash(password, 10)],
  );
  const shows = [
    [
      "Neon Nights",
      "Music",
      "Mumbai",
      "Jio World Garden",
      "A night of live electronic music, immersive lights and open-air dancing under the Mumbai skyline.",
    ],
    [
      "Off Script",
      "Comedy",
      "Delhi",
      "Kamani Auditorium",
      "Five comics, one microphone and fresh stories from life in the city.",
    ],
    [
      "The Final Whistle",
      "Sports",
      "Bengaluru",
      "Kanteerava Stadium",
      "Catch a floodlit football showdown from the supporters’ stand.",
    ],
    [
      "Between Acts",
      "Theatre",
      "Pune",
      "Balgandharva Theatre",
      "Two siblings return home in this intimate play about memory and belonging.",
    ],
    [
      "Clay & Coffee",
      "Workshops",
      "Mumbai",
      "Studio Kora",
      "Hand-build your own ceramic cup. Materials and coffee included.",
    ],
    [
      "Afterglow",
      "Music",
      "Delhi",
      "Garden of Five Senses",
      "Unwind at a sunset acoustic session with emerging indie artists.",
    ],
    [
      "Crowd Work",
      "Comedy",
      "Pune",
      "The Loft",
      "An improvised evening built around stories from the audience.",
    ],
    [
      "Match Point",
      "Sports",
      "Mumbai",
      "Sports Club",
      "An evening of competitive tennis doubles.",
    ],
  ];
  if ((await query("SELECT id FROM events LIMIT 1")).length) return;
  for (const [
    i,
    [title, category, city, venue, description],
  ] of shows.entries()) {
    const { insertId } = await query(
      "INSERT INTO venues(name,city) VALUES(?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)",
      [venue, city],
    );
    const starts = new Date(Date.now() + (5 + i * 3) * 86400000);
    starts.setUTCHours(14, 0, 0, 0);
    await addEvent(
      [
        insertId,
        title,
        category,
        description,
        starts,
        [999, 499, 750, 599, 899, 699, 399, 550][i],
      ],
      6 + (i % 3),
    );
  }
}
if (import.meta.main) {
  try {
    await migrate();
    if (process.argv.includes("--seed")) await seed();
    console.log(database, "ready");
  } finally {
    await pool.end();
  }
}
