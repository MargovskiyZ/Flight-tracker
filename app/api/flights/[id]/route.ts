import { isLoggedIn, unauthorized } from "@/lib/auth";
import { deleteFlight, updateFlight, type FlightInput } from "@/lib/db";
import { normFlightNo } from "@/lib/serpapi";

type Ctx = { params: Promise<{ id: string }> };

const list = (v: unknown) =>
  (Array.isArray(v) ? v : String(v ?? "").split(/[,+\s]+/)).map((s) => normFlightNo(String(s))).filter(Boolean);
const numOrNull = (v: unknown) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const strOrNull = (v: unknown) => (v === "" || v === null || v === undefined ? null : String(v).trim());

export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isLoggedIn())) return unauthorized();
  const id = Number((await params).id);
  const b = await req.json();
  const p: FlightInput = {};
  if ("label" in b) p.label = strOrNull(b.label);
  if ("trip_type" in b) p.trip_type = b.trip_type === "round_trip" ? "round_trip" : "one_way";
  if ("origin" in b) p.origin = strOrNull(b.origin)?.toUpperCase() ?? null;
  if ("destination" in b) p.destination = strOrNull(b.destination)?.toUpperCase() ?? null;
  if ("depart_date" in b) p.depart_date = strOrNull(b.depart_date);
  if ("return_date" in b) p.return_date = strOrNull(b.return_date);
  if ("outbound_flights" in b) p.outbound_flights = list(b.outbound_flights);
  if ("return_flights" in b) p.return_flights = list(b.return_flights);
  if ("cabin" in b) p.cabin = Number(b.cabin) || 1;
  if ("adults" in b) p.adults = Number(b.adults) || 1;
  if ("target_price" in b) p.target_price = numOrNull(b.target_price);
  if ("booked_price" in b) p.booked_price = numOrNull(b.booked_price);
  if ("status" in b && ["active", "needs_review", "archived"].includes(b.status)) p.status = b.status;
  if ("notes" in b) p.notes = strOrNull(b.notes);
  if (p.trip_type === "one_way") {
    p.return_date = null;
    p.return_flights = [];
  }
  const f = await updateFlight(id, p);
  return f ? Response.json(f) : Response.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  if (!(await isLoggedIn())) return unauthorized();
  await deleteFlight(Number((await params).id));
  return Response.json({ ok: true });
}
