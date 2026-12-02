import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EthereumFeed,
  GENESIS_SEC,
  SLOT_DURATION_SEC,
} from './lib/ethereum-feed.mjs';
import {
  PbsFeed,
  getBuilderColorIdx,
  getSlotStartMs,
} from './lib/pbs-feed.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, 'public');

const PORT = Number(process.env.PORT || 4545);
const HOST = process.env.HOST || '0.0.0.0';
const STARTED_AT = Date.now();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const ethFeed = new EthereumFeed();
const pbsFeed = new PbsFeed();

// Unified merged block cache (keyed by blockNumber and indexed by blockHash)
const blocksByNumber = new Map();
const blockNumberByHash = new Map();
const MAX_CACHED_BLOCKS = 24;

// 1-Block-Lag release state
let latestHeadBlockNumber = 0;
const releasedBlocks = new Set(); // blockNumbers already released via auction_update
const pendingVanillaTimers = new Map(); // blockNumber -> Timeout

// Connected SSE clients
const sseClients = new Set();

function isHumanBuilderName(name) {
  return Boolean(name && typeof name === 'string' && !name.includes('…') && !name.startsWith('0x'));
}

function mergeBlock(incoming) {
  if (!incoming) return null;

  let blockNumber = Number(incoming.blockNumber || 0);
  const blockHash = incoming.blockHash ? String(incoming.blockHash).toLowerCase() : '';

  if (!blockNumber && blockHash && blockNumberByHash.has(blockHash)) {
    blockNumber = blockNumberByHash.get(blockHash);
  }
  if (!blockNumber) return null;

  const existing = blocksByNumber.get(blockNumber) || {};

  // Merge relays cleanly
  const relays = Array.from(
    new Set([
      ...(Array.isArray(existing.relays) ? existing.relays : []),
      ...(Array.isArray(incoming.relays) ? incoming.relays : []),
    ])
  );

  // Resolve best human builder name: PBS human name > existing human name > extraDataTag > PBS raw > fallback
  const extraDataTag = incoming.extraDataTag || existing.extraDataTag || '';
  const candidates = [
    incoming.builder,
    existing.builder,
    extraDataTag,
  ];
  let builder = candidates.find((c) => isHumanBuilderName(c)) || '';
  if (!builder) {
    builder = incoming.builder || existing.builder || extraDataTag || 'Vanilla';
  }
  const colorIdx = getBuilderColorIdx(builder);

  const gasUsed = incoming.gasUsed ?? existing.gasUsed ?? 0;
  const gasLimit = incoming.gasLimit ?? existing.gasLimit ?? 0;
  const gasUtilization = gasLimit > 0 ? Number((gasUsed / gasLimit).toFixed(4)) : 0;

  const slot = incoming.slot ?? existing.slot ?? null;
  const timestampMs =
    incoming.timestampMs ||
    existing.timestampMs ||
    (incoming.timestamp ? incoming.timestamp * 1000 : null) ||
    (slot ? getSlotStartMs(slot) : Date.now());

  const valueEth = incoming.valueEth ?? existing.valueEth ?? null;
  const hasPositiveBid = Number(valueEth) > 0;
  const isLocal = hasPositiveBid
    ? false
    : (incoming.isLocal ?? existing.isLocal ?? false);

  const txCount = incoming.txCount ?? existing.txCount ?? incoming.numTx ?? existing.numTx ?? null;
  const hasFullTxs = Boolean(incoming.hasFullTxs || existing.hasFullTxs);

  const merged = {
    blockNumber,
    blockHash: blockHash || existing.blockHash || '',
    parentHash: incoming.parentHash || existing.parentHash || '',
    slot,
    timestamp: Math.floor(timestampMs / 1000),
    timestampMs,
    seenAtMs: existing.seenAtMs || incoming.seenAtMs || Date.now(),
    // Execution metrics
    baseFeeGwei: incoming.baseFeeGwei ?? existing.baseFeeGwei ?? null,
    gasUsed,
    gasLimit,
    gasUtilization,
    blobGasUsed: incoming.blobGasUsed ?? existing.blobGasUsed ?? 0,
    blobCount: incoming.blobCount ?? existing.blobCount ?? 0,
    extraDataTag,
    miner: incoming.miner || existing.miner || '',
    // PBS metrics
    builder,
    builderPubkey: incoming.builderPubkey || existing.builderPubkey || '',
    colorIdx,
    valueEth,
    isLocal,
    released: Boolean(incoming.released || existing.released || hasPositiveBid),
    relays,
    proposerFeeRecipient: incoming.proposerFeeRecipient || existing.proposerFeeRecipient || '',
    numTx: txCount,
    txCount,
    bidCount: incoming.bidCount ?? existing.bidCount ?? null,
    builderCount: incoming.builderCount ?? existing.builderCount ?? null,
    revealMs: incoming.revealMs ?? existing.revealMs ?? null,
    shortfall: incoming.shortfall ?? existing.shortfall ?? null,
    // Full-block confirmed tx curation
    hasFullTxs,
    txTypeCounts: incoming.txTypeCounts || existing.txTypeCounts || null,
    curatedTxs: incoming.curatedTxs || existing.curatedTxs || null,
    topTxs: incoming.topTxs || existing.topTxs || null,
  };

  blocksByNumber.set(blockNumber, merged);
  if (merged.blockHash) {
    blockNumberByHash.set(merged.blockHash, blockNumber);
  }

  // Prune old blocks beyond MAX_CACHED_BLOCKS
  if (blocksByNumber.size > MAX_CACHED_BLOCKS) {
    const sortedKeys = Array.from(blocksByNumber.keys()).sort((a, b) => b - a);
    for (const oldKey of sortedKeys.slice(MAX_CACHED_BLOCKS)) {
      const oldBlk = blocksByNumber.get(oldKey);
      blocksByNumber.delete(oldKey);
      releasedBlocks.delete(oldKey);
      if (oldBlk?.blockHash) {
        blockNumberByHash.delete(oldBlk.blockHash);
      }
    }
  }

  return merged;
}

function attachBlockDataToAuction(auction, mergedBlock) {
  if (!auction || !mergedBlock) return auction;
  if (Array.isArray(mergedBlock.curatedTxs)) {
    auction.blockTxs = mergedBlock.curatedTxs;
  }
  if (mergedBlock.txTypeCounts) {
    auction.txTypeCounts = mergedBlock.txTypeCounts;
  }
  if (Array.isArray(mergedBlock.topTxs)) {
    auction.topTxs = mergedBlock.topTxs;
  }
  if (auction.delivered) {
    auction.delivered.baseFeeGwei = mergedBlock.baseFeeGwei;
    auction.delivered.blobCount = mergedBlock.blobCount;
    auction.delivered.txCount = mergedBlock.txCount;
    auction.delivered.isLocal = mergedBlock.isLocal;
    if (mergedBlock.txTypeCounts) auction.delivered.txTypeCounts = mergedBlock.txTypeCounts;
    if (Array.isArray(mergedBlock.curatedTxs)) auction.delivered.curatedTxs = mergedBlock.curatedTxs;
    if (Array.isArray(mergedBlock.topTxs)) auction.delivered.topTxs = mergedBlock.topTxs;
  }
  return auction;
}

/**
 * Fetch and merge confirmed full-block transactions, waiting up to timeoutMs
 * while still letting the RPC fetch finish populating the cache in the background.
 */
async function ensureFullBlockTxs(blockNumber, timeoutMs = 1800, fallbackBaseFeeGwei = 0) {
  const bn = Number(blockNumber);
  if (!Number.isInteger(bn) || bn <= 0) return blocksByNumber.get(bn) || null;

  const existing = blocksByNumber.get(bn);
  if (existing?.hasFullTxs) return existing;

  const fetchPromise = ethFeed
    .fetchFullBlockTxs(bn, fallbackBaseFeeGwei || existing?.baseFeeGwei || 0)
    .then((enriched) => {
      if (enriched) return mergeBlock(enriched);
      return blocksByNumber.get(bn) || null;
    })
    .catch(() => blocksByNumber.get(bn) || null);

  if (!timeoutMs || timeoutMs <= 0) {
    return await fetchPromise;
  }

  let timer;
  try {
    await Promise.race([
      fetchPromise,
      new Promise((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  return blocksByNumber.get(bn) || null;
}

function clearVanillaTimer(blockNumber) {
  const t = pendingVanillaTimers.get(blockNumber);
  if (t) {
    clearTimeout(t);
    pendingVanillaTimers.delete(blockNumber);
  }
}

function scheduleVanillaFallback(blockNumber, delayMs) {
  const bn = Number(blockNumber);
  if (!bn || releasedBlocks.has(bn)) return;
  const blk = blocksByNumber.get(bn);
  if (blk && Number(blk.valueEth) > 0) return;

  // Replace existing timer only if new delay is shorter
  clearVanillaTimer(bn);
  const timer = setTimeout(() => {
    pendingVanillaTimers.delete(bn);
    releaseVanillaBlock(bn).catch((err) => {
      console.warn(`[server] vanilla release error for #${bn}:`, err?.message || err);
    });
  }, delayMs);
  pendingVanillaTimers.set(bn, timer);
}

async function releaseVanillaBlock(blockNumber) {
  const bn = Number(blockNumber);
  if (!bn || releasedBlocks.has(bn)) return;

  const pre = blocksByNumber.get(bn);
  if (!pre || Number(pre.valueEth) > 0) return;

  await ensureFullBlockTxs(bn, 1800, pre.baseFeeGwei || 0);

  // Re-check after await in case PBS settled while we fetched txs
  if (releasedBlocks.has(bn)) return;
  const latest = blocksByNumber.get(bn);
  if (!latest || Number(latest.valueEth) > 0) return;

  releasedBlocks.add(bn);
  const merged = mergeBlock({
    blockNumber: bn,
    valueEth: 0,
    isLocal: true,
    released: true,
    builder: latest.extraDataTag || 'Vanilla',
  });

  const slot = merged.slot ?? Math.floor((merged.timestamp - GENESIS_SEC) / SLOT_DURATION_SEC);
  const vanillaAuction = {
    slot,
    slotStartMs: getSlotStartMs(slot),
    isLive: false,
    isLocal: true,
    source: 'vanilla',
    totalBids: 0,
    builderCount: 0,
    relays: [],
    builders: [],
    winner: {
      builder: merged.builder,
      colorIdx: merged.colorIdx,
      valueEth: 0,
      revealMs: 400,
      blockNumber: merged.blockNumber,
      blockHash: merged.blockHash,
      relays: [],
      proposerFeeRecipient: merged.miner || '',
      numTx: merged.txCount ?? merged.numTx ?? 0,
      gasUsed: merged.gasUsed,
      gasLimit: merged.gasLimit,
    },
    delivered: {
      slot,
      blockNumber: merged.blockNumber,
      blockHash: merged.blockHash,
      builder: merged.builder,
      builderRaw: merged.builder,
      builderPubkey: '',
      colorIdx: merged.colorIdx,
      proposerPubkey: '',
      proposerFeeRecipient: merged.miner || '',
      valueEth: 0,
      valueWei: '0',
      numTx: merged.txCount ?? merged.numTx ?? 0,
      txCount: merged.txCount ?? merged.numTx ?? 0,
      gasUsed: merged.gasUsed,
      gasLimit: merged.gasLimit,
      relays: [],
      revealMs: 400,
      bidCount: 0,
      builderCount: 0,
      timestampMs: merged.timestampMs,
      baseFeeGwei: merged.baseFeeGwei,
      blobCount: merged.blobCount,
      isLocal: true,
      txTypeCounts: merged.txTypeCounts,
      curatedTxs: merged.curatedTxs,
      topTxs: merged.topTxs,
    },
    shortfall: null,
    blockTxs: merged.curatedTxs || [],
    txTypeCounts: merged.txTypeCounts || null,
    topTxs: merged.topTxs || [],
  };

  if (!pbsFeed.currentAuction || slot > pbsFeed.currentAuction.slot) {
    pbsFeed.currentAuction = vanillaAuction;
  }
  pbsFeed.slotCache.set(slot, vanillaAuction);

  broadcastSse('auction_update', {
    event: 'slot_settled',
    auction: vanillaAuction,
    block: merged,
  });
}

function getSettledRecentBlocks(limit = 12) {
  const now = Date.now();
  const all = Array.from(blocksByNumber.values()).sort((a, b) => b.blockNumber - a.blockNumber);
  const hasAnyPbsBlock = all.some((b) => Number(b.valueEth) > 0);

  const settled = all.filter((b) => {
    if (Number(b.valueEth) > 0) return true;
    if (b.isLocal && b.released) return true;
    // Exclude brand-new unsettled execution head blocks (< 18s old or still at tip while PBS blocks exist)
    const ageMs = now - (b.seenAtMs || b.timestampMs || 0);
    if (hasAnyPbsBlock && (b.blockNumber >= latestHeadBlockNumber || ageMs < 18000)) {
      return false;
    }
    return ageMs >= 18000;
  });

  // Fallback to all only if zero settled blocks exist yet (e.g. cold startup without relays)
  const list = settled.length > 0 ? settled.slice(0, limit) : all.slice(0, limit);

  // Keep payload snappy: keep full curatedTxs on latest 3 blocks, topTxs + txTypeCounts on all
  return list.map((b, idx) => {
    if (idx < 3) return b;
    const { curatedTxs: _omit, ...rest } = b;
    return rest;
  });
}

function getFeedStatus() {
  const eth = ethFeed.getStatus();
  const pbs = pbsFeed.getStatus();
  return {
    eth: eth.state,
    ethEndpoint: eth.endpoint,
    pbs: pbs.state,
    pbsSource: pbs.source,
    fallbackActive: pbs.fallbackActive,
    syncMode: '1-block-lag',
    clients: sseClients.size,
    uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
  };
}

function broadcastSse(eventName, payload) {
  if (sseClients.size === 0) return;
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      if (!res.writableEnded) {
        res.write(frame);
      } else {
        sseClients.delete(res);
      }
    } catch {
      sseClients.delete(res);
    }
  }
}

// Wire EthereumFeed events (1-block-lag: fetch full txs immediately, emit statsOnly HUD tick)
ethFeed.on('new_head', (head, meta) => {
  const merged = mergeBlock({ ...head, seenAtMs: Date.now() });
  if (!merged) return;

  const bn = merged.blockNumber;
  const prevTip = latestHeadBlockNumber;
  if (bn > latestHeadBlockNumber) {
    latestHeadBlockNumber = bn;
  }

  // Immediately kick off full-block tx fetch in background so it's cached when PBS settles!
  ensureFullBlockTxs(bn, 8000, merged.baseFeeGwei || 0).catch(() => {});

  if (!meta?.initial) {
    // Emit lightweight HUD stats update ONLY — do not push unsettled LOCAL block onto visual chain
    broadcastSse('new_head', {
      statsOnly: true,
      headBlockNumber: bn,
      baseFeeGwei: merged.baseFeeGwei,
      blobCount: merged.blobCount,
      stats: ethFeed.getStats(),
    });

    // 1-Block Lag Vanilla Fallback:
    // When block #N+1 arrives, give #N a short 2.5s grace window for pbs.show settlement;
    // if #N still has no PBS bid, release it cleanly as genuine vanilla (isLocal: true).
    if (prevTip > 0 && bn > prevTip) {
      for (let prev = Math.max(prevTip, bn - 2); prev < bn; prev++) {
        const prevBlk = blocksByNumber.get(prev);
        if (prevBlk && !releasedBlocks.has(prev) && !(Number(prevBlk.valueEth) > 0)) {
          scheduleVanillaFallback(prev, 2500);
        }
      }
    }
    // Safety 14s timer for the current block itself in case the next slot is missed
    if (!releasedBlocks.has(bn) && !(Number(merged.valueEth) > 0)) {
      scheduleVanillaFallback(bn, 14000);
    }
  }
});

ethFeed.on('tx_batch', (batchPayload) => {
  broadcastSse('tx_batch', batchPayload);
});

ethFeed.on('status', () => {
  broadcastSse('feed_status', getFeedStatus());
});

// Wire PbsFeed events
pbsFeed.on('delivered_block', (summary, meta) => {
  const merged = mergeBlock({
    ...summary,
    isLocal: !(Number(summary.valueEth) > 0),
    released: true,
  });
  if (merged && Number(merged.valueEth) > 0) {
    clearVanillaTimer(merged.blockNumber);
    if (meta?.initial) {
      releasedBlocks.add(merged.blockNumber);
    }
  }
});

pbsFeed.on('auction_update', async ({ event, auction, block }) => {
  try {
    if (block && block.blockNumber) {
      const bn = Number(block.blockNumber);
      clearVanillaTimer(bn);

      // Merge PBS data first
      const initialMerged = mergeBlock({
        ...block,
        isLocal: !(Number(block.valueEth) > 0),
        released: true,
      });

      // Wait up to 1800ms for full confirmed block transactions (usually already cached from new_head!)
      const mergedBlock = (await ensureFullBlockTxs(bn, 1800, initialMerged?.baseFeeGwei || 0)) || initialMerged;
      mergedBlock.isLocal = !(Number(mergedBlock.valueEth) > 0);
      mergedBlock.released = true;
      releasedBlocks.add(bn);

      attachBlockDataToAuction(auction, mergedBlock);

      broadcastSse('auction_update', {
        event,
        auction,
        block: mergedBlock,
      });
    } else {
      broadcastSse('auction_update', {
        event,
        auction,
        block: null,
      });
    }
  } catch (err) {
    console.warn('[server] auction_update broadcast error:', err?.message || err);
  }
});

pbsFeed.on('eth_price', (pricePayload) => {
  broadcastSse('eth_price', pricePayload);
});

pbsFeed.on('status', () => {
  broadcastSse('feed_status', getFeedStatus());
});

function sendJson(res, statusCode, body, extraHeaders = {}) {
  const data = JSON.stringify(body);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'content-length': Buffer.byteLength(data),
    ...extraHeaders,
  });
  res.end(data);
}

// Stateless PBS proxy cache (parity with Cloudflare Worker src/worker.mjs)
const PBS_SHOW_ORIGIN = 'https://pbs.show';
const PBS_DIRECT_RELAYS = [
  { id: 'ultrasound', url: 'https://relay.ultrasound.money' },
  { id: 'titan', url: 'https://titanrelay.xyz' },
  { id: 'flashbots', url: 'https://boost-relay.flashbots.net' },
];
const pbsSlotProxyCache = new Map(); // slot -> { body, expiresAt, cacheControl }
const pbsDeliveredProxyCache = new Map(); // limit -> { body, expiresAt }
const MAX_PBS_PROXY_SLOTS = 60;

async function fetchJsonTimed(url, timeoutMs = 5000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function handleStatelessPbsSlot(res, slotStr) {
  const slot = Number(slotStr);
  if (!/^\d+$/.test(slotStr) || !Number.isSafeInteger(slot) || slot <= 0) {
    sendJson(res, 400, { error: 'Invalid slot number' });
    return;
  }

  const now = Date.now();
  const cached = pbsSlotProxyCache.get(slot);
  if (cached && cached.expiresAt > now) {
    // Refresh LRU order
    pbsSlotProxyCache.delete(slot);
    pbsSlotProxyCache.set(slot, cached);
    sendJson(res, 200, cached.body, { 'cache-control': cached.cacheControl });
    return;
  }

  // 1. Try pbs.show (5s timeout)
  try {
    const raw = await fetchJsonTimed(`${PBS_SHOW_ORIGIN}/api/slot/${slot}`, 5000);
    const hasData = Boolean(raw && (raw.delivered || (raw.cols?.v && raw.cols.v.length > 0)));
    if (hasData) {
      const body = {
        source: 'pbs.show',
        slot,
        raw,
        delivered: raw.delivered || null,
        bids: null,
      };
      const isSettled = Boolean(raw.delivered);
      const cacheControl = isSettled ? 'public, max-age=3600' : 'public, max-age=5';
      const ttlMs = isSettled ? 3600_000 : 5_000;
      if (pbsSlotProxyCache.size >= MAX_PBS_PROXY_SLOTS) {
        const oldest = pbsSlotProxyCache.keys().next().value;
        pbsSlotProxyCache.delete(oldest);
      }
      pbsSlotProxyCache.set(slot, { body, expiresAt: now + ttlMs, cacheControl });
      sendJson(res, 200, body, { 'cache-control': cacheControl });
      return;
    }
  } catch {
    // Fall through to direct MEV-Boost relays
  }

  // 2. Fallback to direct MEV-Boost relays
  const [delivResults, bidResults] = await Promise.all([
    Promise.allSettled(
      PBS_DIRECT_RELAYS.map((r) =>
        fetchJsonTimed(
          `${r.url}/relay/v1/data/bidtraces/proposer_payload_delivered?slot=${slot}`,
          5000
        ).then((rows) => ({ relayId: r.id, rows: Array.isArray(rows) ? rows : [] }))
      )
    ),
    Promise.allSettled(
      PBS_DIRECT_RELAYS.map((r) =>
        fetchJsonTimed(
          `${r.url}/relay/v1/data/bidtraces/builder_blocks_received?slot=${slot}&limit=400`,
          5000
        ).then((rows) => ({ relayId: r.id, rows: Array.isArray(rows) ? rows : [] }))
      )
    ),
  ]);

  let delivered = null;
  const deliveredRelays = [];
  for (const r of delivResults) {
    if (r.status !== 'fulfilled') continue;
    const match = r.value.rows.find((row) => Number(row.slot) === slot);
    if (match) {
      deliveredRelays.push(r.value.relayId);
      if (!delivered) delivered = { ...match };
    }
  }
  if (delivered) delivered.relays = deliveredRelays;

  const bids = [];
  for (const r of bidResults) {
    if (r.status !== 'fulfilled') continue;
    for (const bid of r.value.rows) {
      bids.push({ ...bid, _relay: r.value.relayId });
    }
  }

  const hasRelayData = Boolean(delivered || bids.length > 0);
  const body = {
    source: 'direct-relays',
    slot,
    raw: null,
    delivered,
    bids,
  };
  const cacheControl = hasRelayData ? 'public, max-age=3600' : 'public, max-age=5';
  const ttlMs = hasRelayData ? 3600_000 : 5_000;
  if (pbsSlotProxyCache.size >= MAX_PBS_PROXY_SLOTS) {
    const oldest = pbsSlotProxyCache.keys().next().value;
    pbsSlotProxyCache.delete(oldest);
  }
  pbsSlotProxyCache.set(slot, { body, expiresAt: now + ttlMs, cacheControl });
  sendJson(res, 200, body, { 'cache-control': cacheControl });
}

async function handleStatelessPbsDelivered(res, urlObj) {
  const rawLimit = Number(urlObj.searchParams.get('limit') || 12);
  const limit = Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 12));
  const now = Date.now();
  const cached = pbsDeliveredProxyCache.get(limit);
  if (cached && cached.expiresAt > now) {
    sendJson(res, 200, cached.body, { 'cache-control': 'public, max-age=6' });
    return;
  }

  for (const relay of PBS_DIRECT_RELAYS) {
    try {
      const items = await fetchJsonTimed(
        `${relay.url}/relay/v1/data/bidtraces/proposer_payload_delivered?limit=${limit}`,
        5000
      );
      if (Array.isArray(items) && items.length > 0) {
        const body = { source: 'direct-relays', relay: relay.id, items };
        pbsDeliveredProxyCache.set(limit, { body, expiresAt: now + 6000 });
        sendJson(res, 200, body, { 'cache-control': 'public, max-age=6' });
        return;
      }
    } catch {
      // Try next relay
    }
  }

  sendJson(
    res,
    200,
    { source: 'direct-relays', relay: null, items: [] },
    { 'cache-control': 'public, max-age=5' }
  );
}

async function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? '/index.html' : pathname;
  try {
    relPath = decodeURIComponent(relPath);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  // Normalize and prevent directory traversal outside PUBLIC_DIR
  const safeRel = path.posix.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, '.' + (safeRel.startsWith('/') ? safeRel : '/' + safeRel));
  if (!fullPath.startsWith(PUBLIC_DIR + path.sep) && fullPath !== PUBLIC_DIR) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(fullPath);
    const targetPath = stat.isDirectory() ? path.join(fullPath, 'index.html') : fullPath;
    if (!targetPath.startsWith(PUBLIC_DIR + path.sep)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const content = await fs.readFile(targetPath);
    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isImmutable = ext === '.woff2' || ext === '.png' || ext === '.webp';

    res.writeHead(200, {
      'content-type': contentType,
      'content-length': content.length,
      'cache-control': isImmutable ? 'public, max-age=86400' : 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(content);
    }
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, HEAD, OPTIONS',
      'access-control-allow-headers': 'Content-Type',
    });
    res.end();
    return;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let urlObj;
  try {
    urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const pathname = urlObj.pathname;

  // Stateless edge-cached PBS proxy routes (exact parity with Cloudflare Worker src/worker.mjs)
  if (pathname === '/api/pbs/delivered') {
    await handleStatelessPbsDelivered(res, urlObj);
    return;
  }

  if (pathname.startsWith('/api/pbs/slot/')) {
    const slotStr = pathname.slice('/api/pbs/slot/'.length).split('/')[0];
    await handleStatelessPbsSlot(res, slotStr);
    return;
  }

  // API routes
  if (pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      runtime: 'node',
      syncMode: 'serverless-1-block-lag',
      uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
      feedStatus: getFeedStatus(),
      stats: ethFeed.getStats(),
      ethUsd: pbsFeed.ethUsd,
      blocksCached: blocksByNumber.size,
      auctionsCached: pbsFeed.slotCache.size,
      headBlockNumber: latestHeadBlockNumber,
    });
    return;
  }

  if (pathname === '/api/bootstrap') {
    const currentAuction = pbsFeed.currentAuction;
    if (currentAuction?.delivered?.blockNumber) {
      const merged = blocksByNumber.get(currentAuction.delivered.blockNumber);
      if (merged) attachBlockDataToAuction(currentAuction, merged);
    }

    sendJson(res, 200, {
      genesisSec: GENESIS_SEC,
      slotDurationSec: SLOT_DURATION_SEC,
      ethUsd: pbsFeed.ethUsd,
      feedStatus: getFeedStatus(),
      stats: ethFeed.getStats(),
      recentBlocks: getSettledRecentBlocks(12),
      currentAuction,
      recentTxs: ethFeed.recentTxs.slice(0, 24),
    });
    return;
  }

  if (pathname.startsWith('/api/slot/')) {
    const slotStr = pathname.slice('/api/slot/'.length).split('/')[0];
    const slotNum = Number(slotStr);
    if (!/^\d+$/.test(slotStr) || !Number.isSafeInteger(slotNum) || slotNum <= 0) {
      sendJson(res, 400, { error: 'Invalid slot number' });
      return;
    }
    try {
      const auction = await pbsFeed.getSlot(slotNum);
      if (!auction) {
        sendJson(res, 404, { error: `Slot ${slotNum} not found` });
        return;
      }
      // Enrich slot auction & delivered block with confirmed txTypeCounts, topTxs, curatedTxs on demand
      if (auction.delivered?.blockNumber) {
        const merged = await ensureFullBlockTxs(auction.delivered.blockNumber, 4000);
        if (merged) {
          attachBlockDataToAuction(auction, merged);
        }
      }
      sendJson(res, 200, auction);
    } catch (err) {
      sendJson(res, 502, { error: err?.message || 'Upstream slot fetch failed' });
    }
    return;
  }

  if (pathname === '/api/stream') {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();

    sseClients.add(res);
    // Send immediate feed_status + keepalive comment
    res.write(`: connected\n\n`);
    res.write(`event: feed_status\ndata: ${JSON.stringify(getFeedStatus())}\n\n`);

    const cleanup = () => {
      sseClients.delete(res);
    };
    req.on('close', cleanup);
    res.on('error', cleanup);
    return;
  }

  // Static files from ./public
  await serveStatic(req, res, pathname);
});

// Heartbeat ping every 15s for all SSE clients
const pingTimer = setInterval(() => {
  if (sseClients.size === 0) return;
  for (const res of sseClients) {
    try {
      if (!res.writableEnded) {
        res.write(': ping\n\n');
      } else {
        sseClients.delete(res);
      }
    } catch {
      sseClients.delete(res);
    }
  }
}, 15000);

function shutdown(signal) {
  console.log(`[server] received ${signal}, shutting down cleanly...`);
  clearInterval(pingTimer);
  for (const t of pendingVanillaTimers.values()) clearTimeout(t);
  pendingVanillaTimers.clear();
  ethFeed.stop();
  pbsFeed.stop();
  for (const res of sseClients) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  sseClients.clear();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (err) => {
  console.error('[server] uncaughtException:', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[server] unhandledRejection:', err);
});

// Start listening immediately and kick off live feeds + initial full-block tx enrichment
server.listen(PORT, HOST, () => {
  console.log(`[mempool.fm] listening on http://${HOST}:${PORT}`);
  Promise.allSettled([ethFeed.start(), pbsFeed.start()]).then(async () => {
    // Immediately enrich active currentAuction block with confirmed full-block txs
    const activeBn = pbsFeed.currentAuction?.delivered?.blockNumber;
    if (activeBn) {
      const merged = await ensureFullBlockTxs(activeBn, 4000);
      if (merged && pbsFeed.currentAuction) {
        attachBlockDataToAuction(pbsFeed.currentAuction, merged);
      }
    }

    // Non-blocking background pre-fetch of top 3 settled recent blocks
    const recent = getSettledRecentBlocks(4);
    for (const blk of recent) {
      if (blk.blockNumber && !blk.hasFullTxs) {
        ensureFullBlockTxs(blk.blockNumber, 6000, blk.baseFeeGwei || 0).catch(() => {});
      }
    }

    console.log(
      `[mempool.fm] bootstrap ready: ${blocksByNumber.size} blocks, auction slot ${pbsFeed.currentAuction?.slot ?? 'none'} (${pbsFeed.currentAuction?.blockTxs?.length ?? 0} curated txs), ETH=$${pbsFeed.ethUsd}`
    );
  });
});
