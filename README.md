# mempool.fm

A live, hand-inked Ethereum Proposer-Builder Separation (PBS) & block visualizer where penguins mine, haul transactions, compete in MEV-Boost auctions, stamp winning blocks, and heave them onto the chain.

Zero build step. Zero runtime npm dependencies. Runs as a static/serverless Cloudflare Worker (Free Tier) or a single-file Node 22+ server.

## What's Inside

- **1-Block-Lagged Full-Block Sync:** Fetches every confirmed transaction in `head - 1` (`eth_getBlockByNumber`) alongside its settled 7-relay MEV-Boost auction (`pbs.show` with direct relay fallback), then replays the exact transactions and bid race smoothly over Ethereum's 12-second slot heartbeat.
- **Synchronous 5-Beat Penguin Foundry:**
  1. **Orderflow & Mining** — Labeled penguins haul real block transactions across the reed meadow and toss ore into competing Builder Quarry Mounds.
  2. **Relay Auction** — Builders launch flying bid envelopes into `01 RELAY AUCTION` with an inline Bayer-dithered bid race step-curve (`-4s → +4s`).
  3. **Delivery** — The winning candidate block detaches from the winning mound and arcs onto the `SEAL ANVIL`.
  4. **Proposer Seal** — The Proposer Penguin waddles up, leaps, slams a plum wax `✓` seal onto the block, and nudges it onto the broadcast chute.
  5. **Ethereum Chain** — The stamped block drops into `NEXT` and two Hauler Crew Penguins heave the chain leftward in 1:1 pixel lockstep.
- **Forensic Transaction Labels (255+ Verified Mainnet Addresses):** Decodes swaps (`Uniswap`, `UNI V4`, `CoW Swap`, `1inch`, `0x`, `OKX DEX`, `LI.FI`, `Curve`, `Balancer`, `ParaSwap`, `Odos`, `Kyber`, `Sushi`, `Pendle`, etc.), CEX deposits/withdrawals (`Binance`, `Coinbase`, `Kraken`, `OKX`, `Bybit`, `Gate.io`, `Bitget`, `MEXC`, etc.), unlimited/revoke approvals, EIP-4844 blobs, whales, MEV, and address-poisoning dust spoofs (`POISON`).
- **6 Archival Color Themes:** Cotton Paper, Cyanotype, Kyoto Washi, Flexoki Linen, Marathon HUD, and Velvet Gold (`◐` in the top bar).
- **Procedural Audio:** Toggle **`⟠ BLOCK SFX`** for a chime + wax stamp every time a block is mined, or **`♪ AUDIO`** for full Train Jazz & penguin foley.
- **Desktop & Mobile Native:** Full horizontal split on desktop, vertical 2-zone portrait stack with touch controls on mobile.

## Controls

- **Click / Tap** any penguin, builder mound, relay row, or sealed block to open its Boarding-Pass / Forensic Inspector.
- **Filter Strip** (`ALL`, `SWAP`, `TOKEN`, `CEX`, `APPROVE`, `POISON`, `BLOB`) spotlights matching transaction types.
- **Quarry Foreman Penguin** patrols autonomously, or take over anytime with `A`/`D`, `Space` (hop/glide), `S` (belly-slide), `E` (chirp), or touch taps/swipes.

## Run Locally

Requires **Node.js >= 22** (uses native `fetch`, `http`, and `WebSocket`):

```bash
npm start
# Open http://localhost:4545
```

## Deploy to Cloudflare Workers

Stateless Free Tier Worker (`src/worker.mjs` + `wrangler.jsonc`) serving `public/` via Workers Static Assets plus edge-cached `/api/pbs/*` CORS proxy routes:

```bash
npm run dev:cf     # local Wrangler preview
npm run deploy:cf  # deploy to Cloudflare Workers
```

---

Made by [tensor.fish](https://tensor.fish) · [@tensorfish](https://x.com/tensorfish)
