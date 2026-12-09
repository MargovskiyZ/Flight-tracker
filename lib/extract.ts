/**
 * Reads a screenshot (or pasted text) of a flight with a vision model and returns the trip.
 * Uses Gemini when GEMINI_API_KEY is set (free tier), otherwise Claude when ANTHROPIC_API_KEY is set.
 */
import type { ParsedTrip } from "./types";

function prompt() {
  const today = new Date().toISOString().slice(0, 10);
  return `You read flight search results and itineraries (usually Google Flights screenshots).
Today is ${today}. Return ONLY a JSON object with these keys (omit any you cannot read):
{
  "trip_type": "one_way" | "round_trip",
  "origin": "3-letter IATA airport code of the first departure",
  "destination": "3-letter IATA airport code of the outbound's final arrival",
  "depart_date": "YYYY-MM-DD",
  "return_date": "YYYY-MM-DD (round trips only)",
  "outbound_flights": ["flight numbers of the outbound, airline code + number, e.g. UA1234"],
  "return_flights": ["same for the return flight"],
  "cabin": 1 for economy (incl. basic economy), 2 premium economy, 3 business, 4 first,
  "adults": number of passengers,
  "price_seen": total price shown as a number (no currency symbol),
  "currency": "USD",
  "label": "short name like 'SFO→JFK Mar 3 (UA)'"
}
Rules: dates without a year are the next occurrence on or after today. If the screenshot shows a list of
many flights, describe the one that is selected or highlighted, or the first one if none is.
Only include flight numbers you can actually see; do not guess them from the airline and times.
A price labelled "round trip" means trip_type is round_trip.`;
}

function parseJson(text: string): ParsedTrip {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("Model did not return JSON");
  const o = JSON.parse(m[0]);
  const clean = (a: unknown) =>
    Array.isArray(a) ? a.map((s) => String(s).replace(/\s+/g, "").toUpperCase()).filter(Boolean) : undefined;
  return {
    trip_type: o.trip_type === "round_trip" ? "round_trip" : o.trip_type === "one_way" ? "one_way" : undefined,
    origin: o.origin ? String(o.origin).toUpperCase() : undefined,
    destination: o.destination ? String(o.destination).toUpperCase() : undefined,
    depart_date: o.depart_date || undefined,
    return_date: o.return_date || undefined,
    outbound_flights: clean(o.outbound_flights),
    return_flights: clean(o.return_flights),
    cabin: o.cabin ? Number(o.cabin) : undefined,
    adults: o.adults ? Number(o.adults) : undefined,
    price_seen: o.price_seen != null && !isNaN(Number(o.price_seen)) ? Number(o.price_seen) : undefined,
    currency: o.currency || undefined,
    label: o.label || undefined,
  };
}

export function visionConfigured() {
  return !!(process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY);
}

export async function extractTrip(input: { imageBase64?: string; mimeType?: string; text?: string }): Promise<ParsedTrip> {
  if (process.env.GEMINI_API_KEY) return gemini(input);
  if (process.env.ANTHROPIC_API_KEY) return claude(input);
  throw new Error("Screenshot reading is off: set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY.");
}

async function gemini({ imageBase64, mimeType, text }: { imageBase64?: string; mimeType?: string; text?: string }) {
  const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const parts: unknown[] = [{ text: prompt() }];
  if (text) parts.push({ text: `Text from the message:\n${text.slice(0, 8000)}` });
  if (imageBase64) parts.push({ inline_data: { mime_type: mimeType || "image/png", data: imageBase64 } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", temperature: 0 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json();
  const out = j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  return parseJson(out);
}

async function claude({ imageBase64, mimeType, text }: { imageBase64?: string; mimeType?: string; text?: string }) {
  const content: unknown[] = [];
  if (imageBase64)
    content.push({ type: "image", source: { type: "base64", media_type: mimeType || "image/png", data: imageBase64 } });
  if (text) content.push({ type: "text", text: `Text from the message:\n${text.slice(0, 8000)}` });
  content.push({ type: "text", text: prompt() });
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      max_tokens: 800,
      messages: [{ role: "user", content }],
    }),
  });
  if (!res.ok) throw new Error(`Claude error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json();
  return parseJson(j.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "");
}
