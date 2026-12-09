/**
 * Reads a Google Flights link and pulls out the trip.
 *
 * Google Flights keeps the whole search in the `tfs` query parameter: a base64url-encoded
 * protobuf. Its layout isn't documented, so this decoder reads the protobuf generically and
 * then picks fields by the layout people have reverse-engineered, with fallbacks that look
 * for anything shaped like an airport code, a date or a flight number.
 *
 *   top level:   3 = one leg (repeated), 8 = passengers, 9 = cabin, 19 = trip type (1 RT, 2 OW)
 *   each leg:    2 = date, 4 = a selected flight segment (repeated), 13 = from, 14 = to
 *   airport:     2 = IATA code or Google city id
 */
import type { ParsedTrip } from "./types";

type Field = { num: number; wt: number; v: number | Uint8Array };

function readVarint(b: Uint8Array, p: number): [number, number] {
  let result = 0;
  let mul = 1;
  for (let i = 0; i < 10; i++) {
    if (p >= b.length) throw new Error("eof");
    const byte = b[p++];
    result += (byte & 0x7f) * mul;
    if (!(byte & 0x80)) return [result, p];
    mul *= 128;
  }
  throw new Error("bad varint");
}

function parseMessage(b: Uint8Array): Field[] {
  const out: Field[] = [];
  let p = 0;
  while (p < b.length) {
    let key: number;
    [key, p] = readVarint(b, p);
    const num = Math.floor(key / 8);
    const wt = key & 7;
    if (num < 1) throw new Error("bad field");
    if (wt === 0) {
      let v: number;
      [v, p] = readVarint(b, p);
      out.push({ num, wt, v });
    } else if (wt === 2) {
      let len: number;
      [len, p] = readVarint(b, p);
      if (p + len > b.length) throw new Error("bad length");
      out.push({ num, wt, v: b.subarray(p, p + len) });
      p += len;
    } else if (wt === 1) {
      p += 8;
      out.push({ num, wt, v: 0 });
    } else if (wt === 5) {
      p += 4;
      out.push({ num, wt, v: 0 });
    } else throw new Error("bad wire type");
  }
  if (p !== b.length) throw new Error("trailing bytes");
  return out;
}

function tryParse(b: Uint8Array): Field[] | null {
  try {
    const f = parseMessage(b);
    return f.length ? f : null;
  } catch {
    return null;
  }
}

const dec = new TextDecoder("utf-8", { fatal: true });
function asString(v: Field["v"]): string | null {
  if (typeof v === "number") return null;
  try {
    const s = dec.decode(v);
    return /^[\x20-\x7e]+$/.test(s) ? s : null;
  } catch {
    return null;
  }
}

/** Every printable string inside a message, at any depth, in order. */
function strings(fields: Field[], depth = 0): string[] {
  const out: string[] = [];
  for (const f of fields) {
    if (f.wt !== 2) continue;
    const s = asString(f.v);
    if (s !== null) out.push(s);
    else if (depth < 4) {
      const sub = tryParse(f.v as Uint8Array);
      if (sub) out.push(...strings(sub, depth + 1));
    }
  }
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const AIRPORT = /^([A-Z]{3}|\/m\/[0-9a-z_]+|\/g\/[0-9a-z_]+)$/;
const AIRLINE = /^[A-Z0-9]{2}$/;
const FLIGHT_NO = /^\d{1,4}$/;

function airportOf(fields: Field[], num: number): string | undefined {
  const f = fields.find((x) => x.num === num && x.wt === 2);
  if (!f) return undefined;
  const sub = tryParse(f.v as Uint8Array);
  const found = (sub ? strings(sub) : [asString(f.v) ?? ""]).find((s) => AIRPORT.test(s));
  return found;
}

/** Flight numbers from a segment message, e.g. ["UA", "1234"] -> "UA1234". */
function flightNumberOf(seg: Field[]): string | null {
  const ss = strings(seg);
  const airline = ss.find((s) => AIRLINE.test(s) && !/^\d+$/.test(s));
  const number = ss.find((s) => FLIGHT_NO.test(s));
  return airline && number ? `${airline}${number}` : null;
}

interface Leg {
  date?: string;
  from?: string;
  to?: string;
  flights: string[];
}

function parseLeg(b: Uint8Array): Leg | null {
  const fields = tryParse(b);
  if (!fields) return null;
  const leg: Leg = { flights: [] };
  for (const f of fields) {
    if (f.wt !== 2) continue;
    const s = asString(f.v);
    if (s && DATE.test(s) && !leg.date) leg.date = s;
  }
  leg.from = airportOf(fields, 13);
  leg.to = airportOf(fields, 14);
  for (const f of fields) {
    if (f.wt !== 2 || f.num === 13 || f.num === 14) continue;
    if (asString(f.v) !== null) continue;
    const sub = tryParse(f.v as Uint8Array);
    if (!sub) continue;
    const fn = flightNumberOf(sub);
    if (fn) leg.flights.push(fn);
  }
  // Fallback when the airports are not in fields 13 / 14.
  if (!leg.from || !leg.to) {
    const codes = strings(fields).filter((s) => AIRPORT.test(s));
    leg.from ??= codes[0];
    leg.to ??= codes.find((c) => c !== leg.from);
  }
  return leg.date || leg.from ? leg : null;
}

function varints(f: Field): number[] {
  if (f.wt === 0) return [f.v as number];
  if (f.wt !== 2) return [];
  const out: number[] = [];
  const b = f.v as Uint8Array;
  let p = 0;
  try {
    while (p < b.length) {
      let v: number;
      [v, p] = readVarint(b, p);
      out.push(v);
    }
  } catch {
    return [];
  }
  return out;
}

export function decodeTfs(tfs: string): ParsedTrip | null {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(Buffer.from(tfs.replace(/\s/g, ""), "base64url"));
  } catch {
    return null;
  }
  const top = tryParse(bytes);
  if (!top) return null;

  const legs = top.filter((f) => f.num === 3 && f.wt === 2).map((f) => parseLeg(f.v as Uint8Array)).filter(Boolean) as Leg[];
  if (!legs.length) return null;

  const tripField = top.find((f) => f.num === 19 && f.wt === 0)?.v as number | undefined;
  const cabin = top.find((f) => f.num === 9 && f.wt === 0)?.v as number | undefined;
  const pax = top.filter((f) => f.num === 8).flatMap(varints);
  const adults = pax.filter((p) => p === 1).length;

  const isRoundTrip = tripField === 1 || (tripField === undefined && legs.length === 2);
  const out: ParsedTrip = {
    trip_type: isRoundTrip ? "round_trip" : "one_way",
    origin: legs[0].from,
    destination: legs[0].to,
    depart_date: legs[0].date,
    outbound_flights: legs[0].flights,
  };
  if (isRoundTrip && legs[1]) {
    out.return_date = legs[1].date;
    out.return_flights = legs[1].flights;
  }
  if (cabin && cabin >= 1 && cabin <= 4) out.cabin = cabin;
  if (adults > 0) out.adults = adults;
  return out;
}

/** Older / text-style links: ?q=Flights to JFK from SFO on 2026-03-03 through 2026-03-10 */
function decodeQuery(q: string): ParsedTrip | null {
  const from = q.match(/\bfrom\s+([A-Z]{3})\b/)?.[1];
  const to = q.match(/\bto\s+([A-Z]{3})\b/)?.[1];
  const dates = q.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
  if (!from && !to && !dates.length) return null;
  const oneWay = /one[\s-]?way/i.test(q) || dates.length < 2;
  return {
    trip_type: oneWay ? "one_way" : "round_trip",
    origin: from,
    destination: to,
    depart_date: dates[0],
    return_date: oneWay ? undefined : dates[1],
  };
}

export function isGoogleFlightsUrl(u: string) {
  return /google\.[a-z.]+\/(travel\/)?flights/i.test(u) || /goo\.gl|g\.co/i.test(u);
}

export function parseGoogleFlightsUrl(raw: string): ParsedTrip | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const tfs = url.searchParams.get("tfs");
  if (tfs) {
    const t = decodeTfs(tfs);
    if (t) {
      const curr = url.searchParams.get("curr");
      if (curr) t.currency = curr.toUpperCase();
      return t;
    }
  }
  const q = url.searchParams.get("q");
  if (q) return decodeQuery(q);
  // Hash-style links: #flt=SFO.JFK.2026-03-03*JFK.SFO.2026-03-10
  const flt = url.hash.match(/flt=([^;&]+)/)?.[1];
  if (flt) {
    const legs = decodeURIComponent(flt).split("*").map((l) => l.split("."));
    return {
      trip_type: legs.length > 1 ? "round_trip" : "one_way",
      origin: legs[0][0],
      destination: legs[0][1],
      depart_date: legs[0][2],
      return_date: legs[1]?.[2],
    };
  }
  return null;
}

/** Test helper: builds a tfs string in the same layout. */
export function encodeTfsForTest(t: {
  legs: { date: string; from: string; to: string; flights?: [string, string][] }[];
  trip: 1 | 2;
  cabin?: number;
  adults?: number;
}): string {
  const varint = (n: number) => {
    const out: number[] = [];
    while (n > 127) {
      out.push((n & 0x7f) | 0x80);
      n = Math.floor(n / 128);
    }
    out.push(n);
    return out;
  };
  const len = (num: number, payload: number[]) => [...varint(num * 8 + 2), ...varint(payload.length), ...payload];
  const str = (num: number, s: string) => len(num, [...Buffer.from(s)]);
  const vi = (num: number, v: number) => [...varint(num * 8), ...varint(v)];
  const msg: number[] = [];
  for (const leg of t.legs) {
    const l: number[] = [...str(2, leg.date)];
    for (const [al, no] of leg.flights ?? []) {
      l.push(...len(4, [...str(1, leg.from), ...str(2, leg.date), ...str(3, leg.to), ...str(5, al), ...str(6, no)]));
    }
    l.push(...len(13, [...vi(1, 1), ...str(2, leg.from)]));
    l.push(...len(14, [...vi(1, 1), ...str(2, leg.to)]));
    msg.push(...len(3, l));
  }
  for (let i = 0; i < (t.adults ?? 1); i++) msg.push(...vi(8, 1));
  msg.push(...vi(9, t.cabin ?? 1));
  msg.push(...vi(19, t.trip));
  return Buffer.from(msg).toString("base64url");
}
