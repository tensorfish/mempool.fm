// 100% Browser-Native Serverless Ethereum & PBS Feed Engine
// Zero SSE / WebSocket server required — talks directly to CORS-enabled Ethereum JSON-RPC,
// Coinbase ETH/USD spot, and a tiny stateless edge-cached PBS CORS proxy (/api/pbs/*),
// degrading gracefully to pure RPC static mode if /api/pbs/* is unavailable.

import { parseBigIntSafe } from './protocol-labels.js';
import {
  GENESIS_SEC,
  SLOT_DURATION_SEC,
  colorIdxForBuilder,
  curateBlockTxs,
  getSlotStartMs,
  isHumanBuilderName,
  normalizeRpcBlockHeader,
  parseDirectRelaySlot,
  parsePbsShowSlot,
  parseRelayDeliveredItem,
} from './pbs-parser.js';

const RPC_ENDPOINTS = [
  { name: 'publicnode', url: 'https://ethereum-rpc.publicnode.com' },
  { name: 'drpc', url: 'https://eth.drpc.org' },
];

const COINBASE_ETH_USD_URL = 'https://api.coinbase.com/v2/prices/ETH-USD/spot';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class LruMap {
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
  values() {
    return this.map.values();
  }
}

export function createClientFeed({
  onBootstrap,
  onAuction,
  onStats,
  onEthPrice,
  onStatus,
  onProgress,
} = {}) {
  let stopped = true;
  let pollTimer = null;
  let priceTimer = null;
  let pollInFlight = false;

  let rpcIdx = 0;
  let rpcProvider = RPC_ENDPOINTS[0].name;
  let connected = false;
  let pbsSource = 'pbs.show';
  let pbsFallback = false;
  let mode = 'serverless'; // 'serverless' | 'static'
  let pbsProxyDisabledUntil = 0;

  let ethUsd = 0;
  let headBlockNumber = 0;
  let lastReleasedBlockNum = 0;
  let lastBaseFeeGwei = 0;
  let lastTps = 0;
  let lastTxTypeCounts = null;

  const pubkeyCache = new Map(); // lowercase pubkey -> human builder name
  const slotCache = new LruMap(30); // slot -> SlotAuction
  const blockCache = new LruMap(24); // blockNumber -> merged Block

  function emitStatus() {
    if (typeof onStatus === 'function') {
      onStatus({
        connected,
        pbsSource,
        pbsFallback,
        rpcProvider,
        mode,
      });
    }
  }

  function buildFeedStatus() {
    return {
      eth: connected ? 'live' : 'reconnecting',
      ethEndpoint: RPC_ENDPOINTS[rpcIdx % RPC_ENDPOINTS.length].url,
      rpcProvider,
      pbs: mode === 'static' ? 'static' : (pbsFallback ? 'fallback' : 'live'),
      pbsSource,
      fallbackActive: pbsFallback,
      syncMode: 'serverless-1-block-lag',
      mode,
    };
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: ac.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function rpcCall(body, timeoutMs = 8500) {
    let lastErr = null;
    for (let attempt = 0; attempt < RPC_ENDPOINTS.length; attempt++) {
      const idx = (rpcIdx + attempt) % RPC_ENDPOINTS.length;
      const ep = RPC_ENDPOINTS[idx];
      try {
        const res = await fetchWithTimeout(
          ep.url,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          },
          timeoutMs
        );
        if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
        const json = await res.json();
        if (json?.error) throw new Error(json.error.message || 'RPC error');
        rpcIdx = idx;
        rpcProvider = ep.name;
        if (!connected) {
          connected = true;
          emitStatus();
        }
        return json;
      } catch (err) {
        lastErr = err;
      }
    }
    connected = false;
    emitStatus();
    throw lastErr || new Error('All Ethereum RPC endpoints failed');
  }

  async function fetchBlockNumber() {
    const resp = await rpcCall({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_blockNumber',
      params: [],
    });
    const bn = Number(parseBigIntSafe(resp?.result));
    if (!bn) throw new Error('Invalid eth_blockNumber');
    return bn;
  }

  async function fetchRpcBlock(blockNumber, includeTxs = true) {
    const bn = Number(blockNumber);
    if (!Number.isInteger(bn) || bn <= 0) return null;
    const hex = '0x' + bn.toString(16);
    const resp = await rpcCall(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getBlockByNumber',
        params: [hex, includeTxs],
      },
      includeTxs ? 9500 : 7500
    );
    const raw = resp?.result;
    if (!raw) return null;

    const header = normalizeRpcBlockHeader(raw);
    if (!header) return null;

    if (includeTxs && Array.isArray(raw.transactions)) {
      const curated = curateBlockTxs(raw.transactions, header.baseFeeGwei, {
        blockNumber: header.blockNumber,
        timestampMs: header.timestampMs,
      });
      return {
        ...header,
        txCount: curated.txCount,
        numTx: curated.txCount,
        txTypeCounts: curated.txTypeCounts,
        curatedTxs: curated.curatedTxs,
        topTxs: curated.topTxs,
        hasFullTxs: true,
      };
    }

    return header;
  }

  async function fetchEthPrice() {
    try {
      const res = await fetchWithTimeout(
        COINBASE_ETH_USD_URL,
        { headers: { accept: 'application/json' } },
        6000
      );
      if (!res.ok) return ethUsd;
      const json = await res.json();
      const amount = Number(json?.data?.amount);
      if (Number.isFinite(amount) && amount > 0) {
        ethUsd = Number(amount.toFixed(2));
        if (typeof onEthPrice === 'function') {
          onEthPrice(ethUsd);
        }
      }
    } catch {
      // Keep last known ETH/USD price
    }
    return ethUsd;
  }

  async function fetchPbsSlot(slotNum) {
    const slot = Number(slotNum);
    if (!Number.isInteger(slot) || slot <= 0) return null;
    if (Date.now() < pbsProxyDisabledUntil) return null;

    try {
      const res = await fetchWithTimeout(
        `/api/pbs/slot/${slot}`,
        { headers: { accept: 'application/json' } },
        6500
      );
      if (res.status === 404) {
        // Pure static host without /api/pbs/* edge proxy
        const text = await res.text().catch(() => '');
        if (!text.includes('"slot"') && !text.includes('"source"')) {
          mode = 'static';
          pbsSource = 'rpc-only';
          pbsFallback = true;
          pbsProxyDisabledUntil = Date.now() + 60000;
          emitStatus();
          return null;
        }
        return null;
      }
      if (!res.ok) return null;

      const payload = await res.json();
      mode = 'serverless';

      if (payload?.source === 'pbs.show' && payload.raw) {
        pbsSource = 'pbs.show';
        pbsFallback = false;
        emitStatus();
        return parsePbsShowSlot(payload.raw, pubkeyCache);
      }
      if (payload?.source === 'direct-relays') {
        pbsSource = 'direct-relays';
        pbsFallback = true;
        emitStatus();
        return parseDirectRelaySlot(slot, payload.delivered, payload.bids, pubkeyCache);
      }
      // Handle direct unwrapped pbs.show schema if returned
      if (payload?.slot && (payload.cols || payload.delivered)) {
        pbsSource = 'pbs.show';
        pbsFallback = false;
        emitStatus();
        return parsePbsShowSlot(payload, pubkeyCache);
      }
      return null;
    } catch {
      return null;
    }
  }

  async function fetchPbsDelivered(limit = 12) {
    if (Date.now() < pbsProxyDisabledUntil) return [];
    try {
      const res = await fetchWithTimeout(
        `/api/pbs/delivered?limit=${limit}`,
        { headers: { accept: 'application/json' } },
        6500
      );
      if (res.status === 404) {
        mode = 'static';
        pbsSource = 'rpc-only';
        pbsFallback = true;
        pbsProxyDisabledUntil = Date.now() + 60000;
        emitStatus();
        return [];
      }
      if (!res.ok) return [];
      const data = await res.json();
      const relayId = data?.relay || 'ultrasound';
      const rows = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
      return rows.map((row) => ({ row, relayId }));
    } catch {
      return [];
    }
  }

  function mergeBlock(incoming) {
    if (!incoming || !incoming.blockNumber) return null;
    const bn = Number(incoming.blockNumber);
    const existing = blockCache.get(bn) || {};

    const relays = Array.from(
      new Set([
        ...(Array.isArray(existing.relays) ? existing.relays : []),
        ...(Array.isArray(incoming.relays) ? incoming.relays : []),
      ])
    );

    const extraDataTag = incoming.extraDataTag || existing.extraDataTag || '';
    const candidates = [incoming.builder, existing.builder, extraDataTag];
    let builder = candidates.find((c) => isHumanBuilderName(c)) || '';
    if (!builder) {
      builder = incoming.builder || existing.builder || extraDataTag || 'Vanilla';
    }
    const colorIdx = colorIdxForBuilder(builder);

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
    const hasBid = Number(valueEth) > 0;
    const isLocal = hasBid ? false : (incoming.isLocal ?? existing.isLocal ?? false);
    const txCount = incoming.txCount ?? existing.txCount ?? incoming.numTx ?? existing.numTx ?? null;

    const merged = {
      blockNumber: bn,
      blockHash: incoming.blockHash || existing.blockHash || '',
      parentHash: incoming.parentHash || existing.parentHash || '',
      slot,
      timestamp: Math.floor(timestampMs / 1000),
      timestampMs,
      baseFeeGwei: incoming.baseFeeGwei ?? existing.baseFeeGwei ?? null,
      gasUsed,
      gasLimit,
      gasUtilization,
      blobGasUsed: incoming.blobGasUsed ?? existing.blobGasUsed ?? 0,
      blobCount: incoming.blobCount ?? existing.blobCount ?? 0,
      extraDataTag,
      miner: incoming.miner || existing.miner || '',
      builder,
      builderPubkey: incoming.builderPubkey || existing.builderPubkey || '',
      colorIdx,
      valueEth: hasBid ? valueEth : (isLocal ? 0 : valueEth),
      isLocal,
      relays,
      proposerFeeRecipient: incoming.proposerFeeRecipient || existing.proposerFeeRecipient || '',
      numTx: txCount,
      txCount,
      bidCount: incoming.bidCount ?? existing.bidCount ?? null,
      builderCount: incoming.builderCount ?? existing.builderCount ?? null,
      revealMs: incoming.revealMs ?? existing.revealMs ?? null,
      shortfall: incoming.shortfall ?? existing.shortfall ?? null,
      hasFullTxs: Boolean(incoming.hasFullTxs || existing.hasFullTxs),
      txTypeCounts: incoming.txTypeCounts || existing.txTypeCounts || null,
      curatedTxs: incoming.curatedTxs || existing.curatedTxs || null,
      topTxs: incoming.topTxs || existing.topTxs || null,
    };

    blockCache.set(bn, merged);
    return merged;
  }

  function buildVanillaAuction(block) {
    const slot = block.slot;
    const builder = block.extraDataTag || block.builder || 'Vanilla';
    const colorIdx = colorIdxForBuilder(builder);
    const txCount = block.txCount ?? block.numTx ?? 0;

    return {
      slot,
      slotStartMs: getSlotStartMs(slot),
      isLive: false,
      isLocal: true,
      source: mode === 'static' ? 'rpc-only' : 'vanilla',
      totalBids: 0,
      builderCount: 0,
      relays: [],
      builders: [],
      winner: {
        builder,
        colorIdx,
        valueEth: 0,
        revealMs: 400,
        blockNumber: block.blockNumber,
        blockHash: block.blockHash,
        relays: [],
        proposerFeeRecipient: block.miner || '',
        numTx: txCount,
        gasUsed: block.gasUsed,
        gasLimit: block.gasLimit,
      },
      delivered: {
        slot,
        blockNumber: block.blockNumber,
        blockHash: block.blockHash,
        builder,
        builderRaw: builder,
        builderPubkey: '',
        colorIdx,
        proposerPubkey: '',
        proposerFeeRecipient: block.miner || '',
        valueEth: 0,
        valueWei: '0',
        numTx: txCount,
        txCount,
        gasUsed: block.gasUsed,
        gasLimit: block.gasLimit,
        relays: [],
        revealMs: 400,
        bidCount: 0,
        builderCount: 0,
        timestampMs: block.timestampMs,
        baseFeeGwei: block.baseFeeGwei,
        blobCount: block.blobCount,
        isLocal: true,
        txTypeCounts: block.txTypeCounts,
        curatedTxs: block.curatedTxs,
        topTxs: block.topTxs,
      },
      shortfall: null,
      blockTxs: block.curatedTxs || [],
      txTypeCounts: block.txTypeCounts || null,
      topTxs: block.topTxs || [],
    };
  }

  function attachBlockToAuction(auction, block) {
    if (!auction || !block) return auction;
    if (Array.isArray(block.curatedTxs)) auction.blockTxs = block.curatedTxs;
    if (block.txTypeCounts) auction.txTypeCounts = block.txTypeCounts;
    if (Array.isArray(block.topTxs)) auction.topTxs = block.topTxs;
    if (auction.delivered) {
      auction.delivered.baseFeeGwei = block.baseFeeGwei;
      auction.delivered.blobCount = block.blobCount;
      auction.delivered.txCount = block.txCount;
      auction.delivered.isLocal = block.isLocal;
      if (block.txTypeCounts) auction.delivered.txTypeCounts = block.txTypeCounts;
      if (Array.isArray(block.curatedTxs)) auction.delivered.curatedTxs = block.curatedTxs;
      if (Array.isArray(block.topTxs)) auction.delivered.topTxs = block.topTxs;
    }
    return auction;
  }

  function mergeAuctionAndBlock(auction, rpcBlock) {
    let mergedBlock = rpcBlock ? mergeBlock(rpcBlock) : null;
    if (auction?.delivered) {
      const d = auction.delivered;
      mergedBlock = mergeBlock({
        ...d,
        slot: auction.slot,
        shortfall: auction.shortfall,
        isLocal: !(Number(d.valueEth) > 0),
      });
    } else if (mergedBlock) {
      mergedBlock = mergeBlock({
        ...mergedBlock,
        valueEth: mergedBlock.valueEth ?? 0,
        isLocal: !(Number(mergedBlock.valueEth) > 0),
      });
    }

    const finalAuction = auction
      ? attachBlockToAuction(auction, mergedBlock)
      : (mergedBlock ? buildVanillaAuction(mergedBlock) : null);

    if (finalAuction?.slot) {
      slotCache.set(finalAuction.slot, finalAuction);
    }
    return { auction: finalAuction, block: mergedBlock };
  }

  function getLatestBlocks(limit = 12) {
    return Array.from(blockCache.values())
      .sort((a, b) => b.blockNumber - a.blockNumber)
      .slice(0, limit);
  }

  async function processReleasedBlock(blockNumber, { retryPbs = true } = {}) {
    const rpcBlock = await fetchRpcBlock(blockNumber, true);
    if (!rpcBlock) return null;

    let auction = await fetchPbsSlot(rpcBlock.slot);

    // If PBS not yet indexed for this fresh 1-block-lagged slot, retry once after 2s!
    if (
      retryPbs &&
      mode !== 'static' &&
      (!auction || (!auction.delivered && (!auction.builders || auction.builders.length === 0)))
    ) {
      await sleep(2000);
      if (stopped) return null;
      const retried = await fetchPbsSlot(rpcBlock.slot);
      if (retried) auction = retried;
    }

    return mergeAuctionAndBlock(auction, rpcBlock);
  }

  function emitProgress(step, detail, pct) {
    if (typeof onProgress === 'function') {
      try {
        onProgress({ step, detail, pct });
      } catch {}
    }
  }

  async function bootstrap() {
    emitProgress(1, 'SYNCING RPC…', 18);

    // 1. Fetch head block number, ETH/USD spot, and recent delivered PBS blocks in parallel
    const [headNumRes, _priceRes, deliveredRes] = await Promise.allSettled([
      fetchBlockNumber(),
      fetchEthPrice(),
      fetchPbsDelivered(12),
    ]);

    if (stopped) return;
    if (headNumRes.status !== 'fulfilled') {
      throw headNumRes.reason;
    }

    headBlockNumber = headNumRes.value;
    const activeNum = Math.max(1, headBlockNumber - 1); // 1-block lag!
    lastReleasedBlockNum = activeNum;
    emitProgress(2, `BLK #${activeNum.toLocaleString('en-US')}`, 52);

    // 2. Fetch full activeNum block + recent 3 preceding headers in parallel
    const [activeRpc, b1, b2, b3] = await Promise.all([
      fetchRpcBlock(activeNum, true),
      fetchRpcBlock(activeNum - 1, false).catch(() => null),
      fetchRpcBlock(activeNum - 2, false).catch(() => null),
      fetchRpcBlock(activeNum - 3, false).catch(() => null),
    ]);

    if (stopped) return;
    emitProgress(3, `${activeRpc?.txCount ?? 0} TXS`, 82);

    // 3. Fetch full PBS auction for activeBlock.slot FIRST so pubkeyCache is warm for delivered items!
    let activeAuction = activeRpc ? await fetchPbsSlot(activeRpc.slot) : null;
    if (!activeAuction && b1) {
      // Fallback to activeSlot - 1 if activeSlot hasn't settled on relays yet
      const prevAuction = await fetchPbsSlot(b1.slot);
      if (prevAuction) activeAuction = prevAuction;
    }

    // Parse initial delivered blocks (using warmed pubkeyCache!) and merge with RPC headers
    const rawDelivered = deliveredRes.status === 'fulfilled' ? deliveredRes.value : [];
    for (const { row, relayId } of rawDelivered) {
      const parsed = parseRelayDeliveredItem(row, relayId, pubkeyCache);
      if (parsed && parsed.blockNumber <= activeNum) {
        mergeBlock(parsed);
      }
    }
    for (const hdr of [b1, b2, b3]) {
      if (hdr) mergeBlock(hdr);
    }

    // Merge active block & auction
    const { auction: currentAuction, block: activeBlock } = mergeAuctionAndBlock(
      activeAuction,
      activeRpc
    );

    const txCount = activeBlock?.txCount ?? 0;
    lastTps = Number((txCount / SLOT_DURATION_SEC).toFixed(1));
    lastBaseFeeGwei = activeBlock?.baseFeeGwei ?? 0;
    lastTxTypeCounts = activeBlock?.txTypeCounts ?? null;

    const stats = {
      tps: lastTps,
      baseFeeGwei: lastBaseFeeGwei,
      headBlockNumber,
      txTypeCounts: lastTxTypeCounts,
    };

    const recentBlocks = getLatestBlocks(12);
    emitProgress(4, `SLOT #${(currentAuction?.slot || activeRpc?.slot || 0).toLocaleString('en-US')}`, 100);
    emitStatus();

    if (typeof onBootstrap === 'function') {
      onBootstrap({
        genesisSec: GENESIS_SEC,
        slotDurationSec: SLOT_DURATION_SEC,
        ethUsd,
        feedStatus: buildFeedStatus(),
        stats,
        recentBlocks,
        currentAuction,
        recentTxs: activeBlock?.curatedTxs?.slice(0, 12) || [],
      });
    }

    // Background pre-enrich of activeNum - 1 & activeNum - 2 so Boarding-Pass clicks are instant
    Promise.allSettled([
      fetchRpcBlock(activeNum - 1, true).then((blk) => blk && mergeBlock(blk)),
      fetchRpcBlock(activeNum - 2, true).then((blk) => blk && mergeBlock(blk)),
    ]).catch(() => {});
  }

  async function pollTick() {
    if (stopped || pollInFlight) return;
    pollInFlight = true;
    try {
      const latestHead = await fetchBlockNumber();
      if (stopped) return;
      headBlockNumber = latestHead;

      const targetNum = latestHead - 1;
      if (targetNum > lastReleasedBlockNum) {
        // Release next block cleanly (if user tabbed away for several blocks, jump straight to latest 1-block-lagged block)
        const nextNum = targetNum;
        lastReleasedBlockNum = nextNum;

        const res = await processReleasedBlock(nextNum, { retryPbs: true });
        if (stopped || !res || !res.block) return;

        const { auction, block } = res;
        const txCount = block.txCount ?? 0;
        lastTps = Number((txCount / SLOT_DURATION_SEC).toFixed(1));
        lastBaseFeeGwei = block.baseFeeGwei ?? lastBaseFeeGwei;
        lastTxTypeCounts = block.txTypeCounts ?? lastTxTypeCounts;

        const stats = {
          tps: lastTps,
          baseFeeGwei: lastBaseFeeGwei,
          headBlockNumber: latestHead,
          txTypeCounts: lastTxTypeCounts,
        };

        if (typeof onStats === 'function') {
          onStats(stats);
        }
        if (typeof onAuction === 'function') {
          onAuction({ auction, block, stats });
        }
      }
    } catch {
      // Transient RPC poll error; next 3.5s tick will retry / failover
    } finally {
      pollInFlight = false;
    }
  }

  async function fetchSlotDetail(slotNum, blockNumber = null) {
    const slot = Number(slotNum);
    let cachedAuction = Number.isInteger(slot) && slot > 0 ? slotCache.get(slot) : null;
    let bn = Number(blockNumber || cachedAuction?.delivered?.blockNumber || 0);
    let cachedBlock = bn > 0 ? blockCache.get(bn) : null;

    if (cachedAuction && cachedBlock?.hasFullTxs) {
      return {
        auction: attachBlockToAuction(cachedAuction, cachedBlock),
        block: cachedBlock,
      };
    }

    const [fetchedAuction, fetchedBlock] = await Promise.all([
      cachedAuction || (Number.isInteger(slot) && slot > 0 ? fetchPbsSlot(slot) : Promise.resolve(null)),
      bn > 0 && !cachedBlock?.hasFullTxs ? fetchRpcBlock(bn, true).catch(() => null) : Promise.resolve(cachedBlock),
    ]);

    let finalBlock = fetchedBlock || cachedBlock;
    // If blockNumber wasn't provided initially, discover it from fetchedAuction and enrich!
    const discoveredBn = Number(fetchedAuction?.delivered?.blockNumber || 0);
    if (!finalBlock?.hasFullTxs && discoveredBn > 0) {
      const fullBlk = await fetchRpcBlock(discoveredBn, true).catch(() => null);
      if (fullBlk) finalBlock = fullBlk;
    }

    return mergeAuctionAndBlock(fetchedAuction, finalBlock);
  }

  function start() {
    if (!stopped) return;
    stopped = false;

    const initWithRetry = async (attempt = 0) => {
      if (stopped) return;
      try {
        await bootstrap();
        if (stopped) return;
        pollTimer = setInterval(pollTick, 3500);
        priceTimer = setInterval(fetchEthPrice, 60000);
      } catch (err) {
        if (stopped) return;
        const delay = Math.min(8000, 1200 * Math.pow(1.6, attempt));
        setTimeout(() => initWithRetry(attempt + 1), delay);
      }
    };

    initWithRetry();
  }

  function stop() {
    stopped = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (priceTimer) {
      clearInterval(priceTimer);
      priceTimer = null;
    }
  }

  return {
    start,
    stop,
    fetchSlotDetail,
    getLatestBlocks,
  };
}
