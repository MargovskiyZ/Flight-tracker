import { getFlight, listFlights, recordCheck } from "./db";
import { priceFlight, searchesLeft, searchesNeeded, type PriceResult } from "./serpapi";
import { sendAlert, type Drop } from "./alerts";
import type { Flight } from "./types";

export interface RefreshSummary {
  checked: number;
  skipped: { id: number; reason: string }[];
  results: { id: number; label: string; price: number | null; previous: number | null; error: string | null }[];
  searchesUsed: number;
  searchesLeft: number | null;
  alertSent: boolean;
}

export function flightName(f: Flight) {
  if (f.label) return f.label;
  const arrow = f.trip_type === "round_trip" ? "⇄" : "→";
  return `${f.origin ?? "?"} ${arrow} ${f.destination ?? "?"} ${f.depart_date ?? ""}`.trim();
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

/**
 * Re-prices flights. With a budget guard: it won't spend searches that would take the account
 * below SERPAPI_RESERVE (default 15), so the free 250 a month can't run dry mid-month.
 */
export async function refreshFlights(opts: { ids?: number[]; trigger: "manual" | "cron" | "intake" }): Promise<RefreshSummary> {
  let flights: Flight[];
  if (opts.ids?.length) {
    flights = (await Promise.all(opts.ids.map(getFlight))).filter(Boolean) as Flight[];
  } else {
    flights = (await listFlights()).filter((f) => f.status === "active");
  }

  const today = new Date().toISOString().slice(0, 10);
  const skipped: RefreshSummary["skipped"] = [];
  const runnable: Flight[] = [];
  for (const f of flights) {
    if (f.status === "archived") skipped.push({ id: f.id, reason: "archived" });
    else if (f.depart_date && f.depart_date < today) skipped.push({ id: f.id, reason: "departed" });
    else runnable.push(f);
  }

  const reserve = Number(process.env.SERPAPI_RESERVE ?? 15);
  let left = await searchesLeft();
  const allowed: Flight[] = [];
  if (left === null) allowed.push(...runnable);
  else {
    // Manual refreshes may dig into the reserve; the daily cron may not.
    let budget = opts.trigger === "cron" ? left - reserve : left;
    // Soonest departures first: they matter most if we run short.
    for (const f of [...runnable].sort((a, b) => (a.depart_date ?? "").localeCompare(b.depart_date ?? ""))) {
      const need = searchesNeeded(f);
      if (budget >= need) {
        allowed.push(f);
        budget -= need;
      } else skipped.push({ id: f.id, reason: "search budget" });
    }
  }

  const priced = await pool(allowed, 4, async (f) => {
    const r: PriceResult = await priceFlight(f);
    await recordCheck(f.id, r, opts.trigger);
    return { f, r };
  });

  const drops: Drop[] = [];
  const minDrop = Number(process.env.ALERT_MIN_DROP ?? 20);
  for (const { f, r } of priced) {
    if (!r.found || r.price === null) continue;
    const prev = f.last_price;
    const hitTarget = f.target_price !== null && r.price <= f.target_price && (prev === null || prev > f.target_price);
    const bigDrop = prev !== null && prev - r.price >= minDrop;
    const belowBooked = f.booked_price !== null && r.price < f.booked_price && (prev === null || prev >= f.booked_price);
    if (hitTarget || bigDrop || belowBooked) {
      drops.push({
        flight: f, price: r.price, previous: prev,
        reason: belowBooked ? "below what you paid" : hitTarget ? "hit your target" : `down $${Math.round(prev! - r.price)}`,
      });
    }
  }
  let alertSent = false;
  if (drops.length && opts.trigger === "cron") alertSent = await sendAlert(drops);

  const used = priced.reduce((s, x) => s + x.r.searches, 0);
  if (left !== null) left -= used;
  return {
    checked: priced.length,
    skipped,
    results: priced.map(({ f, r }) => ({ id: f.id, label: flightName(f), price: r.price, previous: f.last_price, error: r.error })),
    searchesUsed: used,
    searchesLeft: left,
    alertSent,
  };
}
