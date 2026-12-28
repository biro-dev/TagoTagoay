# TagoTagoay

Real-world **Hide-and-Seek / Infection** web app built for phones—no app store install required. Open the link in Chrome, create a room, share the code, and play!

## Features
- **Instant Room Codes:** Create or join a private room over cellular data or Wi-Fi (no shared Wi-Fi needed).
- **Random Seeker ("It" / Hunter):** Fair random selection when the host starts the match.
- **5-Minute Head Start:** Server-synced countdown timer before hunting begins (configurable for fast test rounds).
- **Live Camera Snap & Tag:** Role-locked camera capture (`HUNTER` only) with gallery uploads blocked.
- **GPS Proximity Verification:** Checks Haversine distance + accuracy buffer at the exact moment of a tag without exposing the hider's exact map pin.
- **4-Digit Backup PIN:** Zero-dispute indoor fallback when GPS drifts.
- **Shrinking Play Zone:** Dynamic safe-zone radius shrinks on a repeating timer with a 60-second warning.
- **Infection Mechanic:** Confirmed catches flip `HIDER` -> `HUNTER` automatically.
- **Post-Game Recap:** Longest survivor, catch timeline, and "Caught!" photo gallery.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Deploying to Vercel
Push this repo to GitHub and import it in [Vercel](https://vercel.com), or run `vercel deploy`.

> **Note on Persistence:** The MVP uses an in-memory server store (`src/lib/store.ts`) for fast zero-config testing. For multi-region production play on Vercel Serverless, swap the store to Upstash Redis or Supabase.
