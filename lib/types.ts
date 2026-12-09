export type TripType = "one_way" | "round_trip";
export type Status = "active" | "needs_review" | "archived";

export interface Flight {
  id: number;
  label: string | null;
  trip_type: TripType;
  origin: string | null; // IATA code (SFO) or Google city id (/m/0d6lp)
  destination: string | null;
  depart_date: string | null; // YYYY-MM-DD
  return_date: string | null;
  outbound_flights: string[]; // e.g. ["UA1234", "UA567"]; empty = cheapest option on the route
  return_flights: string[];
  cabin: number; // 1 economy, 2 premium economy, 3 business, 4 first
  adults: number;
  currency: string;
  initial_price: number | null;
  target_price: number | null;
  booked_price: number | null;
  status: Status;
  source: string | null;
  source_url: string | null;
  google_url: string | null;
  notes: string | null;
  last_price: number | null;
  lowest_price: number | null;
  last_checked_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface PriceCheck {
  id: number;
  flight_id: number;
  price: number | null;
  found: boolean;
  error: string | null;
  searches_used: number;
  trigger: string | null;
  checked_at: string;
}

/** What intake (link / screenshot / text) produces before it becomes a Flight. */
export interface ParsedTrip {
  trip_type?: TripType;
  origin?: string;
  destination?: string;
  depart_date?: string;
  return_date?: string;
  outbound_flights?: string[];
  return_flights?: string[];
  cabin?: number;
  adults?: number;
  price_seen?: number;
  currency?: string;
  label?: string;
}

export const CABINS: Record<number, string> = { 1: "Economy", 2: "Premium economy", 3: "Business", 4: "First" };
