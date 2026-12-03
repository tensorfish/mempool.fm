# AGENTS.md

Guide for AI coding agents working in `mempool.fm`.

## Core Constraints

- **Zero runtime npm dependencies & zero build step:** Pure ES modules everywhere (`"type": "module"`). Browser code in `public/src/` runs directly without bundling; server/worker code runs on Node `>=22` (native `http`, `fetch`, `WebSocket`) or Cloudflare Workers.
- **No Node APIs in `public/`:** Everything under `public/src/` must remain 100% browser-compatible ESM.

## Repository Map

```text
public/
  index.html               App shell, pre-CSS theme bootstrap, boot screen, Swiss HUD, 6-theme menu, 7-pill taxonomy bar
  styles.css               All 6 themes ([data-theme="..."]), desktop & <860px portrait mobile layout, boarding-pass drawer
  src/
    main.js                Client entrypoint: wires client-feed.js, pbs-stage.js, ticket.js, HUD, loupe, audio/block-SFX, theme picker
    client-feed.js         Browser-native 1-block-lag data engine (direct CORS JSON-RPC, Coinbase ETH/USD, /api/pbs/* proxy)
    pbs-parser.js          Pure-ESM pbs.show columnar parser, direct relay fallback parser, extraData decoder, block tx curator
    protocol-labels.js     Single source of truth: 255+ verified mainnet addresses, 4-byte ABI decoders, poison/swap/CEX/approval classifier
    pbs-stage.js           60fps rAF loop, Genesis-synced 12s 5-beat synchronous choreography, Foreman AI, touch/keyboard input, perf telemetry
    world.js               Responsive 2-zone mural renderer (desktop 58/42 horizontal, mobile <860px vertical), offscreen static backdrop cache
    penguin.js             Procedural hand-inked penguin rig (tx/builder/crew/hero roles, wash-lag, kinetic line boil, accessories, labels)
    ink.js                 Paper/grid textures, wobbly ink paths, Bayer CanvasPattern tile cache, batched stippled sunbursts, measureTextFast
    themes.js              6 archival palettes (paper, blueprint, matcha, terracotta, obsidian, plum), builder colors, tx-kind styles
    ticket.js              Marathon Boarding-Pass & Forensic Tx Inspector drawer (single-path SVG barcode, Block Tx Mix, drill-down)
    audio.js               Procedural WebAudio Train Jazz + penguin foley + independent blockSoundEnabled chime
src/
  worker.mjs               Stateless Cloudflare Worker (Workers Static Assets + edge-cached /api/pbs/slot/:slot & /api/pbs/delivered)
wrangler.jsonc             Cloudflare Workers config (ASSETS binding, run_worker_first: ["/api/*"])
server.mjs                 Standalone Node 22+ static + /api/pbs/* + /api/health server (used locally & on CT 109)
lib/
  protocol-labels.mjs      Re-exports ../public/src/protocol-labels.js (keep as single source of truth)
  ethereum-feed.mjs        Legacy/optional Node WS execution feed
  pbs-feed.mjs             Legacy/optional Node SSE PBS feed
```

## Runtime Data Architecture

- The browser (`public/src/client-feed.js`) runs **100% serverless** with a **1-block lag** (`head - 1`) so every block has both its full confirmed transactions and settled MEV-Boost bids before its 12s cycle starts:
  - Direct CORS `POST https://ethereum-rpc.publicnode.com` (failover `https://eth.drpc.org`) for `eth_blockNumber` and `eth_getBlockByNumber(hex, true)`.
  - Direct CORS `GET https://api.coinbase.com/v2/prices/ETH-USD/spot` for ETH/USD.
  - Stateless CORS proxy `GET /api/pbs/slot/:slot` (`max-age=3600` when settled) and `GET /api/pbs/delivered?limit=12` (`max-age=6`) implemented identically in `src/worker.mjs` and `server.mjs`. Degrades gracefully to pure RPC static mode if `/api/pbs/*` is unavailable.
- Never assume `/api/stream` or `/api/bootstrap` is used by the frontend; `main.js` uses `createClientFeed()` exclusively.

## Visual, Theme & 60fps Performance Invariants

Preserve these invariants when editing UI or canvas code:

1. **Zero `backdrop-filter: blur(...)` over `<canvas id="stage">`:** Full-viewport Retina blur readbacks cause severe lag when opening drawers or hovering. Keep solid/high-opacity `--bg-panel` surfaces and non-blurred scrims.
2. **Keep canvas hot-loop caches intact:**
   - `ink.js`: Bayer dithering must use the `CanvasPattern` tile cache (never per-cell `fillRect` loops); `drawStippledSunburst` must batch 1 `ctx.beginPath()`/`ctx.stroke()` per ring; use `measureTextFast()` for repeated label widths.
   - `world.js`: Keep static mural layers on `_backdropCanvas` (rebuild only on resize/theme change via `invalidateBackdrop()`). Cap `blooms <= 6` and `dust <= 40`.
   - `penguin.js`: Keep `multiply: false` on moving `role === 'tx'` penguins to avoid per-actor GPU composite pipeline flushes.
   - `pbs-stage.js`: Keep `canvasRect` cached on resize and `pointermove` hit-testing coalesced to 1× per `requestAnimationFrame`.
   - `main.js` / `styles.css`: Keep `.vernier-fill`/`.vernier-head` GPU-composited (`scaleX` / `translate3d`), `#loupe` entity-key memoized, and avoid `contain: layout style` + CSS color transitions on chrome containers (which froze `var(--...)` repaints in Chromium during theme switches).
3. **Keep all 6 themes in sync:** Any theme added/modified must match across:
   - `public/src/themes.js` (`THEME_ORDER`, `THEMES`, `BUILDER_COLORS`, `TX_KIND_STYLES`)
   - `public/styles.css` (`html[data-theme="..."]`, dark `.drawer-backdrop` / `.nibble-match` rules)
   - `public/index.html` (pre-CSS inline `localStorage` script allowlist + `#theme-menu` option)
   - `public/src/main.js` (`THEME_META`)
4. **Verify every mainnet address:** Never guess or fabricate contract/exchange addresses in `public/src/protocol-labels.js`; verify real mainnet addresses before adding.

## Verification & Deployment

- **Syntax check:**
  ```bash
  for f in server.mjs src/worker.mjs lib/*.mjs public/src/*.js; do node --check "$f"; done
  ```
- **Local run:** `PORT=4545 npm start` (verify `http://127.0.0.1:4545`, check `window.__MEMPOOL_STAGE__.getDebugState()` for `avgWorkMs`, `fps`, `cycleTxSourceActive`, and zero console errors across `1440×900` desktop and `390×844` mobile).
- **Cloudflare Workers:** `npm run dev:cf` / `npm run deploy:cf`.
- **LAN Proxmox host (when asked to deploy):** CT 109 (`mempool-fm`, `192.168.1.74`, `/opt/mempool-fm`, `systemd` unit `mempool-fm.service` on port 80) on `pve.lan`.
