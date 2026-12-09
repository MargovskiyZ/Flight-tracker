import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";

export const COOKIE = "ft_auth";

function digest(s: string) {
  return createHash("sha256").update(`flight-tracker:${s}`).digest("hex");
}

export function sessionValue() {
  const pw = process.env.APP_PASSWORD;
  if (!pw) throw new Error("APP_PASSWORD is not set");
  return digest(pw);
}

function safeEq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPassword(pw: string) {
  const real = process.env.APP_PASSWORD;
  return !!real && safeEq(digest(pw), digest(real));
}

/** True when the browser has a valid login cookie. */
export async function isLoggedIn() {
  const c = (await cookies()).get(COOKIE)?.value;
  return !!c && !!process.env.APP_PASSWORD && safeEq(c, sessionValue());
}

/** True for the iPhone Shortcut / Gmail script (Authorization: Bearer <INTAKE_TOKEN>). */
export function hasIntakeToken(req: Request) {
  const t = process.env.INTAKE_TOKEN;
  const h = req.headers.get("authorization") ?? "";
  const given = h.replace(/^Bearer\s+/i, "") || new URL(req.url).searchParams.get("token") || "";
  return !!t && !!given && safeEq(given, t);
}

export function hasCronSecret(req: Request) {
  const s = process.env.CRON_SECRET;
  const h = req.headers.get("authorization") ?? "";
  return !!s && safeEq(h, `Bearer ${s}`);
}

export const unauthorized = () => Response.json({ error: "Not authorized" }, { status: 401 });
