import mysql from "mysql2/promise";
const env = process.env;
export const options = {
  host: env.DB_HOST,
  port: Number(env.DB_PORT),
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  timezone: "Z",
  connectionLimit: 16,
  allowPublicKeyRetrieval: env.DB_HOST === "127.0.0.1",
};
export const database = env.NODE_ENV === "test" ? "eventhub_test" : "eventhub";
export const pool = mysql.createPool({ ...options, database });
export const origin = env.ORIGIN,
  secret = env.JWT_SECRET;
if (!origin || !secret || secret.length < 32)
  throw Error("Configure .env first");
export function check(ok, message = "Invalid input", status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export async function query(sql, args = [], connection = pool) {
  return (await connection.execute(sql, args))[0];
}
export async function transaction(work) {
  for (let attempt = 0; ; attempt++) {
    const c = await pool.getConnection();
    try {
      await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await c.beginTransaction();
      const result = await work((sql, args) => query(sql, args, c));
      await c.commit();
      return result;
    } catch (e) {
      await c.rollback();
      if (attempt >= 2 || ![1213, 1205].includes(e.errno)) throw e;
    } finally {
      c.release();
    }
    await new Promise((resolve) =>
      setTimeout(resolve, 10 + Math.random() * 50),
    );
  }
}
