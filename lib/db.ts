import { neon } from "@neondatabase/serverless";
import type { Flight, PriceCheck } from "./types";

let _sql: ReturnType<typeof neon> | null = null;
function sql() {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Add a Neon database in Vercel > Storage.");
    _sql = neon(url);
  }
  return _sql;
}

let schemaReady: Promise<void> | null = null;
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const q = sql();
      await q`CREATE TABLE IF NOT EXISTS flights (
        id SERIAL PRIMARY KEY,
        label TEXT,
        trip_type TEXT NOT NULL DEFAULT 'one_way',
        origin TEXT,
        destination TEXT,
        depart_date DATE,
        return_date DATE,
        outbound_flights TEXT[] NOT NULL DEFAULT '{}',
        return_flights TEXT[] NOT NULL DEFAULT '{}',
        cabin INT NOT NULL DEFAULT 1,
        adults INT NOT NULL DEFAULT 1,
        currency TEXT NOT NULL DEFAULT 'USD',
        initial_price NUMERIC,
        target_price NUMERIC,
        booked_price NUMERIC,
        status TEXT NOT NULL DEFAULT 'active',
        source TEXT,
        source_url TEXT,
        google_url TEXT,
        notes TEXT,
        last_price NUMERIC,
        lowest_price NUMERIC,
        last_checked_at TIMESTAMPTZ,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await q`CREATE TABLE IF NOT EXISTS price_checks (
        id SERIAL PRIMARY KEY,
        flight_id INT NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
        price NUMERIC,
        found BOOLEAN NOT NULL,
        error TEXT,
        searches_used INT NOT NULL DEFAULT 0,
        trigger TEXT,
        checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await q`CREATE INDEX IF NOT EXISTS price_checks_flight_idx ON price_checks(flight_id, checked_at)`;
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const date = (v: unknown) =>
  v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
const ts = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());

function toFlight(r: Record<string, unknown>): Flight {
  return {
    id: Number(r.id),
    label: (r.label as string) ?? null,
    trip_type: r.trip_type as Flight["trip_type"],
    origin: (r.origin as string) ?? null,
    destination: (r.destination as string) ?? null,
    depart_date: date(r.depart_date),
    return_date: date(r.return_date),
    outbound_flights: (r.outbound_flights as string[]) ?? [],
    return_flights: (r.return_flights as string[]) ?? [],
    cabin: Number(r.cabin),
    adults: Number(r.adults),
    currency: r.currency as string,
    initial_price: num(r.initial_price),
    target_price: num(r.target_price),
    booked_price: num(r.booked_price),
    status: r.status as Flight["status"],
    source: (r.source as string) ?? null,
    source_url: (r.source_url as string) ?? null,
    google_url: (r.google_url as string) ?? null,
    notes: (r.notes as string) ?? null,
    last_price: num(r.last_price),
    lowest_price: num(r.lowest_price),
    last_checked_at: ts(r.last_checked_at),
    last_error: (r.last_error as string) ?? null,
    created_at: ts(r.created_at)!,
  };
}

type Rows = Record<string, unknown>[];

export async function listFlights(includeArchived = false): Promise<Flight[]> {
  await ensureSchema();
  const rows = (includeArchived
    ? await sql()`SELECT * FROM flights ORDER BY depart_date NULLS LAST, id`
    : await sql()`SELECT * FROM flights WHERE status <> 'archived' ORDER BY depart_date NULLS LAST, id`) as Rows;
  return rows.map(toFlight);
}

export async function getFlight(id: number): Promise<Flight | null> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM flights WHERE id = ${id}`) as Rows;
  return rows[0] ? toFlight(rows[0]) : null;
}

export type FlightInput = Partial<Omit<Flight, "id" | "created_at">>;

export async function createFlight(f: FlightInput): Promise<Flight> {
  await ensureSchema();
  const rows = (await sql()`INSERT INTO flights
    (label, trip_type, origin, destination, depart_date, return_date, outbound_flights, return_flights,
     cabin, adults, currency, initial_price, target_price, status, source, source_url, notes)
    VALUES (${f.label ?? null}, ${f.trip_type ?? "one_way"}, ${f.origin ?? null}, ${f.destination ?? null},
     ${f.depart_date ?? null}, ${f.return_date ?? null}, ${f.outbound_flights ?? []}, ${f.return_flights ?? []},
     ${f.cabin ?? 1}, ${f.adults ?? 1}, ${f.currency ?? "USD"}, ${f.initial_price ?? null}, ${f.target_price ?? null},
     ${f.status ?? "active"}, ${f.source ?? null}, ${f.source_url ?? null}, ${f.notes ?? null})
    RETURNING *`) as Rows;
  return toFlight(rows[0]);
}

const EDITABLE = [
  "label", "trip_type", "origin", "destination", "depart_date", "return_date", "outbound_flights",
  "return_flights", "cabin", "adults", "currency", "target_price", "booked_price", "status", "notes",
] as const;

export async function updateFlight(id: number, patch: FlightInput): Promise<Flight | null> {
  const cur = await getFlight(id);
  if (!cur) return null;
  const n: Record<string, unknown> = { ...cur };
  for (const k of EDITABLE) if (k in patch) n[k] = (patch as Record<string, unknown>)[k];
  const rows = (await sql()`UPDATE flights SET
    label=${n.label as string | null}, trip_type=${n.trip_type as string}, origin=${n.origin as string | null},
    destination=${n.destination as string | null}, depart_date=${n.depart_date as string | null},
    return_date=${n.return_date as string | null}, outbound_flights=${n.outbound_flights as string[]},
    return_flights=${n.return_flights as string[]}, cabin=${n.cabin as number}, adults=${n.adults as number},
    currency=${n.currency as string}, target_price=${n.target_price as number | null},
    booked_price=${n.booked_price as number | null}, status=${n.status as string}, notes=${n.notes as string | null}
    WHERE id=${id} RETURNING *`) as Rows;
  return toFlight(rows[0]);
}

export async function deleteFlight(id: number) {
  await ensureSchema();
  await sql()`DELETE FROM flights WHERE id = ${id}`;
}

export async function recordCheck(
  flightId: number,
  r: { price: number | null; found: boolean; error: string | null; searches: number; googleUrl: string | null },
  trigger: string,
) {
  await ensureSchema();
  await sql()`INSERT INTO price_checks (flight_id, price, found, error, searches_used, trigger)
    VALUES (${flightId}, ${r.price}, ${r.found}, ${r.error}, ${r.searches}, ${trigger})`;
  if (r.found && r.price !== null) {
    await sql()`UPDATE flights SET last_price=${r.price}, last_checked_at=now(), last_error=NULL,
      lowest_price = LEAST(COALESCE(lowest_price, ${r.price}), ${r.price}),
      initial_price = COALESCE(initial_price, ${r.price}),
      google_url = COALESCE(${r.googleUrl}, google_url)
      WHERE id=${flightId}`;
  } else {
    await sql()`UPDATE flights SET last_checked_at=now(), last_error=${r.error ?? "Flight not found in results"},
      google_url = COALESCE(${r.googleUrl}, google_url) WHERE id=${flightId}`;
  }
}

export async function listChecks(flightId: number, limit = 120): Promise<PriceCheck[]> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM price_checks WHERE flight_id=${flightId}
    ORDER BY checked_at DESC LIMIT ${limit}`) as Rows;
  return rows
    .map((r) => ({
      id: Number(r.id),
      flight_id: Number(r.flight_id),
      price: num(r.price),
      found: Boolean(r.found),
      error: (r.error as string) ?? null,
      searches_used: Number(r.searches_used),
      trigger: (r.trigger as string) ?? null,
      checked_at: ts(r.checked_at)!,
    }))
    .reverse();
}

/** Recent prices for every flight, for the sparklines on the dashboard. */
export async function recentPricesByFlight(days = 45): Promise<Record<number, number[]>> {
  await ensureSchema();
  const rows = (await sql()`SELECT flight_id, price FROM price_checks
    WHERE found AND price IS NOT NULL AND checked_at > now() - make_interval(days => ${days})
    ORDER BY checked_at`) as Rows;
  const out: Record<number, number[]> = {};
  for (const r of rows) (out[Number(r.flight_id)] ??= []).push(Number(r.price));
  return out;
}

export async function searchesUsedThisMonth(): Promise<number> {
  await ensureSchema();
  const rows = (await sql()`SELECT COALESCE(SUM(searches_used),0) AS n FROM price_checks
    WHERE checked_at >= date_trunc('month', now())`) as Rows;
  return Number(rows[0].n);
}
