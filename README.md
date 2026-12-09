# Flight Tracker

Track the price of specific flights (one-way or round trip) and refresh them all with one button.
Add flights from a Google Flights link, a screenshot, your phone's share sheet, or by email.
Prices are checked automatically every morning and you get an email when one drops.

Everything here runs on free tiers: Vercel Hobby, Neon Postgres, SerpApi Free (250 searches/month),
Gemini API free tier (reads screenshots), Resend free tier (alert emails), Google Apps Script (email intake).

---

## How it works

| Piece | What it does |
|---|---|
| `/` | Your tracked flights: current price, change since you started tracking, lowest seen, a trend line, **Refresh all** and a refresh button per flight |
| `/add` | Paste a Google Flights link and/or a screenshot (works well on a phone) |
| `/flights/:id` | Price history chart, edit details, target price, "I booked at $X", stop tracking |
| `/api/intake` | Takes a link, screenshot or text; used by the Add page, the iPhone Shortcut and the Gmail script |
| `/api/share` | Android share-sheet target (install the site to your home screen first) |
| `/api/cron` | Runs daily at 15:00 UTC (7am Pacific) through Vercel Cron and emails you about drops |

**What counts as "the flight".** A flight is a route + dates + cabin + passengers, plus the flight numbers
if known (e.g. `UA1234`, or `UA1234, UA567` for a connection). With flight numbers it prices exactly that
itinerary. Without them it tracks the cheapest option on that route and date.

**Where the details come from.**
- A Google Flights link carries the route, dates, cabin and passenger count exactly. If you copy the link
  *after selecting a flight* (the booking page), it usually carries the flight numbers too.
- A screenshot is read by Gemini, which picks up the flight numbers and the price you saw.
- Send both and they're combined: the link wins for route/dates, the screenshot fills in the rest.
- If something is missing, the flight lands under **Needs details** for you to finish.

**Round trips** are priced the way Google prices them: as a pair. Tracking a specific return flight
takes 2 searches per check; one-ways, or round trips with any return, take 1.

---

## Your free search budget

SerpApi Free gives 250 searches a month. Daily checks use about **30 × (searches per day)**:

| You track | Searches/day | Per month (daily checks) | Left for manual refreshes |
|---|---|---|---|
| 4 one-ways | 4 | ~120 | ~130 |
| 3 round trips (specific returns) | 6 | ~180 | ~70 |
| 4 round trips (specific returns) | 8 | ~240 | ~10 |

The dashboard shows the searches left. The daily check won't take you below `SERPAPI_RESERVE`
(default 15), so manual refreshes always have some room; if it runs short, it checks the soonest
departures first. Results SerpApi already has cached (same search within about an hour) are free.
Flights whose departure date has passed are skipped automatically.

---

## Set up (about 20 minutes)

### 1. Accounts and keys
1. **SerpApi**: sign up at serpapi.com (free plan) and copy your API key.
2. **Gemini** (for screenshots): aistudio.google.com → *Get API key*. Leave billing off and it stays on the free tier.
3. **Resend** (optional, for alert emails): resend.com → API key. Without your own domain, it can only send
   to the email you signed up with, which is all you need.
4. Make two long random strings for `INTAKE_TOKEN` and `CRON_SECRET`, e.g. `openssl rand -hex 24`.

### 2. Deploy
1. Put this folder in a new GitHub repo (private is fine).
2. vercel.com → **Add New → Project** → import the repo → Deploy (the first deploy may fail with
   no database yet; that's fine).
3. Project → **Storage → Create → Neon (Postgres)** → connect to the project. This sets `DATABASE_URL`.
4. Project → **Settings → Environment Variables**, add (see `.env.example`):
   `SERPAPI_KEY`, `APP_PASSWORD`, `INTAKE_TOKEN`, `CRON_SECRET`, `GEMINI_API_KEY`,
   and optionally `RESEND_API_KEY`, `ALERT_EMAIL_TO`.
5. **Deployments → ⋯ → Redeploy.** Open the site, log in with `APP_PASSWORD`. Tables are created on first load.

The daily cron is registered from `vercel.json` automatically. To change the time, edit the schedule
(UTC). The Hobby plan allows once a day, and the run lands somewhere within that hour.

### 3. Phone: iPhone Shortcut (share a link or screenshot straight in)
In the **Shortcuts** app → **+** → name it **Track Flight**.
1. Tap the **ⓘ** (details) → turn on **Show in Share Sheet** → set it to receive **URLs, Images, Text**.
2. Add **Get Images from Input** (input: *Shortcut Input*).
3. Add **If** → *Images* → **has any value**.
   - Inside the If:
     1. **Resize Image** → *Images* → width **1400** (keeps the upload small).
     2. **Convert Image** → **JPEG**.
     3. **Base64 Encode** → *Converted Image*. Tap the arrow → set **Line Breaks: None**.
     4. **Get Contents of URL** → `https://YOUR-PROJECT.vercel.app/api/intake`.
        Tap the arrow → Method **POST** → Headers: `Authorization` = `Bearer YOUR_INTAKE_TOKEN` →
        Request Body **JSON** with keys `image` = *Base64 Encoded*, `mimeType` = `image/jpeg`, `source` = `shortcut`.
   - **Otherwise**:
     1. **Get Contents of URL** → same URL, method and header. JSON body: `text` = *Shortcut Input*,
        `source` = `shortcut`.
4. After **End If**, add **Get Dictionary Value** → key `summary` from *If Result*, then **Show Notification** → *Dictionary Value*.

Now from Google Flights in Safari: **Share → Track Flight**. From a screenshot: tap the thumbnail →
**Share → Track Flight**. You'll get a notification like *"Tracking: SFO→EWR Dec 20 — $548"*.

Also add the site to your home screen (Safari → Share → **Add to Home Screen**) to open it like an app.

**Android:** open the site in Chrome → **⋮ → Add to Home screen / Install**. *Flight Tracker* then
appears in the share sheet for links and screenshots.

### 4. Email intake (Gmail, free)
Send a link or screenshot to `you+flights@gmail.com` (Gmail delivers `+anything` to your normal inbox).
1. script.google.com → **New project** → paste `extras/gmail-intake.gs`.
2. Fill in `CONFIG`: your Vercel URL, `INTAKE_TOKEN`, and the `+flights` address.
3. Choose **installTrigger** in the function menu → **Run** → approve the permissions.

It checks every 5 minutes, only accepts mail from you (add others in `ALLOWED_SENDERS`), labels
processed threads "Flight Tracker", and replies in the thread with what it added. Screenshots over
3 MB are skipped. iPhone screenshots are normally under that, but pick "Medium" size in Mail if asked.

---

## Alerts
The daily check emails you (one email for all drops) when a flight:
- falls to or below your **target price**,
- falls by at least `ALERT_MIN_DROP` dollars (default $20) since the last check, or
- falls below **what you paid** (set "I already booked at"). Many US airlines give a credit for the
  difference if you rebook a non-basic-economy fare, so this one can pay for itself.

---

## Notes and limits
- **SerpApi vs. what you see.** Prices come from Google Flights through SerpApi, so they normally match
  what you see. They can differ a little because of location, timing, or a fare that sells out between checks.
- **"Not found."** If the exact flights aren't in the results (sold out in that cabin, schedule change,
  or the airline isn't on Google Flights), the row shows why and keeps the last good price.
- **Fare type.** Google Flights lists the lowest fare per flight, which is often Basic Economy. If you
  care about Main Cabin, set the target/booked prices with that in mind.
- **Google Flights links.** Their format isn't documented. The decoder handles current links (tested
  against real ones). If Google changes it, the screenshot path still works and the flight lands in
  *Needs details* rather than failing.
- **Want more searches?** SerpApi's paid plans start at 1,000/month; nothing else in the app changes.

## Run locally
```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL etc.
npm run dev                  # http://localhost:3000
npm test                     # link decoder + flight matching tests
```
