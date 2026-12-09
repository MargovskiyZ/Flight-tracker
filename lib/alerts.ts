import type { Flight } from "./types";

export interface Drop {
  flight: Flight;
  price: number;
  previous: number | null;
  reason: string;
}

const money = (n: number, c = "USD") => new Intl.NumberFormat("en-US", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n);

/** Emails a price-drop summary through Resend (free tier). Does nothing if it isn't set up. */
export async function sendAlert(drops: Drop[]): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.ALERT_EMAIL_TO;
  if (!key || !to) return false;
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";
  const rows = drops
    .map(({ flight: f, price, previous, reason }) => {
      const name = f.label ?? `${f.origin}→${f.destination} ${f.depart_date}`;
      const link = f.google_url ? ` · <a href="${f.google_url}">Google Flights</a>` : "";
      return `<li><b>${name}</b>: ${money(price, f.currency)}${previous !== null ? ` (was ${money(previous, f.currency)})` : ""} — ${reason}${link}</li>`;
    })
    .join("");
  const subject =
    drops.length === 1
      ? `✈️ ${drops[0].flight.label ?? `${drops[0].flight.origin}→${drops[0].flight.destination}`} now ${money(drops[0].price, drops[0].flight.currency)}`
      : `✈️ ${drops.length} tracked flights dropped in price`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.ALERT_EMAIL_FROM || "Flight Tracker <onboarding@resend.dev>",
      to: [to],
      subject,
      html: `<ul>${rows}</ul>${site ? `<p><a href="${site}">Open tracker</a></p>` : ""}`,
    }),
  });
  return res.ok;
}
