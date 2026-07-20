# 🃏 Nectus Planning Poker

**Languages:** English · [Português](./README.md)

Planning Poker (Fibonacci) and Scrum Retrospective — **multi-user**, **real-time**, with a **shared timer**, **PDF export** and **local persistence** (IndexedDB).

## Tech stack

| Layer         | Technology                               | Role                                                                                   |
| ------------- | ---------------------------------------- | -------------------------------------------------------------------------------------- |
| Real-time     | **Cloudflare Workers + Durable Objects** | One Durable Object per room coordinates the live state over WebSocket (Hibernation API). |
| Frontend      | **Vue 3 + Vite + TypeScript**            | Reactive UI for the ceremonies.                                                        |
| Persistence   | **IndexedDB** (`idb`)                    | Session history saved in each user's browser.                                          |
| PDF           | **jsPDF + jspdf-autotable**              | Exports the retrospective results.                                                     |

> The room's **live state is ephemeral** (in the Durable Object); the **history is stored locally** in each browser. This satisfies both "real-time multi-user" **and** "local/browser-database persistence".

## Features

**Planning Poker**
- Fibonacci deck: `0 1 2 3 5 8 13 21 34 55 89 ? ☕`
- Poker-table layout with players seated around the table
- Votes hidden until the facilitator reveals them
- Average and consensus detection
- Shared round timer (starts on a new story, pauses on reveal; facilitator can start/pause/reset)

**Retrospective**
- Columns: What went well / What to improve / Action items
- Phases: Brainstorm → Voting → Discussion
- Option to hide other people's cards during brainstorm
- Voting on items and **PDF export**

**Rooms & roles**
- The room creator is always the **facilitator**; the room gets a **UUID**
- Share the link — invitees join as **participants**
- The facilitator can **remove** a participant
- Light/dark theme, accessible (ARIA), animated landing page

## Prerequisites

- **Node.js 18+** (20+ recommended) and **npm**
- A **Cloudflare account** — only required to deploy (not for local dev)

## Getting started (local)

```bash
# 1. Install dependencies
npm install

# 2. Start the dev server (Vite + Worker + local Durable Objects, all in one)
npm run dev
```

Open the URL printed in the terminal (e.g. `http://localhost:5173`).

To test with your team locally, share the room URL (`?room=<uuid>`) shown after
you create a room. Every browser that opens it joins the same live session.

> The dev server runs the Cloudflare Worker and Durable Objects locally through
> `@cloudflare/vite-plugin`, so real-time works without deploying.

## Available scripts

```bash
npm run dev        # Dev server (frontend + Worker + Durable Objects)
npm run build      # Type-check (vue-tsc) + production build into dist/
npm run preview    # Preview the production build locally
npm run check      # Type-check only
npm run deploy     # Build and deploy to Cloudflare
npm run cf-typegen # Regenerate Cloudflare binding types from wrangler.jsonc
```

## Production deployment

You have two options. **Cloudflare is the recommended path** for this stack,
because the real-time engine uses **Durable Objects** (a Cloudflare runtime
feature) which need Cloudflare's managed runtime to scale across regions.

| Option | Best for | Scaling |
| ------ | -------- | ------- |
| **Cloudflare (`wrangler deploy`)** | Managed, global, zero-ops production | Automatic, multi-region |
| **Docker (self-hosting)** | On-prem / simple single-server hosting | Single instance only |

### Option A — Cloudflare (recommended)

1. **Log in** to Wrangler (opens the browser once):

   ```bash
   npx wrangler login
   ```

2. **Deploy**:

   ```bash
   npm run deploy
   ```

   This runs `npm run build` and then `wrangler deploy`, publishing the Worker,
   the static assets and the `Room` Durable Object.

3. Wrangler prints the deployed URL (e.g. `https://nectus-planning-poker.<your-subdomain>.workers.dev`).

### Notes

- The app name and bindings are configured in **`wrangler.jsonc`**
  (`name`, the `ROOM` Durable Object binding, SPA asset handling and the
  `run_worker_first` routes for `/ws`).
- Durable Objects require a Workers **paid plan** on some accounts; the free
  plan covers most usage — check your Cloudflare dashboard.
- To use a custom domain, add a route/domain in the Cloudflare dashboard or in
  `wrangler.jsonc`, then update the SEO tags in `index.html`
  (`canonical`, `og:url`, `og:image`).

### Option B — Docker (self-hosting)

Runs the Cloudflare runtime (`workerd`) inside a single container — useful for
on-prem or a simple single-server deployment.

```bash
docker compose up -d --build
# open http://localhost:8787
```

Or with plain Docker:

```bash
docker build -t nectus-planning-poker .
docker run -d -p 8787:8787 --name nectus-planning-poker nectus-planning-poker
```

**Caveats — read before using in production:**

- ⚠️ **Single instance only.** Real-time rooms live in Durable Objects **inside
  this one container**. Running multiple replicas would split rooms across
  instances (users in the "same" room wouldn't see each other). Do **not** scale
  it horizontally — use Cloudflare for that.
- 🔒 **Put a reverse proxy in front** (Caddy, Nginx, Traefik) to terminate
  **HTTPS** and forward **WebSocket upgrades** to the container (the client
  connects to `/ws`). Browsers require `wss://` on HTTPS pages.
- 💾 Live room state is persisted to the `do-state` volume; per-user history
  stays in the browser (IndexedDB), so it survives container restarts either way.
- This uses Wrangler's local runtime — it's real `workerd`, but without
  Cloudflare's edge network, autoscaling or global low latency.

Minimal reverse-proxy example (Caddy) with automatic HTTPS:

```caddyfile
poker.example.com {
    reverse_proxy localhost:8787
}
```

## Project structure

```
.
├── index.html            # HTML shell + SEO meta tags + theme bootstrap
├── wrangler.jsonc        # Cloudflare Worker / Durable Object config
├── vite.config.ts        # Vite + Vue + Cloudflare plugin
├── shared/
│   └── types.ts          # Types shared by the Worker and the frontend (WS protocol)
├── worker/
│   └── index.ts          # Worker entry + `Room` Durable Object (real-time engine)
└── src/
    ├── App.vue           # App shell: header, routing between Home and Room
    ├── components/
    │   ├── HomeView.vue      # Landing page (create / join)
    │   ├── PokerBoard.vue    # Planning Poker table
    │   ├── RetroBoard.vue    # Retrospective board
    │   └── HistoryPanel.vue  # Local history + PDF export
    └── lib/
        ├── useRoom.ts    # WebSocket client (auto-reconnect, stable identity)
        ├── useTheme.ts   # Light/dark theme
        ├── db.ts         # IndexedDB persistence
        └── pdf.ts        # PDF generation
```

## How real-time works

Each room maps to a single **Durable Object** (`Room`) keyed by the room UUID.
Clients connect via WebSocket to `/ws?room=<uuid>`. The Durable Object holds the
authoritative live state (participants, votes, timer, retro cards), masks
sensitive data per recipient (votes stay hidden until reveal), and broadcasts
the state to everyone on every change. Session **history** is written to the
browser's IndexedDB and can be exported to PDF at any time.
