import { hasIntakeToken, isLoggedIn, unauthorized } from "@/lib/auth";
import { processIntake } from "@/lib/intake";
import { readIntake } from "@/lib/request";

export const maxDuration = 60;

/**
 * Add a flight from a link, a screenshot, or both.
 * Used by the Add page (login cookie), the iPhone Shortcut and the Gmail script (Bearer INTAKE_TOKEN).
 */
export async function POST(req: Request) {
  if (!hasIntakeToken(req) && !(await isLoggedIn())) return unauthorized();
  try {
    const input = await readIntake(req, "api");
    if (!input.url && !input.text && !input.imageBase64) {
      return Response.json({ error: "Send a Google Flights link, a screenshot, or both." }, { status: 400 });
    }
    const r = await processIntake(input);
    const f = r.flight;
    const price = f.last_price ?? f.initial_price;
    const summary =
      `${r.duplicate ? "Already tracking" : f.status === "needs_review" ? "Added (needs details)" : "Tracking"}: ` +
      `${f.label ?? `${f.origin ?? "?"}→${f.destination ?? "?"} ${f.depart_date ?? ""}`}` +
      (price !== null ? ` — $${Math.round(price)}` : "") +
      (r.warnings.length ? `\n${r.warnings.join("\n")}` : "");
    return Response.json({ ok: true, summary, ...r });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
