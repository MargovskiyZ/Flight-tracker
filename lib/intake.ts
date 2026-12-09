import { createFlight, getFlight, listFlights } from "./db";
import { extractTrip, visionConfigured } from "./extract";
import { isGoogleFlightsUrl, parseGoogleFlightsUrl } from "./gflights-url";
import { refreshFlights } from "./refresh";
import { normFlightNo } from "./serpapi";
import type { Flight, ParsedTrip } from "./types";

export interface IntakeInput {
  text?: string;
  url?: string;
  imageBase64?: string;
  mimeType?: string;
  source: string; // "web", "share", "shortcut", "email"
  checkNow?: boolean;
}

export interface IntakeResult {
  flight: Flight;
  duplicate: boolean;
  warnings: string[];
}

const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;

/** Follows share links (google.com/travel/flights/s/…, goo.gl, g.co) to the full URL with tfs=. */
async function resolve(url: string): Promise<string> {
  if (/[?&]tfs=/.test(url)) return url;
  let cur = url;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(cur, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0" } }).catch(() => null);
    const loc = res?.headers.get("location");
    if (!res || !loc || res.status < 300 || res.status >= 400) {
      // Some short links redirect with a meta refresh instead of a Location header.
      const body = res && res.status === 200 ? await res.text().catch(() => "") : "";
      const meta = body.match(/https:\/\/www\.google\.[a-z.]+\/travel\/flights[^"'\s<>]*tfs=[^"'\s<>]+/);
      return meta ? meta[0].replace(/&amp;/g, "&") : cur;
    }
    cur = new URL(loc, cur).toString();
    if (/[?&]tfs=/.test(cur)) return cur;
  }
  return cur;
}

function merge(primary: ParsedTrip, fallback: ParsedTrip): ParsedTrip {
  const out: ParsedTrip = { ...fallback };
  for (const [k, v] of Object.entries(primary)) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

const VALID_PLACE = /^([A-Z]{3}|\/m\/[0-9a-z_]+|\/g\/[0-9a-z_]+)$/;
const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isComplete(t: ParsedTrip) {
  return (
    !!t.origin && VALID_PLACE.test(t.origin) &&
    !!t.destination && VALID_PLACE.test(t.destination) &&
    !!t.depart_date && VALID_DATE.test(t.depart_date) &&
    (t.trip_type !== "round_trip" || (!!t.return_date && VALID_DATE.test(t.return_date)))
  );
}

function sameTrip(f: Flight, t: ParsedTrip) {
  const eq = (a: string[], b?: string[]) => a.map(normFlightNo).join() === (b ?? []).map(normFlightNo).join();
  return (
    f.status !== "archived" &&
    f.origin === t.origin && f.destination === t.destination &&
    f.depart_date === t.depart_date && (f.return_date ?? undefined) === (t.return_date ?? undefined) &&
    eq(f.outbound_flights, t.outbound_flights) && eq(f.return_flights, t.return_flights)
  );
}

export async function processIntake(input: IntakeInput): Promise<IntakeResult> {
  const warnings: string[] = [];
  const text = [input.url, input.text].filter(Boolean).join("\n");
  const urls = [...new Set(text.match(URL_RE) ?? [])];
  const gUrls = urls.filter(isGoogleFlightsUrl);

  let fromUrl: ParsedTrip = {};
  let sourceUrl: string | undefined;
  for (const u of gUrls) {
    const full = await resolve(u);
    const parsed = parseGoogleFlightsUrl(full);
    if (parsed) {
      fromUrl = parsed;
      sourceUrl = full;
      break;
    }
  }
  if (gUrls.length && !sourceUrl) warnings.push("Couldn't read the Google Flights link.");

  let fromModel: ParsedTrip = {};
  const textWithoutUrls = (input.text ?? "").replace(URL_RE, "").trim();
  const needModel = !!input.imageBase64 || (!sourceUrl && textWithoutUrls.length > 20);
  if (needModel) {
    if (!visionConfigured()) warnings.push("Screenshot reading isn't set up (add GEMINI_API_KEY).");
    else {
      try {
        fromModel = await extractTrip({ imageBase64: input.imageBase64, mimeType: input.mimeType, text: textWithoutUrls || undefined });
      } catch (e) {
        warnings.push(`Couldn't read the screenshot: ${(e as Error).message}`);
      }
    }
  }

  // The link is exact for route, dates and cabin; the screenshot often adds the flight numbers and the price seen.
  const trip = merge(fromUrl, fromModel);
  if (!trip.trip_type) trip.trip_type = trip.return_date ? "round_trip" : "one_way";

  const existing = isComplete(trip) ? (await listFlights()).find((f) => sameTrip(f, trip)) : undefined;
  if (existing) return { flight: existing, duplicate: true, warnings };

  const complete = isComplete(trip);
  if (!complete) warnings.push("Some details are missing. Open the flight to fill them in.");
  if (complete && !trip.outbound_flights?.length)
    warnings.push("No flight numbers found, so this tracks the cheapest flight on that route and date.");

  let flight = await createFlight({
    label: trip.label ?? null,
    trip_type: trip.trip_type,
    origin: trip.origin ?? null,
    destination: trip.destination ?? null,
    depart_date: trip.depart_date && VALID_DATE.test(trip.depart_date) ? trip.depart_date : null,
    return_date: trip.trip_type === "round_trip" && trip.return_date && VALID_DATE.test(trip.return_date) ? trip.return_date : null,
    outbound_flights: (trip.outbound_flights ?? []).map(normFlightNo),
    return_flights: trip.trip_type === "round_trip" ? (trip.return_flights ?? []).map(normFlightNo) : [],
    cabin: trip.cabin && trip.cabin >= 1 && trip.cabin <= 4 ? trip.cabin : 1,
    adults: trip.adults && trip.adults > 0 ? trip.adults : 1,
    currency: trip.currency ?? "USD",
    initial_price: trip.price_seen ?? null,
    status: complete ? "active" : "needs_review",
    source: input.source,
    source_url: sourceUrl ?? urls[0] ?? null,
  });

  if (complete && input.checkNow !== false) {
    const r = await refreshFlights({ ids: [flight.id], trigger: "intake" }).catch(() => null);
    const res = r?.results[0];
    if (res?.error) warnings.push(res.error);
    flight = (await getFlight(flight.id)) ?? flight;
  }
  return { flight, duplicate: false, warnings };
}
