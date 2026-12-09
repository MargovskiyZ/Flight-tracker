/**
 * Prices a tracked flight with SerpApi's Google Flights engine.
 *
 * One-way: 1 search. Find the option whose flight numbers match, take its price.
 * Round trip: the first search lists outbound options, each priced as the cheapest round trip that
 * starts with it. If you're tracking a specific return flight, a second search (with that outbound's
 * departure_token) lists return options priced as the full round trip. So 1–2 searches.
 * No flight numbers saved = track the cheapest option on that route and date.
 */
import type { Flight } from "./types";

const API = "https://serpapi.com/search.json";

export interface PriceResult {
  price: number | null;
  found: boolean;
  error: string | null;
  searches: number;
  googleUrl: string | null;
  matched?: string[];
}

interface Segment {
  flight_number?: string;
}
interface Option {
  flights?: Segment[];
  price?: number;
  departure_token?: string;
}
interface SerpResponse {
  error?: string;
  best_flights?: Option[];
  other_flights?: Option[];
  search_metadata?: { google_flights_url?: string; status?: string };
}

export const normFlightNo = (s: string) => s.replace(/[\s-]/g, "").toUpperCase().replace(/^([A-Z0-9]{2})0+(\d)/, "$1$2");

const optionFlights = (o: Option) => (o.flights ?? []).map((s) => normFlightNo(s.flight_number ?? ""));

/** The option whose flights are exactly the tracked ones, or the cheapest if none tracked. */
export function pickOption(options: Option[], wanted: string[]): Option | null {
  const priced = options.filter((o) => typeof o.price === "number");
  if (!wanted.length) return priced.sort((a, b) => a.price! - b.price!)[0] ?? null;
  const w = wanted.map(normFlightNo);
  const exact = priced.filter((o) => {
    const f = optionFlights(o);
    return f.length === w.length && f.every((x, i) => x === w[i]);
  });
  if (exact.length) return exact.sort((a, b) => a.price! - b.price!)[0];
  // Same flights in another order, or the saved list is a subset (e.g. only the first leg was read).
  const loose = priced.filter((o) => {
    const f = optionFlights(o);
    return w.every((x) => f.includes(x));
  });
  return loose.sort((a, b) => a.price! - b.price!)[0] ?? null;
}

async function search(params: Record<string, string>): Promise<SerpResponse> {
  const key = process.env.SERPAPI_KEY;
  if (!key) throw new Error("SERPAPI_KEY is not set");
  const url = `${API}?${new URLSearchParams({ ...params, engine: "google_flights", api_key: key })}`;
  const res = await fetch(url, { cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as SerpResponse;
  if (!res.ok || j.error) throw new Error(j.error || `SerpApi HTTP ${res.status}`);
  return j;
}

export function searchesNeeded(f: Flight) {
  return f.trip_type === "round_trip" && f.return_flights.length ? 2 : 1;
}

export async function priceFlight(f: Flight): Promise<PriceResult> {
  if (!f.origin || !f.destination || !f.depart_date || (f.trip_type === "round_trip" && !f.return_date)) {
    return { price: null, found: false, error: "Missing route or dates; edit the flight.", searches: 0, googleUrl: null };
  }
  const today = new Date().toISOString().slice(0, 10);
  if (f.depart_date < today) {
    return { price: null, found: false, error: "Departure date has passed.", searches: 0, googleUrl: null };
  }
  const base: Record<string, string> = {
    departure_id: f.origin,
    arrival_id: f.destination,
    outbound_date: f.depart_date,
    type: f.trip_type === "round_trip" ? "1" : "2",
    travel_class: String(f.cabin || 1),
    adults: String(f.adults || 1),
    currency: f.currency || "USD",
    hl: "en",
    gl: "us",
  };
  if (f.trip_type === "round_trip") base.return_date = f.return_date!;

  let searches = 0;
  try {
    const first = await search(base);
    searches++;
    const googleUrl = first.search_metadata?.google_flights_url ?? null;
    const outOpts = [...(first.best_flights ?? []), ...(first.other_flights ?? [])];
    const out = pickOption(outOpts, f.outbound_flights);
    if (!out) {
      return {
        price: null, found: false, searches, googleUrl,
        error: f.outbound_flights.length
          ? `Outbound ${f.outbound_flights.join("+")} not in results (sold out, rescheduled, or different fare class).`
          : "No flights found for this route and date.",
      };
    }
    if (f.trip_type !== "round_trip" || !f.return_flights.length) {
      return { price: out.price!, found: true, error: null, searches, googleUrl, matched: optionFlights(out) };
    }
    if (!out.departure_token) {
      return { price: null, found: false, searches, googleUrl, error: "Google gave no return options for this outbound." };
    }
    const second = await search({ ...base, departure_token: out.departure_token });
    searches++;
    const retOpts = [...(second.best_flights ?? []), ...(second.other_flights ?? [])];
    const ret = pickOption(retOpts, f.return_flights);
    if (!ret) {
      return {
        price: null, found: false, searches, googleUrl,
        error: `Return ${f.return_flights.join("+")} not offered with this outbound.`,
      };
    }
    return {
      price: ret.price!, found: true, error: null, searches,
      googleUrl: second.search_metadata?.google_flights_url ?? googleUrl,
      matched: [...optionFlights(out), ...optionFlights(ret)],
    };
  } catch (e) {
    return { price: null, found: false, error: (e as Error).message, searches: Math.max(searches, 1), googleUrl: null };
  }
}

/** Searches left this month from SerpApi's account endpoint (calling it is free). */
export async function searchesLeft(): Promise<number | null> {
  const key = process.env.SERPAPI_KEY;
  if (!key) return null;
  try {
    const r = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(key)}`, { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    const v = j.total_searches_left ?? j.plan_searches_left;
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
}
