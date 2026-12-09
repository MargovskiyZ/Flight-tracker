"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PriceChart } from "./PriceChart";
import { ago, money, shortDate } from "@/lib/format";
import type { Flight, PriceCheck } from "@/lib/types";

export function FlightEditor({ flight: f, checks }: { flight: Flight; checks: PriceCheck[] }) {
  const router = useRouter();
  const [form, setForm] = useState({
    label: f.label ?? "",
    trip_type: f.trip_type,
    origin: f.origin ?? "",
    destination: f.destination ?? "",
    depart_date: f.depart_date ?? "",
    return_date: f.return_date ?? "",
    outbound_flights: f.outbound_flights.join(", "),
    return_flights: f.return_flights.join(", "),
    cabin: String(f.cabin),
    adults: String(f.adults),
    target_price: f.target_price?.toString() ?? "",
    booked_price: f.booked_price?.toString() ?? "",
    notes: f.notes ?? "",
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });
  const rt = form.trip_type === "round_trip";

  async function save(extra: Record<string, unknown> = {}) {
    setBusy("save");
    setMsg(null);
    const r = await fetch(`/api/flights/${f.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, ...extra }),
    });
    setBusy(null);
    if (!r.ok) return setMsg((await r.json()).error ?? "Save failed");
    setMsg("Saved.");
    router.refresh();
  }

  async function refresh() {
    setBusy("refresh");
    setMsg(null);
    const r = await fetch("/api/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: [f.id] }),
    }).then((x) => x.json());
    setBusy(null);
    const res = r.results?.[0];
    setMsg(r.error ?? res?.error ?? (res ? `Now ${money(res.price, f.currency)}.` : "Skipped (no searches left)."));
    router.refresh();
  }

  async function remove() {
    if (!confirm("Delete this flight and its price history?")) return;
    await fetch(`/api/flights/${f.id}`, { method: "DELETE" });
    router.push("/");
    router.refresh();
  }

  const fullyEntered =
    form.origin && form.destination && form.depart_date && (!rt || form.return_date);

  return (
    <>
      <p><Link href="/">← All flights</Link></p>
      <section className="card">
        <div className="detail-head">
          <div>
            <h1 style={{ margin: 0 }}>
              {f.origin ?? "?"} {f.trip_type === "round_trip" ? "⇄" : "→"} {f.destination ?? "?"}
            </h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {shortDate(f.depart_date)}
              {f.trip_type === "round_trip" && ` – ${shortDate(f.return_date)}`} · checked {ago(f.last_checked_at)}
            </p>
          </div>
          <div className="price">
            <div className="now big">{money(f.last_price, f.currency)}</div>
            <div className="small muted">
              start {money(f.initial_price, f.currency)} · low {money(f.lowest_price, f.currency)}
            </div>
          </div>
        </div>
        {f.last_error && <p className="err small">{f.last_error}</p>}
        <PriceChart checks={checks} currency={f.currency} target={f.target_price} paid={f.booked_price} />
        <div className="actions">
          <button className="btn" onClick={refresh} disabled={!!busy || f.status !== "active"}>
            {busy === "refresh" ? "Checking…" : "Refresh price"}
          </button>
          {(f.google_url || f.source_url) && (
            <a className="btn ghost" href={f.google_url ?? f.source_url!} target="_blank" rel="noreferrer">
              Open in Google Flights
            </a>
          )}
        </div>
        {msg && <p className="notice">{msg}</p>}
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Details</h2>
        <label>Name<input value={form.label} onChange={set("label")} placeholder="e.g. Christmas in NJ" /></label>
        <div className="grid2">
          <label>
            Trip
            <select value={form.trip_type} onChange={set("trip_type")}>
              <option value="one_way">One way</option>
              <option value="round_trip">Round trip</option>
            </select>
          </label>
          <label>
            Cabin
            <select value={form.cabin} onChange={set("cabin")}>
              <option value="1">Economy</option>
              <option value="2">Premium economy</option>
              <option value="3">Business</option>
              <option value="4">First</option>
            </select>
          </label>
          <label>From<input value={form.origin} onChange={set("origin")} placeholder="SFO" maxLength={20} /></label>
          <label>To<input value={form.destination} onChange={set("destination")} placeholder="EWR" maxLength={20} /></label>
          <label>Depart<input type="date" value={form.depart_date} onChange={set("depart_date")} /></label>
          {rt && <label>Return<input type="date" value={form.return_date} onChange={set("return_date")} /></label>}
          <label>
            Outbound flight numbers
            <input value={form.outbound_flights} onChange={set("outbound_flights")} placeholder="UA1234, UA567 (blank = cheapest)" />
          </label>
          {rt && (
            <label>
              Return flight numbers
              <input value={form.return_flights} onChange={set("return_flights")} placeholder="blank = cheapest return" />
            </label>
          )}
          <label>Adults<input type="number" min={1} max={9} value={form.adults} onChange={set("adults")} /></label>
        </div>
        <h3 style={{ margin: "8px 0 0" }}>Alerts</h3>
        <div className="grid2">
          <label>
            Email me at or below ($)
            <input type="number" inputMode="decimal" value={form.target_price} onChange={set("target_price")} />
          </label>
          <label>
            I already booked at ($)
            <input type="number" inputMode="decimal" value={form.booked_price} onChange={set("booked_price")} />
          </label>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          If you&apos;ve booked, you&apos;ll get an email when the fare falls below what you paid. Many airlines give a credit for
          the difference on fares other than basic economy.
        </p>
        <label>Notes<textarea rows={2} value={form.notes} onChange={set("notes")} /></label>
        <div className="actions">
          {f.status === "needs_review" ? (
            <button className="btn" disabled={!!busy || !fullyEntered} onClick={() => save({ status: "active" })}>
              Save and start tracking
            </button>
          ) : (
            <button className="btn" disabled={!!busy} onClick={() => save()}>
              {busy === "save" ? "Saving…" : "Save"}
            </button>
          )}
          {f.status === "archived" ? (
            <button className="btn ghost" onClick={() => save({ status: "active" })}>Unarchive</button>
          ) : (
            <button className="btn ghost" onClick={() => save({ status: "archived" })}>Stop tracking</button>
          )}
          <button className="link danger" onClick={remove}>Delete</button>
        </div>
      </section>

      {checks.length > 0 && (
        <details className="card">
          <summary>Check log ({checks.length})</summary>
          <table className="log">
            <tbody>
              {[...checks].reverse().map((c) => (
                <tr key={c.id}>
                  <td>{new Date(c.checked_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                  <td>{c.found ? money(c.price, f.currency) : <span className="err">{c.error ?? "not found"}</span>}</td>
                  <td className="muted">{c.trigger}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}
