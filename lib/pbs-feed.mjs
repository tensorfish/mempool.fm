import { EventEmitter } from 'node:events';
import { GENESIS_SEC, SLOT_DURATION_SEC } from './ethereum-feed.mjs';
import { weiToEth } from './protocol-labels.mjs';

const PBS_SHOW_BASE = 'https://pbs.show';
const COINGECKO_PRICE_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd';

const DIRECT_RELAYS = [
  { id: 'ultrasound', url: 'https://relay.ultrasound.money' },
  { id: 'titan', url: 'https://titanrelay.xyz' },
  { id: 'flashbots', url: 'https://boost-relay.flashbots.net' },
  { id: 'agnostic', url: 'https://agnostic-relay.net' },
];

const BUILDER_COLOR_INDEX = new Map([
  ['titan', 0],
  ['buildernet', 1],
  ['quasar', 2],
  ['eureka', 3],
  ['beaver', 4],
  ['rsync', 5],
  ['flashbots', 6],
  ['bobthebuilder', 7],
  ['bombora', 7],
]);

const BUILDER_ALIASES = [
  { pattern: /titan/i, name: 'Titan' },
  { pattern: /buildernet/i, name: 'BuilderNet' },
  { pattern: /quasar/i, name: 'Quasar' },
  { pattern: /eureka/i, name: 'Eureka' },
  { pattern: /beaver/i, name: 'Beaver' },
  { pattern: /rsync/i, name: 'Rsync' },
  { pattern: /flashbots/i, name: 'Flashbots' },
  { pattern: /bobthebuilder/i, name: 'BobTheBuilder' },
  { pattern: /bombora/i, name: 'Bombora' },
  { pattern: /ultrasound/i, name: 'Ultrasound' },
  { pattern: /bloxroute/i, name: 'bloXroute' },
  { pattern: /jetbldr|jetbuilder/i, name: 'JetBuilder' },
  { pattern: /aqua/i, name: 'Aqua' },
  { pattern: /zeam/i, name: 'ZEAM' },
  { pattern: /cluck/i, name: 'Cluck' },
  { pattern: /penguin/i, name: 'Penguin' },
  { pattern: /eth-builder/i, name: 'ETH-Builder' },
  { pattern: /gambit/i, name: 'Gambit' },
  { pattern: /f1b/i, name: 'F1B' },
];

export function getCurrentSlot(nowMs = Date.now()) {
  return Math.floor((nowMs / 1000 - GENESIS_SEC) / SLOT_DURATION_SEC);
}

export function getSlotStartMs(slot) {
  return (GENESIS_SEC + Number(slot) * SLOT_DURATION_SEC) * 1000;
}

export function shortenPubkey(pk) {
  if (!pk || typeof pk !== 'string') return 'Unknown';
  const s = pk.trim();
  if (s.length <= 14) return s;
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

export function normalizeBuilderName(raw) {
  if (!raw || typeof raw !== 'string') return 'Unknown';
  // Strip leading emoji/symbols and extra whitespace
  const cleaned = raw.replace(/^[^\w\d]+/, '').trim();
  if (!cleaned) return 'Unknown';
  if (/^0x[0-9a-fA-F]{16,}$/.test(cleaned)) {
    return shortenPubkey(cleaned);
  }
  for (const { pattern, name } of BUILDER_ALIASES) {
    if (pattern.test(cleaned)) return name;
  }
  // Drop parenthetical domain suffix like "Foo (foo.xyz)" -> "Foo"
  const noParen = cleaned.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return (noParen || cleaned).slice(0, 22);
}

export function getBuilderColorIdx(name) {
  const key = normalizeBuilderName(name).toLowerCase();
  if (BUILDER_COLOR_INDEX.has(key)) {
    return BUILDER_COLOR_INDEX.get(key);
  }
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 8;
}

function roundEth(val) {
  return Number(Number(val || 0).toFixed(6));
}

/**
 * Compute monotone "new-highs" frontier from [{ ms, valueEth }] sorted by ms asc.
 * Folds pre-window bids (ms < windowMinMs) into a single opening anchor at windowMinMs
 * so the chart axis (-4000ms..+4000ms) stays crisp without losing earlier high bids.
 */
function computeMonotoneFrontier(rawPoints, windowMinMs = -4000, windowMaxMs = 6000) {
  if (!rawPoints || rawPoints.length === 0) return [];
  rawPoints.sort((a, b) => a.ms - b.ms || a.valueEth - b.valueEth);

  const frontier = [];
  let currentMax = -1;
  let preWindowMax = -1;

  for (const pt of rawPoints) {
    if (!Number.isFinite(pt.ms) || !Number.isFinite(pt.valueEth)) continue;
    if (pt.ms < windowMinMs) {
      if (pt.valueEth > preWindowMax) preWindowMax = pt.valueEth;
      continue;
    }
    if (preWindowMax >= 0 && frontier.length === 0) {
      frontier.push({ ms: windowMinMs, valueEth: roundEth(preWindowMax) });
      currentMax = preWindowMax;
      preWindowMax = -1;
    }
    if (pt.ms > windowMaxMs) continue;
    if (pt.valueEth > currentMax + 1e-9) {
      currentMax = pt.valueEth;
      const roundedMs = Math.round(pt.ms);
      const last = frontier[frontier.length - 1];
      if (last && last.ms === roundedMs) {
        last.valueEth = roundEth(pt.valueEth);
      } else {
        frontier.push({ ms: roundedMs, valueEth: roundEth(pt.valueEth) });
      }
    }
  }

  if (preWindowMax >= 0 && frontier.length === 0) {
    frontier.push({ ms: windowMinMs, valueEth: roundEth(preWindowMax) });
  }

  // Downsample gently if a builder spams hundreds of tiny increments while preserving endpoints & biggest jumps
  if (frontier.length > 64) {
    const kept = [frontier[0]];
    const step = (frontier.length - 2) / 62;
    for (let i = 1; i < 63; i++) {
      kept.push(frontier[Math.round(i * step)]);
    }
    kept.push(frontier[frontier.length - 1]);
    return kept;
  }

  return frontier;
}

async function fetchJson(url, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

class LruCache {
  constructor(maxSize = 30) {
    this.maxSize = maxSize;
    this.map = new Map();
  }

  get(key) {
    if (!this.map.has(key)) return undefined;
    const val = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key, val) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxSize) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
    this.map.set(key, val);
  }

  get size() {
    return this.map.size;
  }
}

export class PbsFeed extends EventEmitter {
  constructor() {
    super();
    this.stopped = false;
    this.status = 'connecting';
    this.source = 'pbs.show';
    this.ethUsd = 0;
    this.ethUsdUpdatedAt = 0;

    this.pubkeyToBuilder = new Map(); // lowercase pubkey -> normalized name
    this.slotCache = new LruCache(30);
    this.currentAuction = null; // latest settled (or live if none settled yet)
    this.liveAuction = null;
    this.recentDelivered = []; // newest first, up to 16

    this.streamAbort = null;
    this.streamReconnectTimer = null;
    this.streamReconnectDelay = 1500;
    this.lastPbsEventAt = 0;

    this.fallbackActive = false;
    this.fallbackTimer = null;
    this.watchdogTimer = null;
    this.priceTimer = null;
  }

  getStatus() {
    return {
      state: this.status,
      source: this.source,
      fallbackActive: this.fallbackActive,
    };
  }

  async start() {
    this.stopped = false;
    this.lastPbsEventAt = Date.now();

    // Start price polling immediately + every 60s
    const pricePromise = this.refreshEthPrice().catch((err) => {
      console.warn('[pbs-feed] initial ETH price failed:', err.message);
    });
    this.priceTimer = setInterval(() => {
      this.refreshEthPrice().catch(() => {});
    }, 60000);

    // Bootstrap recent slots & 12 sealed PBS blocks before/while opening SSE
    const bootstrapPromise = this.#bootstrap().catch((err) => {
      console.warn('[pbs-feed] bootstrap warning:', err.message);
    });

    // Open persistent SSE stream to pbs.show
    this.#connectPbsStream();

    // Watchdog: if pbs.show goes silent > 25s, engage direct-relay fallback
    this.watchdogTimer = setInterval(() => {
      if (this.stopped) return;
      const silentMs = Date.now() - this.lastPbsEventAt;
      if (silentMs > 25000 && !this.fallbackActive) {
        console.warn(`[pbs-feed] pbs.show silent for ${Math.round(silentMs / 1000)}s — activating direct-relay fallback`);
        this.#startFallbackPoller();
      }
    }, 5000);

    await Promise.allSettled([pricePromise, bootstrapPromise]);
  }

  stop() {
    this.stopped = true;
    if (this.streamAbort) {
      this.streamAbort.abort();
      this.streamAbort = null;
    }
    if (this.streamReconnectTimer) {
      clearTimeout(this.streamReconnectTimer);
      this.streamReconnectTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.priceTimer) {
      clearInterval(this.priceTimer);
      this.priceTimer = null;
    }
  }

  async refreshEthPrice() {
    try {
      const data = await fetchJson(`${PBS_SHOW_BASE}/api/eth/price`, 6000);
      if (data && typeof data.usd === 'number' && data.usd > 0) {
        this.ethUsd = Number(data.usd.toFixed(2));
        this.ethUsdUpdatedAt = data.updatedAt || Date.now();
        this.emit('eth_price', { ethUsd: this.ethUsd, usd: this.ethUsd, updatedAt: this.ethUsdUpdatedAt });
        return this.ethUsd;
      }
    } catch {
      // fall through to CoinGecko
    }

    try {
      const cg = await fetchJson(COINGECKO_PRICE_URL, 6000);
      const usd = cg?.ethereum?.usd;
      if (typeof usd === 'number' && usd > 0) {
        this.ethUsd = Number(usd.toFixed(2));
        this.ethUsdUpdatedAt = Date.now();
        this.emit('eth_price', { ethUsd: this.ethUsd, usd: this.ethUsd, updatedAt: this.ethUsdUpdatedAt });
        return this.ethUsd;
      }
    } catch {
      // keep previous price
    }
    return this.ethUsd;
  }

  async getSlot(slotNum) {
    const slot = Number(slotNum);
    if (!Number.isInteger(slot) || slot <= 0) return null;

    const cached = this.slotCache.get(slot);
    if (cached && (cached.delivered || cached.builders.length > 0)) {
      return cached;
    }

    // Try pbs.show first
    try {
      const raw = await fetchJson(`${PBS_SHOW_BASE}/api/slot/${slot}`, 8000);
      if (raw && raw.slot) {
        const parsed = this.parsePbsShowSlot(raw);
        if (parsed) {
          this.slotCache.set(slot, parsed);
          return parsed;
        }
      }
    } catch {
      // fall through to direct relay lookup
    }

    // Fallback to direct relays for this slot
    try {
      const fallbackAuction = await this.#fetchSlotFromDirectRelays(slot);
      if (fallbackAuction) {
        this.slotCache.set(slot, fallbackAuction);
        return fallbackAuction;
      }
    } catch {
      // ignore
    }

    return cached || null;
  }

  #setStatus(state, source = this.source) {
    if (this.status !== state || this.source !== source) {
      this.status = state;
      this.source = source;
      this.emit('status', this.getStatus());
    }
  }

  async #bootstrap() {
    const headSlot = getCurrentSlot();
    const probeSlots = [headSlot - 2, headSlot - 3, headSlot - 4];

    // Fetch 3 recent pbs.show slots first so pubkey->builderName cache is warm!
    const slotResults = await Promise.allSettled(
      probeSlots.map((s) => fetchJson(`${PBS_SHOW_BASE}/api/slot/${s}`, 8000))
    );

    const parsedSlots = [];
    for (const r of slotResults) {
      if (r.status === 'fulfilled' && r.value?.slot) {
        const auction = this.parsePbsShowSlot(r.value);
        if (auction) {
          this.slotCache.set(auction.slot, auction);
          parsedSlots.push(auction);
        }
      }
    }

    // Sort newest first and pick best initial currentAuction (preferring one with delivered + bids)
    parsedSlots.sort((a, b) => b.slot - a.slot);
    const best =
      parsedSlots.find((a) => a.delivered && a.builders.length > 0) ||
      parsedSlots.find((a) => a.builders.length > 0) ||
      parsedSlots[0] ||
      null;

    if (best) {
      this.currentAuction = best;
      this.lastPbsEventAt = Date.now();
    }

    // Record delivered blocks from probed pbs.show slots
    for (const a of parsedSlots) {
      if (a.delivered) {
        this.#recordDeliveredBlock(this.#auctionToBlockSummary(a));
      }
    }

    // Also fetch 12 recent sealed payloads from direct relay (ultrasound, fallback titan)
    // so startup immediately has 12 real sealed PBS blocks with human builder names!
    let deliveredList = [];
    for (const relay of DIRECT_RELAYS.slice(0, 2)) {
      try {
        const res = await fetchJson(
          `${relay.url}/relay/v1/data/bidtraces/proposer_payload_delivered?limit=12`,
          8000
        );
        if (Array.isArray(res) && res.length > 0) {
          deliveredList = res.map((row) => ({ row, relayId: relay.id }));
          break;
        }
      } catch {
        // try next relay
      }
    }

    for (const { row, relayId } of deliveredList) {
      const summary = this.#relayDeliveredToBlockSummary(row, relayId);
      if (summary) {
        this.#recordDeliveredBlock(summary);
      }
    }

    // If pbs.show bootstrap returned no auction at all, fetch one immediately from direct relays
    if (!this.currentAuction) {
      const fb = await this.#fetchSlotFromDirectRelays(headSlot - 2).catch(() => null);
      if (fb) {
        this.currentAuction = fb;
        this.slotCache.set(fb.slot, fb);
        if (fb.delivered) {
          this.#recordDeliveredBlock(this.#auctionToBlockSummary(fb));
        }
      }
    }

    // Emit initial delivered blocks so server merges them right away
    for (const blk of [...this.recentDelivered].reverse()) {
      this.emit('delivered_block', blk, { initial: true });
    }
  }

  #recordDeliveredBlock(summary) {
    if (!summary || !summary.blockNumber) return;
    const idx = this.recentDelivered.findIndex((b) => b.blockNumber === summary.blockNumber);
    if (idx !== -1) {
      const existing = this.recentDelivered[idx];
      const mergedRelays = Array.from(new Set([...(existing.relays || []), ...(summary.relays || [])]));
      // Prefer non-truncated human builder name
      const betterBuilder =
        existing.builder && !existing.builder.includes('…') ? existing.builder : summary.builder;
      this.recentDelivered[idx] = {
        ...existing,
        ...summary,
        builder: betterBuilder || summary.builder,
        colorIdx: getBuilderColorIdx(betterBuilder || summary.builder),
        relays: mergedRelays,
        shortfall: existing.shortfall || summary.shortfall || null,
      };
    } else {
      this.recentDelivered.push(summary);
      this.recentDelivered.sort((a, b) => b.blockNumber - a.blockNumber);
      if (this.recentDelivered.length > 16) {
        this.recentDelivered.length = 16;
      }
    }
  }

  #auctionToBlockSummary(auction) {
    const d = auction?.delivered;
    if (!d) return null;
    return {
      slot: auction.slot,
      blockNumber: d.blockNumber,
      blockHash: d.blockHash,
      builder: d.builder,
      builderPubkey: d.builderPubkey,
      colorIdx: d.colorIdx,
      valueEth: d.valueEth,
      relays: d.relays,
      proposerFeeRecipient: d.proposerFeeRecipient,
      numTx: d.numTx,
      gasUsed: d.gasUsed,
      gasLimit: d.gasLimit,
      gasUtilization: d.gasLimit > 0 ? Number((d.gasUsed / d.gasLimit).toFixed(4)) : 0,
      bidCount: d.bidCount,
      builderCount: d.builderCount,
      revealMs: d.revealMs,
      shortfall: auction.shortfall,
      timestampMs: d.timestampMs || auction.slotStartMs,
    };
  }

  #relayDeliveredToBlockSummary(row, relayId) {
    const blockNumber = Number(row.block_number);
    const slot = Number(row.slot);
    if (!blockNumber || !slot) return null;
    const pk = row.builder_pubkey ? String(row.builder_pubkey).toLowerCase() : '';
    const cachedName = pk ? this.pubkeyToBuilder.get(pk) : null;
    const builder = cachedName || shortenPubkey(pk);
    const gasUsed = Number(row.gas_used || 0);
    const gasLimit = Number(row.gas_limit || 0);

    return {
      slot,
      blockNumber,
      blockHash: row.block_hash || '',
      builder,
      builderPubkey: pk,
      colorIdx: getBuilderColorIdx(builder),
      valueEth: roundEth(weiToEth(row.value)),
      relays: relayId ? [relayId] : [],
      proposerFeeRecipient: row.proposer_fee_recipient
        ? String(row.proposer_fee_recipient).toLowerCase()
        : '',
      numTx: Number(row.num_tx || 0),
      gasUsed,
      gasLimit,
      gasUtilization: gasLimit > 0 ? Number((gasUsed / gasLimit).toFixed(4)) : 0,
      bidCount: null,
      builderCount: null,
      revealMs: null,
      shortfall: null,
      timestampMs: getSlotStartMs(slot),
    };
  }

  /**
   * Parse pbs.show columnar payload into normalized SlotAuction.
   */
  parsePbsShowSlot(raw) {
    if (!raw || !raw.slot) return null;
    const slot = Number(raw.slot);
    const slotStartMs = Number(raw.slotStartMs || getSlotStartMs(slot));
    const dict = raw.dict || {};
    const relaysDict = Array.isArray(dict.relays) ? dict.relays : [];
    const buildersDict = Array.isArray(dict.builders) ? dict.builders : [];
    const pubkeysDict = Array.isArray(dict.pubkeys) ? dict.pubkeys : [];
    const cols = raw.cols || {};

    const vArr = Array.isArray(cols.v) ? cols.v : [];
    const bArr = Array.isArray(cols.b) ? cols.b : [];
    const pArr = Array.isArray(cols.p) ? cols.p : [];
    const rArr = Array.isArray(cols.r) ? cols.r : [];
    const mArr = Array.isArray(cols.m) ? cols.m : [];
    const len = vArr.length;

    // Cache delivered pubkey -> builder name first
    if (raw.delivered?.builderPubkey && raw.delivered?.builderKey) {
      const pk = String(raw.delivered.builderPubkey).toLowerCase();
      const nm = normalizeBuilderName(raw.delivered.builderKey);
      if (nm && !nm.includes('…')) {
        this.pubkeyToBuilder.set(pk, nm);
      }
    }

    const builderAgg = new Map(); // normalizedName -> { name, rawName, bidCount, maxBidEth, maxBidMs, relays: Set, rawPoints: [] }
    let peakEth = -1;
    let peakBuilder = '';
    let peakMs = 0;

    for (let i = 0; i < len; i++) {
      const bIdx = bArr[i];
      const pIdx = pArr[i];
      const rIdx = rArr[i];
      const rawBuilderName = bIdx != null ? buildersDict[bIdx] : null;
      const pk = pIdx != null ? pubkeysDict[pIdx] : null;

      const name = rawBuilderName
        ? normalizeBuilderName(rawBuilderName)
        : pk
          ? (this.pubkeyToBuilder.get(String(pk).toLowerCase()) || shortenPubkey(pk))
          : 'Unknown';

      if (pk && name && !name.includes('…') && name !== 'Unknown') {
        this.pubkeyToBuilder.set(String(pk).toLowerCase(), name);
      }

      const valueEth = weiToEth(vArr[i]);
      const ms = Number(mArr[i] ?? 0);
      const relayName = rIdx != null ? relaysDict[rIdx] : null;

      let entry = builderAgg.get(name);
      if (!entry) {
        entry = {
          name,
          rawName: rawBuilderName || name,
          bidCount: 0,
          maxBidEth: 0,
          maxBidMs: ms,
          relays: new Set(),
          rawPoints: [],
        };
        builderAgg.set(name, entry);
      }

      entry.bidCount += 1;
      if (relayName) entry.relays.add(relayName);
      entry.rawPoints.push({ ms, valueEth });

      if (valueEth > entry.maxBidEth) {
        entry.maxBidEth = valueEth;
        entry.maxBidMs = ms;
      }
      if (valueEth > peakEth) {
        peakEth = valueEth;
        peakBuilder = name;
        peakMs = ms;
      }
    }

    let delivered = null;
    if (raw.delivered) {
      const d = raw.delivered;
      const pk = d.builderPubkey ? String(d.builderPubkey).toLowerCase() : '';
      const builder = normalizeBuilderName(
        d.builderKey || (pk ? this.pubkeyToBuilder.get(pk) : null) || pk
      );
      const colorIdx = getBuilderColorIdx(builder);
      const valueEth = roundEth(weiToEth(d.valueWei));
      const winIdx = typeof cols.w === 'number' ? cols.w : -1;
      let revealMs = null;
      if (winIdx >= 0 && winIdx < mArr.length && mArr[winIdx] != null) {
        revealMs = Math.round(Number(mArr[winIdx]));
      } else {
        // Estimate revealMs from winning builder's maxBidMs
        const winAgg = builderAgg.get(builder);
        if (winAgg) revealMs = Math.round(winAgg.maxBidMs);
      }

      delivered = {
        slot,
        blockNumber: Number(d.blockNumber || 0),
        blockHash: d.blockHash || '',
        builder,
        builderRaw: d.builderKey || builder,
        builderPubkey: pk,
        colorIdx,
        proposerPubkey: d.proposerPubkey || '',
        proposerFeeRecipient: d.proposerFeeRecipient
          ? String(d.proposerFeeRecipient).toLowerCase()
          : '',
        valueEth,
        valueWei: String(d.valueWei || '0'),
        numTx: Number(d.numTx || 0),
        gasUsed: Number(d.gasUsed || 0),
        gasLimit: Number(d.gasLimit || 0),
        relays: Array.isArray(d.relays) ? d.relays : [],
        revealMs,
        bidCount: Number(d.bidCount || len),
        builderCount: Number(d.builderCount || builderAgg.size),
        timestampMs: Number(d.timestampMs || slotStartMs),
      };
    }

    // Build top 8 builders sorted by maxBidEth desc (always ensuring delivered winner is included)
    const allBuilders = Array.from(builderAgg.values()).sort(
      (a, b) => b.maxBidEth - a.maxBidEth || b.bidCount - a.bidCount
    );

    let topBuilders = allBuilders.slice(0, 8);
    if (delivered && !topBuilders.some((b) => b.name === delivered.builder)) {
      const winnerEntry = allBuilders.find((b) => b.name === delivered.builder);
      if (winnerEntry) {
        topBuilders = [...topBuilders.slice(0, 7), winnerEntry];
      } else {
        topBuilders = [
          ...topBuilders.slice(0, 7),
          {
            name: delivered.builder,
            rawName: delivered.builderRaw,
            bidCount: 1,
            maxBidEth: delivered.valueEth,
            maxBidMs: delivered.revealMs ?? 0,
            relays: new Set(delivered.relays),
            rawPoints: [{ ms: delivered.revealMs ?? 0, valueEth: delivered.valueEth }],
          },
        ];
      }
    }

    const builders = topBuilders.map((b) => ({
      name: b.name,
      rawName: b.rawName,
      colorIdx: getBuilderColorIdx(b.name),
      maxBidEth: roundEth(b.maxBidEth),
      bidCount: b.bidCount,
      relays: Array.from(b.relays),
      isWinner: Boolean(delivered && delivered.builder === b.name),
      points: computeMonotoneFrontier(b.rawPoints),
    }));

    // Shortfall calculation
    let shortfall = null;
    if (delivered && peakEth > delivered.valueEth + 0.0001) {
      const revealMs = delivered.revealMs ?? 0;
      shortfall = {
        deltaEth: roundEth(peakEth - delivered.valueEth),
        peakBuilder,
        peakEth: roundEth(peakEth),
        peakMs: Math.round(peakMs),
        reason: peakMs > revealMs ? 'arrived-later' : 'withdrawn',
      };
    }

    const winner = delivered
      ? {
          builder: delivered.builder,
          colorIdx: delivered.colorIdx,
          valueEth: delivered.valueEth,
          revealMs: delivered.revealMs ?? 400,
          blockNumber: delivered.blockNumber,
          blockHash: delivered.blockHash,
          relays: delivered.relays,
          proposerFeeRecipient: delivered.proposerFeeRecipient,
          numTx: delivered.numTx,
          gasUsed: delivered.gasUsed,
          gasLimit: delivered.gasLimit,
        }
      : null;

    return {
      slot,
      slotStartMs,
      isLive: Boolean(raw.isLive && !delivered),
      source: 'pbs.show',
      totalBids: len || delivered?.bidCount || 0,
      builderCount: builderAgg.size || delivered?.builderCount || builders.length,
      relays: relaysDict.length > 0 ? relaysDict : (delivered?.relays || []),
      builders,
      winner,
      delivered,
      shortfall,
    };
  }

  async #connectPbsStream() {
    if (this.stopped) return;
    if (this.streamAbort) {
      this.streamAbort.abort();
      this.streamAbort = null;
    }

    const ac = new AbortController();
    this.streamAbort = ac;

    try {
      if (!this.fallbackActive) {
        this.#setStatus(this.currentAuction ? 'live' : 'connecting', 'pbs.show');
      }

      const res = await fetch(`${PBS_SHOW_BASE}/api/stream`, {
        headers: { accept: 'text/event-stream' },
        signal: ac.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status} from pbs.show/api/stream`);
      }

      this.streamReconnectDelay = 1500;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!this.stopped) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        let sepIdx;
        while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
          const rawEvent = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          this.#handleSseFrame(rawEvent);
        }
      }
    } catch (err) {
      if (!this.stopped && err?.name !== 'AbortError') {
        console.warn('[pbs-feed] pbs.show stream error:', err.message);
      }
    } finally {
      if (this.streamAbort === ac) {
        this.streamAbort = null;
      }
      if (!this.stopped) {
        if (!this.fallbackActive) {
          this.#setStatus('reconnecting', 'pbs.show');
        }
        const delay = this.streamReconnectDelay;
        this.streamReconnectDelay = Math.min(30000, Math.round(this.streamReconnectDelay * 1.7));
        this.streamReconnectTimer = setTimeout(() => {
          this.streamReconnectTimer = null;
          this.#connectPbsStream();
        }, delay);
      }
    }
  }

  #handleSseFrame(frame) {
    const lines = frame.split('\n');
    let eventName = 'message';
    const dataLines = [];

    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const dataStr = dataLines.join('\n');

    if (eventName !== 'live_slot' && eventName !== 'slot_settled') {
      return;
    }

    let payload;
    try {
      payload = JSON.parse(dataStr);
    } catch {
      return;
    }

    const auction = this.parsePbsShowSlot(payload);
    if (!auction) return;

    this.lastPbsEventAt = Date.now();
    if (this.fallbackActive) {
      console.log('[pbs-feed] pbs.show stream recovered — disabling direct-relay fallback');
      this.#stopFallbackPoller();
    }
    this.#setStatus('live', 'pbs.show');

    this.slotCache.set(auction.slot, auction);

    let blockSummary = null;
    if (auction.delivered) {
      this.currentAuction = auction;
      blockSummary = this.#auctionToBlockSummary(auction);
      this.#recordDeliveredBlock(blockSummary);
      this.emit('delivered_block', blockSummary, { initial: false });
    } else {
      this.liveAuction = auction;
      if (!this.currentAuction) {
        this.currentAuction = auction;
      }
    }

    this.emit('auction_update', {
      event: eventName,
      auction,
      block: blockSummary,
    });
  }

  #startFallbackPoller() {
    if (this.fallbackActive || this.stopped) return;
    this.fallbackActive = true;
    this.#setStatus('fallback', 'direct-relays');

    const pollOnce = async () => {
      if (this.stopped || !this.fallbackActive) return;
      const targetSlot = getCurrentSlot() - 2;
      try {
        const auction = await this.#fetchSlotFromDirectRelays(targetSlot);
        if (auction) {
          this.slotCache.set(auction.slot, auction);
          this.currentAuction = auction;
          let blockSummary = null;
          if (auction.delivered) {
            blockSummary = this.#auctionToBlockSummary(auction);
            this.#recordDeliveredBlock(blockSummary);
            this.emit('delivered_block', blockSummary, { initial: false });
          }
          this.emit('auction_update', {
            event: 'slot_settled',
            auction,
            block: blockSummary,
          });
        }
      } catch (err) {
        console.warn('[pbs-feed] direct-relay poll error:', err.message);
      }
    };

    pollOnce();
    this.fallbackTimer = setInterval(pollOnce, 12000);
  }

  #stopFallbackPoller() {
    this.fallbackActive = false;
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  async #fetchSlotFromDirectRelays(targetSlot) {
    const slot = Number(targetSlot);
    const slotStartMs = getSlotStartMs(slot);

    // Fetch latest delivered payloads + bids for targetSlot across 4 relays in parallel
    const deliveredResults = await Promise.allSettled(
      DIRECT_RELAYS.map((relay) =>
        fetchJson(
          `${relay.url}/relay/v1/data/bidtraces/proposer_payload_delivered?limit=4`,
          6000
        ).then((rows) => ({ relayId: relay.id, rows: Array.isArray(rows) ? rows : [] }))
      )
    );

    let matchedDelivered = null;
    const deliveredRelays = new Set();

    // First look for exact targetSlot; otherwise take newest delivered slot available
    let bestRow = null;
    for (const r of deliveredResults) {
      if (r.status !== 'fulfilled') continue;
      for (const row of r.value.rows) {
        const rowSlot = Number(row.slot);
        if (rowSlot === slot) {
          deliveredRelays.add(r.value.relayId);
          if (!matchedDelivered) matchedDelivered = row;
        }
        if (!bestRow || rowSlot > Number(bestRow.row.slot)) {
          bestRow = { row, relayId: r.value.relayId };
        }
      }
    }

    const effectiveSlot = matchedDelivered ? slot : (bestRow ? Number(bestRow.row.slot) : slot);
    const effectiveSlotStartMs = getSlotStartMs(effectiveSlot);
    if (!matchedDelivered && bestRow) {
      matchedDelivered = bestRow.row;
      deliveredRelays.add(bestRow.relayId);
    }

    // Fetch builder bids for effectiveSlot (polite limits on ultrasound/titan/agnostic)
    const bidResults = await Promise.allSettled(
      DIRECT_RELAYS.map((relay) =>
        fetchJson(
          `${relay.url}/relay/v1/data/bidtraces/builder_blocks_received?slot=${effectiveSlot}&limit=400`,
          6500
        ).then((rows) => ({ relayId: relay.id, rows: Array.isArray(rows) ? rows : [] }))
      )
    );

    const builderAgg = new Map();
    const seenRelays = new Set(deliveredRelays);
    let totalBids = 0;
    let peakEth = -1;
    let peakBuilder = '';
    let peakMs = 0;

    for (const r of bidResults) {
      if (r.status !== 'fulfilled') continue;
      const { relayId, rows } = r.value;
      if (rows.length > 0) seenRelays.add(relayId);

      for (const bid of rows) {
        totalBids += 1;
        const pk = bid.builder_pubkey ? String(bid.builder_pubkey).toLowerCase() : '';
        const name = (pk && this.pubkeyToBuilder.get(pk)) || shortenPubkey(pk);
        const valueEth = weiToEth(bid.value);
        const tsMs = Number(bid.timestamp_ms || effectiveSlotStartMs);
        const ms = tsMs - effectiveSlotStartMs;

        let entry = builderAgg.get(name);
        if (!entry) {
          entry = {
            name,
            rawName: name,
            bidCount: 0,
            maxBidEth: 0,
            maxBidMs: ms,
            relays: new Set(),
            rawPoints: [],
          };
          builderAgg.set(name, entry);
        }

        entry.bidCount += 1;
        entry.relays.add(relayId);
        entry.rawPoints.push({ ms, valueEth });

        if (valueEth > entry.maxBidEth) {
          entry.maxBidEth = valueEth;
          entry.maxBidMs = ms;
        }
        if (valueEth > peakEth) {
          peakEth = valueEth;
          peakBuilder = name;
          peakMs = ms;
        }
      }
    }

    if (totalBids === 0 && !matchedDelivered) return null;

    let delivered = null;
    if (matchedDelivered) {
      const pk = matchedDelivered.builder_pubkey
        ? String(matchedDelivered.builder_pubkey).toLowerCase()
        : '';
      const builder = (pk && this.pubkeyToBuilder.get(pk)) || shortenPubkey(pk);
      const colorIdx = getBuilderColorIdx(builder);
      const valueEth = roundEth(weiToEth(matchedDelivered.value));
      const winAgg = builderAgg.get(builder);
      const revealMs = winAgg ? Math.round(winAgg.maxBidMs) : 400;

      delivered = {
        slot: effectiveSlot,
        blockNumber: Number(matchedDelivered.block_number || 0),
        blockHash: matchedDelivered.block_hash || '',
        builder,
        builderRaw: builder,
        builderPubkey: pk,
        colorIdx,
        proposerPubkey: matchedDelivered.proposer_pubkey || '',
        proposerFeeRecipient: matchedDelivered.proposer_fee_recipient
          ? String(matchedDelivered.proposer_fee_recipient).toLowerCase()
          : '',
        valueEth,
        valueWei: String(matchedDelivered.value || '0'),
        numTx: Number(matchedDelivered.num_tx || 0),
        gasUsed: Number(matchedDelivered.gas_used || 0),
        gasLimit: Number(matchedDelivered.gas_limit || 0),
        relays: Array.from(deliveredRelays),
        revealMs,
        bidCount: totalBids,
        builderCount: builderAgg.size,
        timestampMs: effectiveSlotStartMs,
      };
    }

    const allBuilders = Array.from(builderAgg.values()).sort(
      (a, b) => b.maxBidEth - a.maxBidEth || b.bidCount - a.bidCount
    );
    let topBuilders = allBuilders.slice(0, 8);
    if (delivered && !topBuilders.some((b) => b.name === delivered.builder)) {
      topBuilders = [
        ...topBuilders.slice(0, 7),
        {
          name: delivered.builder,
          rawName: delivered.builderRaw,
          bidCount: 1,
          maxBidEth: delivered.valueEth,
          maxBidMs: delivered.revealMs ?? 0,
          relays: new Set(delivered.relays),
          rawPoints: [{ ms: delivered.revealMs ?? 0, valueEth: delivered.valueEth }],
        },
      ];
    }

    const builders = topBuilders.map((b) => ({
      name: b.name,
      rawName: b.rawName,
      colorIdx: getBuilderColorIdx(b.name),
      maxBidEth: roundEth(b.maxBidEth),
      bidCount: b.bidCount,
      relays: Array.from(b.relays),
      isWinner: Boolean(delivered && delivered.builder === b.name),
      points: computeMonotoneFrontier(b.rawPoints),
    }));

    let shortfall = null;
    if (delivered && peakEth > delivered.valueEth + 0.0001) {
      const revealMs = delivered.revealMs ?? 0;
      shortfall = {
        deltaEth: roundEth(peakEth - delivered.valueEth),
        peakBuilder,
        peakEth: roundEth(peakEth),
        peakMs: Math.round(peakMs),
        reason: peakMs > revealMs ? 'arrived-later' : 'withdrawn',
      };
    }

    const winner = delivered
      ? {
          builder: delivered.builder,
          colorIdx: delivered.colorIdx,
          valueEth: delivered.valueEth,
          revealMs: delivered.revealMs ?? 400,
          blockNumber: delivered.blockNumber,
          blockHash: delivered.blockHash,
          relays: delivered.relays,
          proposerFeeRecipient: delivered.proposerFeeRecipient,
          numTx: delivered.numTx,
          gasUsed: delivered.gasUsed,
          gasLimit: delivered.gasLimit,
        }
      : null;

    return {
      slot: effectiveSlot,
      slotStartMs: effectiveSlotStartMs,
      isLive: false,
      source: 'direct-relays',
      totalBids,
      builderCount: builderAgg.size || builders.length,
      relays: Array.from(seenRelays),
      builders,
      winner,
      delivered,
      shortfall,
    };
  }
}
