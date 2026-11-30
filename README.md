# Card Tracker

A phone-first tracker for certifications, licenses, permits, or anything that expires. Each discipline is a card with an expiration date, an optional class requirement, and a running count of classes this cycle. Tap **+1 class taught** after a class. Every tap is kept, with the date, on that card. You can also photograph the front and back of a physical card; those photos stay on the device and are included in a JSON backup.

Cards and photos are stored in the browser on this device. There is no account and no server. Export JSON to keep a backup or move the roster to another phone, then import it there.

This is the shareable base version: the first time the app opens, it starts with no cards. Use **Add** to create each certification you want to track. Add, edit, and delete disciplines any time. **New cycle** sets a new expiration date, resets the class count, and keeps the class history.

Cards sort by soonest expiration. A card is **OK**, **Expiring within 90 days**, **Expired**, or **Requirement not yet met**. A card can show both an expiration warning and a class-count warning. **Needs details** means the expiration date or the class requirement is still blank.

## Live site

The app is published at [https://ndionne1911-collab.github.io/instructor-cards-blank/](https://ndionne1911-collab.github.io/instructor-cards-blank/).

## Run locally

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:4287](http://127.0.0.1:4287).

## Tests

```bash
npm test
```

## Static build

```bash
npm run build
```

`next build` writes a static site to `out/`. Upload that folder to any host that can serve files: Netlify, Cloudflare Pages, GitHub Pages, S3, or nginx. There is no Node server in production, and the app does not call an API.

Preview the build locally:

```bash
npx serve out
```

## Install on a phone

Deploy `out/` to an HTTPS address, open it in the phone browser, and add it to the home screen (Share, then Add to Home Screen on iOS, or the browser install prompt on Android). After the page has loaded once, the service worker can open it offline. The cards themselves stay in `localStorage` on that phone.

Clearing the browser’s site data deletes the cards. Export a backup first.
