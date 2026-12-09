import { COOKIE } from "@/lib/auth";

export async function POST() {
  return new Response(null, {
    status: 303,
    headers: { location: "/login", "set-cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` },
  });
}
