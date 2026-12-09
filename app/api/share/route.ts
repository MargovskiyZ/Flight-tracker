import { isLoggedIn } from "@/lib/auth";
import { processIntake } from "@/lib/intake";
import { readIntake } from "@/lib/request";

export const maxDuration = 60;

/** Target of the Android "Share to Flight Tracker" sheet (Web Share Target in manifest.webmanifest). */
export async function POST(req: Request) {
  if (!(await isLoggedIn())) return Response.redirect(new URL("/login?next=/add", req.url), 303);
  try {
    const r = await processIntake(await readIntake(req, "share"));
    const note = encodeURIComponent(r.warnings.join(" ") || (r.duplicate ? "Already tracking this one." : "Added."));
    return Response.redirect(new URL(`/flights/${r.flight.id}?note=${note}`, req.url), 303);
  } catch (e) {
    return Response.redirect(new URL(`/add?error=${encodeURIComponent((e as Error).message)}`, req.url), 303);
  }
}
