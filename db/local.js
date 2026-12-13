import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const random = () => randomBytes(32).toString("hex");
const password = random();
const env = readFileSync(".env.example", "utf8")
  .replace("3306", "33307")
  .replace("PASSWORD=replace", "PASSWORD=" + password)
  .replace("replace-with-32-random-bytes-or-more", random())
  .replace("replace-before-seeding", random());
writeFileSync(".env", env, { flag: "wx" });
writeFileSync(
  "init.sql",
  `ALTER USER 'root'@'localhost' IDENTIFIED BY '${password}';`,
);
