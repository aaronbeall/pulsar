# Marketing homepage

The site root is the marketing homepage, and the app lives under `app/`. Both are Vite
entries (`rollupOptions.input` in `vite.config.ts`) and deploy together:

| | Homepage | App |
| --- | --- | --- |
| Live | `https://pulsarworkouts.app/` | `https://pulsarworkouts.app/app/` |
| PR previews | `https://pr-<n>-pulsar.<account>.workers.dev/` | `.../app/` |
| Local (`npm run dev`) | `/` | `/app/` |

- The homepage's page is the root `index.html`; its styles, script and images are in this
  folder. The app's page is `app/index.html`, and its router basename is `<base>app/`
  (`src/main.tsx`).
- Static files in `public/` (icons, `free-exercise-db.json`) and built assets stay shared
  at `<base>`.
- The PWA's manifest `start_url` and `scope` and the service worker's scope are `<base>app/`,
  so the installed app opens straight into the app and the homepage is never cached by it.
- App deep links (`<base>app/workout/...`) are served the app's page by a small Vite plugin in
  dev and preview, and by the Worker's fallback (`worker/fallback.ts`) on Cloudflare, which
  sends any other missing path to the homepage.

## Files

- `base.css`: what every static page shares (colors, fonts, reset, the PULSAR wordmark). `home.css` and `legal.css` import it first.
- `../privacy/index.html`, `../terms/index.html`, `legal.css`: the Privacy Policy and Terms of
  Service, plain pages at `<base>privacy/` and `<base>terms/`. The app links to them (About,
  sign-in, upgrade buttons via `src/components/LegalLinks.tsx`), and Stripe and Google's OAuth
  consent screen point at them. Keep them in step with what the server actually stores.
- Visit counts: production builds add Cloudflare Web Analytics' beacon (cookie-free) to the
  homepage, Privacy and Terms, never the app (`webAnalytics()` in `vite.config.ts`, turned on
  by `PULSAR_WEB_ANALYTICS=1` in the production deploy). The Cloudflare site is set to "Enable
  with JS Snippet installation", so automatic injection stays off and the app is never counted.
  The Privacy Policy's "Website visit counts" section describes it: keep the two in step.
- `index.html`, `home.css`: the page. Mobile-first; wider screens are the enhancement.
- `main.ts`: the pulsar hero, a particle system in plain WebGL (no three.js) with all
  motion computed in the vertex shader. It pauses when the hero is off screen or the tab is
  hidden, opens with an ignition reveal (shockwaves, then a fast spin that settles), draws one still frame under `prefers-reduced-motion`, and falls back to a CSS
  drawing without WebGL.
- `nebula.jpg`: the galactic backdrop behind the hero, generated procedurally by
  `python3 scripts/generate-home-nebula.py [seed]` (numpy + Pillow). Change the seed for a
  different sky.
- `shots/`: real app screenshots. Regenerate them after UI changes:

  ```sh
  npm run build && npx vite preview --port 4173 &
  node scripts/capture-home-shots.mjs
  ```

  The script drives the real app at a phone viewport in dark mode, with canned AI replies
  and a pinned clock, and logs past workouts through dev mode's calendar tap for the streak.
  The `share` shot (step 07) loads dev mode's "Long streak" test data on a fresh page and opens
  Activity's share sheet. Known issue: the `streak` shot's calendar taps no longer log days,
  because a routine made today has no schedule before today (schedule periods), so the run
  stops there after saving the other shots. `SHOTS_ONLY=share` still regenerates step 07.
- `../public/og-image.png`: the 1200×630 link preview (`og:image`), a real share card on the
  nebula. Regenerate with `node scripts/generate-og-image.mjs` against the same preview server.
