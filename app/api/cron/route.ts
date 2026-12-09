import { hasCronSecret, unauthorized } from "@/lib/auth";
import { refreshFlights } from "@/lib/refresh";

export const maxDuration = 60;

/** Called once a day by Vercel Cron (see vercel.json). */
export async function GET(req: Request) {
  if (!hasCronSecret(req)) return unauthorized();
  try {
    return Response.json(await refreshFlights({ trigger: "cron" }));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
