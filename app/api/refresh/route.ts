import { hasIntakeToken, isLoggedIn, unauthorized } from "@/lib/auth";
import { refreshFlights } from "@/lib/refresh";

export const maxDuration = 60;

/** The Refresh button. Body: {} for every active flight, or {"ids":[3]} for one. */
export async function POST(req: Request) {
  if (!hasIntakeToken(req) && !(await isLoggedIn())) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : undefined;
  try {
    return Response.json(await refreshFlights({ ids, trigger: "manual" }));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
