# PortArena 1.2.0

A free, responsive catalog of game ports for Android and PC. Browse, read install notes, and find download links. Sign in to publish your own ports and join the discussion.

![PortArena catalog](screenshots/catalog.png)

**Quick facts:** 382 Android entries · 466 PC ports · Free to browse · Node.js 24+, no npm packages

| Desktop | Game detail | PC ports | Community |
| --- | --- | --- | --- |
| ![Catalog](screenshots/catalog.png) | ![Game detail](screenshots/game-detail.png) | ![PC ports](screenshots/pc-ports.png) | ![Community](screenshots/community.png) |

## Patch notes: 1.2.0

### Added

- **Community accounts:** create an account with a username, email, and password, or sign in with Google.
- **Sign-in gate:** publishing, commenting, and replying require sign-in. Browsing and downloads stay public.
- **Publish form:** choose a post type (port or discussion), then genre, version, and emulator (or "Not an emulator" for native ports). Native ports require a platform. Price is always Free.
- **Community statistics:** live counts for accounts created, users who posted, active users in the last 7 days, and ports posted.
- **PC ports page** (`pc.html`): 466 ports with covers, source links, and download links where available. Filter by kind and platform.
- **Black theme, favicon, and footers** across the site, with responsive layouts for desktop and phone.

### Changed

- **Catalog:** 382 entries, each with a download link, plus top-rated rail, filters, and sorting.
- **Accounts and privacy:** passwords stored as scrypt hashes, sessions last 14 days, and emails are never shown publicly.
- **Project layout:** Community, PC ports, and moderation tooling are now part of the single Node.js server.

### Removed

- The automated test suite (`test/`), its `npm test` script, and the README Tests section.
- Test accounts, test posts, and visit counters from the live database.

## Features

- **Search and sort:** search by title, developer, genre, language, version, file size, or description. Sort by top rated, most rated, latest, or A → Z.
- **PC filters:** filter by type and platform, and sort by release, name, or original game.
- **Game pages:** description, screenshots, trailers, requirements, install notes, and download files.
- **Community posts:** optional screenshots, YouTube videos, up to 10 HTTPS download links, comments, replies, ratings, likes, and reports.
- **Member profiles:** public member profiles.
- **No build step:** plain HTML, CSS, and JavaScript on the front end. The server uses Node.js with SQLite (`node:sqlite`).

## Quick start

Requires **Node.js 24 or newer**. There are no npm packages to install.

```bash
npm start
```

Open **http://localhost:3000**. SQLite creates `var/portarena.sqlite` automatically. The catalog, public Community pages, and username/password accounts work with no configuration.

### Optional: Google sign-in

1. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), configure Branding and Audience.
2. Create an OAuth client of type **Web application**. Add `http://localhost:3000/auth/google/callback` as a redirect URI for local testing, and `https://YOUR-DOMAIN/auth/google/callback` for production.
3. Copy `.env.example` to `.env`, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and restart. Never commit `.env`.

Google login stores only the Google account ID, with no Google email or token.

## Production deployment

Run `npm start` as a single Node.js service behind HTTPS.

- Set `PUBLIC_ORIGIN` to your exact public HTTPS origin, with no trailing slash.
- Set `DATABASE_PATH` to a writable file on a persistent volume, and back it up. It holds accounts, posts, and uploaded images.
- Allow request bodies up to 14 MB at your reverse proxy, because post images are sent inside the request.

A static host such as GitHub Pages can serve the catalog, but it cannot run the Community backend.

## Moderation

Signed-in members can report posts or comments. Moderators use the command line:

```bash
npm run moderate -- list
npm run moderate -- hide <report-id>
npm run moderate -- dismiss <report-id>
npm run moderate -- restore <report-id>
```

Hiding a post removes it and its images from public pages. Hiding a top-level comment also hides its replies. Download URLs are checked for format only; they are never scanned for malware, and the server never fetches them.

## Data and downloads

- `data/games.json`: Android catalog (382 entries).
- `data/pc-ports.json`: PC ports (466 entries).
- Game files are **not** stored in this repository. Downloads link to their original hosts.
- Port information is credited to [APKVision.org](https://apkvision.org). Game names, artwork, and trademarks belong to their publishers.

## Project structure

```text
.
├── index.html          # Catalog
├── game.html           # Game and community post detail
├── pc.html             # PC ports
├── community.html      # Community hub, profiles, sign-in and publishing
├── privacy.html        # Privacy policy
├── server/             # Server, accounts, SQLite API, validation, moderation CLI
├── data/               # games.json (Android) and pc-ports.json (PC)
├── img/pc/             # PC cover images
├── css/                # Styles for the site, community, and PC pages
├── js/                 # Front-end scripts
└── screenshots/        # Images used in this README
```

## Credits

- Port information: [APKVision.org](https://apkvision.org).
- Made by PortArena. Follow on X: [@coretechhq](https://x.com/coretechhq).
