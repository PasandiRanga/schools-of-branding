import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { one, q } from "./db.js";

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}
export type User = { id: string; email: string; name: string; role: "admin" | "member" | "staff"; owner: boolean };

const COOKIE = "sob_session";
const DAYS = 30;
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

const kdf = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((res, rej) => scrypt(pw.normalize(), salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw: unknown) {
  if (typeof pw !== "string" || pw.length < 10) throw new HttpError(400, "Use at least 10 characters for the password.");
  if (pw.length > 200) throw new HttpError(400, "That password is too long.");
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await kdf(pw, salt)).toString("base64")}`;
}
const DUMMY = `${Buffer.alloc(16).toString("base64")}.${Buffer.alloc(64).toString("base64")}`;
export async function checkPassword(pw: unknown, stored?: string) {
  const [salt, key] = (stored ?? DUMMY).split(".").map((x) => Buffer.from(x, "base64"));
  const ok = timingSafeEqual(await kdf(String(pw ?? "").slice(0, 200), salt), key);
  return ok && Boolean(stored);
}
export const sameSecret = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));

/** Allows `max` tries per 15 minutes for each key. */
export async function limit(key: string, max: number) {
  const k = sha(key);
  await q(`delete from attempts where at < now() - interval '1 day'`);
  const r = await one(
    `with n as (insert into attempts (key) values ($1))
     select count(*)::int c from attempts where key = $1 and at > now() - interval '15 minutes'`, [k]);
  if (r!.c >= max) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
}

const cookie = (value: string, age: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.VERCEL ? "; Secure" : ""}`;

export async function startSession(userId: string) {
  const t = newToken();
  await q(`delete from sessions where expires_at < now()`);
  await q(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + $3 * interval '1 day')`, [sha(t), userId, DAYS]);
  return cookie(t, DAYS * 86400);
}
const tokenOf = (req: Request) => new RegExp(`(?:^|; )${COOKIE}=([\\w-]+)`).exec(req.headers.get("cookie") ?? "")?.[1];
export async function endSession(req: Request) {
  const t = tokenOf(req);
  if (t) await q(`delete from sessions where token_hash = $1`, [sha(t)]);
  return cookie("", 0);
}
export async function currentUser(req: Request): Promise<User | null> {
  const t = tokenOf(req);
  if (!t) return null;
  return ((await one(
    `select u.id, u.email, u.name, u.role, u.owner from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`, [sha(t)])) as User) ?? null;
}
