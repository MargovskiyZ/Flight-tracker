"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sparkline } from "./Sparkline";
import { ago, money, shortDate } from "@/lib/format";
import { CABINS, type Flight } from "@/lib/types";

const needed = (f: Flight) => (f.trip_type === "round_trip" && f.return_flights.length ? 2 : 1);

export function Dashboard({
  flights,
  sparks,
  searchesLeft,
}: {
  flights: Flight[];
  sparks: Record<number, number[]>;
  searchesLeft: number | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | "all" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const active = flights.filter((f) => f.status === "active" && (!f.depart_date || f.depart_date >= today));
  const review = flights.filter((f) => f.status === "needs_review");
  const past = flights.filter((f) => f.status === "active" && f.depart_date && f.depart_date < today);
  const cost = active.reduce((s, f) => s + needed(f), 0);

  async function refresh(ids?: number[]) {
    setBusy(ids ? ids[0] : "all");
    setMsg(null);
    try {
      const r = await fetch("/api/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ids ? { ids } : {}),
      }).then((x) => x.json());
      if (r.error) setMsg(r.error);
      else {
        const errs = r.results.filter((x: { error: string | null }) => x.error).length;
        const skipped = r.skipped.filter((s: { reason: string }) => s.reason === "search budget").length;
        setMsg(
          `Checked ${r.checked} flight${r.checked === 1 ? "" : "s"} using ${r.searchesUsed} search${r.searchesUsed === 1 ? "" : "es"}` +
            (errs ? ` · ${errs} not found` : "") +
            (skipped ? ` · ${skipped} skipped (out of searches)` : ""),
        );
      }
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <section className="toolbar">
        <div>
          <h1>Tracked flights</h1>
          <p className="muted">
            {active.length} active · checked daily ·{" "}
            {searchesLeft === null ? "search balance unavailable" : `${searchesLeft} SerpApi searches left this month`}
          </p>
        </div>
        <button className="btn" onClick={() => refresh()} disabled={busy !== null || !active.length}>
          {busy === "all" ? "Refreshing…" : `Refresh all`}
          {active.length > 0 && busy !== "all" && <span className="btn-sub">{cost} search{cost === 1 ? "" : "es"}</span>}
        </button>
      </section>
      {msg && <p className="notice">{msg}</p>}

      {review.length > 0 && (
        <section>
          <h2>Needs details</h2>
          <ul className="list">
            {review.map((f) => (
              <li key={f.id} className="row review">
                <Link href={`/flights/${f.id}`} className="row-main">
                  <b>{f.label ?? "New flight"}</b>
                  <span className="muted small">
                    {f.origin ?? "?"} → {f.destination ?? "?"} · {shortDate(f.depart_date)} · from {f.source}
                  </span>
                </Link>
                <Link href={`/flights/${f.id}`} className="btn small ghost">Fill in</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {active.length === 0 && review.length === 0 ? (
        <div className="empty">
          <p>Nothing tracked yet.</p>
          <Link href="/add" className="btn">Add your first flight</Link>
        </div>
      ) : (
        <ul className="list">
          {active.map((f) => (
            <FlightRow key={f.id} f={f} spark={sparks[f.id] ?? []} busy={busy === f.id} onRefresh={() => refresh([f.id])} />
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <details className="past">
          <summary>{past.length} past flight{past.length === 1 ? "" : "s"}</summary>
          <ul className="list">
            {past.map((f) => (
              <FlightRow key={f.id} f={f} spark={sparks[f.id] ?? []} busy={false} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function FlightRow({ f, spark, busy, onRefresh }: { f: Flight; spark: number[]; busy: boolean; onRefresh?: () => void }) {
  const base = f.booked_price ?? f.initial_price;
  const delta = f.last_price !== null && base !== null ? f.last_price - base : null;
  const rt = f.trip_type === "round_trip";
  const fl = (a: string[]) => (a.length ? a.join(" + ") : "cheapest");
  return (
    <li className="row">
      <Link href={`/flights/${f.id}`} className="row-main">
        <div className="route">
          <b>{f.origin}</b>
          <span className="arrow">{rt ? "⇄" : "→"}</span>
          <b>{f.destination}</b>
          {f.label && <span className="muted small label">{f.label}</span>}
        </div>
        <div className="muted small">
          {shortDate(f.depart_date)}
          {rt && ` – ${shortDate(f.return_date)}`} ·{" "}
          {!f.outbound_flights.length && !f.return_flights.length
            ? "cheapest flight"
            : `${fl(f.outbound_flights)}${rt ? ` / ${fl(f.return_flights)}` : ""}`}{" "}
          · {CABINS[f.cabin]}
          {f.adults > 1 && ` · ${f.adults} adults`}
        </div>
        {f.last_error && <div className="err small">{f.last_error}</div>}
      </Link>
      <div className="spark">
        <Sparkline values={spark} />
      </div>
      <div className="price">
        <div className="now">{money(f.last_price, f.currency)}</div>
        {delta !== null && Math.abs(delta) >= 1 ? (
          <div className={`small ${delta < 0 ? "good" : "bad"}`}>
            {delta < 0 ? "▼" : "▲"} {money(Math.abs(delta), f.currency)} {f.booked_price !== null ? "vs paid" : "vs start"}
          </div>
        ) : (
          <div className="small muted">{base !== null ? "no change" : ""}</div>
        )}
        <div className="small muted">
          low {money(f.lowest_price, f.currency)} · {ago(f.last_checked_at)}
        </div>
      </div>
      {onRefresh && (
        <button className="icon" onClick={onRefresh} disabled={busy} title="Refresh this flight" aria-label="Refresh this flight">
          {busy ? "…" : "↻"}
        </button>
      )}
    </li>
  );
}
