import { EventEmitter } from 'node:events';
import { TX_KINDS, classifyTx, parseBigIntSafe, weiToGwei } from './protocol-labels.mjs';

export const GENESIS_SEC = 1606824023;
export const SLOT_DURATION_SEC = 12;

const WS_ENDPOINTS = [
  'wss://ethereum-rpc.publicnode.com',
  'wss://eth.drpc.org',
];

const HTTP_ENDPOINTS = [
  'https://ethereum-rpc.publicnode.com',
  'https://eth.drpc.org',
];

const KIND_PRIORITY = {
  poison: 116,
  blob: 110,
  whale: 102,
  deploy: 96,
  approval: 92,
  exchange: 88,
  mev: 84,
  swap: 78,
  bridge: 72,
  defi: 68,
  nft: 64,
  token: 56,
  transfer: 20,
};

function createEmptyTypeCounts() {
  const counts = {};
  for (const k of TX_KINDS) counts[k] = 0;
  return counts;
}

const KNOWN_EXTRA_DATA_TAGS = [
  { pattern: /titan/i, label: 'Titan' },
  { pattern: /buildernet/i, label: 'BuilderNet' },
  { pattern: /beaverbuild/i, label: 'Beaver' },
  { pattern: /rsync/i, label: 'Rsync' },
  { pattern: /quasar/i, label: 'Quasar' },
  { pattern: /eureka/i, label: 'Eureka' },
  { pattern: /flashbots/i, label: 'Flashbots' },
  { pattern: /bloxroute/i, label: 'bloXroute' },
  { pattern: /bobthebuilder/i, label: 'BobTheBuilder' },
  { pattern: /bombora/i, label: 'Bombora' },
  { pattern: /jetbldr|jetbuilder/i, label: 'JetBuilder' },
  { pattern: /penguin/i, label: 'Penguin' },
  { pattern: /ultrasound/i, label: 'Ultrasound' },
  { pattern: /eth-builder/i, label: 'ETH-Builder' },
  { pattern: /f1b/i, label: 'F1B' },
  { pattern: /gambit/i, label: 'Gambit' },
  { pattern: /blocknative/i, label: 'Blocknative' },
];

export function decodeExtraData(hex) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x') || hex.length <= 2) {
    return '';
  }
  try {
    const buf = Buffer.from(hex.slice(2), 'hex');
    const raw = buf.toString('utf8').replace(/[^\x20-\x7E]/g, '').trim();
    if (!raw) return '';
    for (const { pattern, label } of KNOWN_EXTRA_DATA_TAGS) {
      if (pattern.test(raw)) return label;
    }
    return raw.slice(0, 32);
  } catch {
    return '';
  }
}

export function normalizeBlockHeader(header) {
  const blockNumber = Number(parseBigIntSafe(header.number));
  const timestamp = Number(parseBigIntSafe(header.timestamp));
  const slot = timestamp > GENESIS_SEC
    ? Math.floor((timestamp - GENESIS_SEC) / SLOT_DURATION_SEC)
    : Math.floor((Date.now() / 1000 - GENESIS_SEC) / SLOT_DURATION_SEC);

  const baseFeeGwei = Number(weiToGwei(header.baseFeePerGas).toFixed(4));
  const gasUsed = Number(parseBigIntSafe(header.gasUsed));
  const gasLimit = Number(parseBigIntSafe(header.gasLimit));
  const blobGasUsed = Number(parseBigIntSafe(header.blobGasUsed));
  const blobCount = blobGasUsed > 0 ? Math.round(blobGasUsed / 131072) : 0;
  const extraDataTag = decodeExtraData(header.extraData);
  const numTx = Array.isArray(header.transactions) ? header.transactions.length : null;

  return {
    blockNumber,
    blockHash: header.hash || '',
    parentHash: header.parentHash || '',
    slot,
    timestamp,
    timestampMs: timestamp * 1000,
    baseFeeGwei,
    gasUsed,
    gasLimit,
    gasUtilization: gasLimit > 0 ? Number((gasUsed / gasLimit).toFixed(4)) : 0,
    blobGasUsed,
    blobCount,
    extraDataTag,
    miner: header.miner ? String(header.miner).toLowerCase() : '',
    ...(numTx != null ? { numTx } : {}),
  };
}

async function jsonRpc(endpoint, body, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${endpoint}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const FULL_BLOCK_LRU_MAX = 20;
const fullBlockCache = new Map(); // blockNumber -> enriched full-block tx summary
const inFlightFullBlocks = new Map(); // blockNumber -> Promise

function fullBlockLruGet(bn) {
  if (!fullBlockCache.has(bn)) return null;
  const val = fullBlockCache.get(bn);
  fullBlockCache.delete(bn);
  fullBlockCache.set(bn, val);
  return val;
}

function fullBlockLruSet(bn, val) {
  if (fullBlockCache.has(bn)) {
    fullBlockCache.delete(bn);
  } else if (fullBlockCache.size >= FULL_BLOCK_LRU_MAX) {
    const oldest = fullBlockCache.keys().next().value;
    fullBlockCache.delete(oldest);
  }
  fullBlockCache.set(bn, val);
}

function scoreTxInterestingness(tx) {
  const base = KIND_PRIORITY[tx.kind] ?? 20;
  const tipBonus = Math.min(14, Math.log10(1 + (tx.priorityGwei || 0)) * 6);
  const valBonus = Math.min(18, Math.log10(1 + (tx.valueEth || 0)) * 9);
  const mevBonus = tx.isMev ? 6 : 0;
  const approvalBonus = tx.approvalScope === 'unlimited' ? 8 : (tx.approvalScope === 'revoke' ? 6 : 0);
  const knownVenueBonus = tx.actionLabel && tx.actionLabel !== 'DEX SWAP' && tx.actionLabel !== 'CALL' && tx.actionLabel !== 'ERC-20' ? 5 : 0;
  return base + tipBonus + valBonus + mevBonus + approvalBonus + knownVenueBonus;
}

const CURATE_KIND_ORDER = [
  'poison',
  'blob',
  'whale',
  'deploy',
  'approval',
  'exchange',
  'swap',
  'bridge',
  'defi',
  'nft',
  'mev',
  'token',
  'transfer',
];

const TOP_TX_KIND_ORDER = [
  'whale',
  'poison',
  'swap',
  'exchange',
  'approval',
  'blob',
  'defi',
  'bridge',
  'nft',
  'mev',
  'deploy',
  'token',
  'transfer',
];

/**
 * Select up to 28 diverse, high-signal transactions from a block and interleave
 * them cleanly across kinds & venues so the 12s meadow stream feels lively and varied.
 */
function curateBlockTxs(classified, maxCount = 28) {
  if (!classified || classified.length === 0) return [];

  // Group by kind and sort each bucket by distinct venue first, then interestingness
  const buckets = new Map();
  for (const k of CURATE_KIND_ORDER) buckets.set(k, []);
  for (const tx of classified) {
    const bucket = buckets.get(tx.kind) || buckets.get('transfer');
    bucket.push(tx);
  }

  for (const [kind, list] of buckets.entries()) {
    list.sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
    // Reorder within each bucket so distinct actionLabels / protocols come first!
    if (list.length > 1) {
      const distinctFirst = [];
      const repeats = [];
      const seenLabels = new Set();
      for (const tx of list) {
        const key = `${tx.actionLabel || ''}:${tx.protocol || ''}`;
        if (!seenLabels.has(key)) {
          seenLabels.add(key);
          distinctFirst.push(tx);
        } else {
          repeats.push(tx);
        }
      }
      buckets.set(kind, [...distinctFirst, ...repeats]);
    }
  }

  // Round-robin pick across non-empty kinds, guaranteeing rare kinds & capping plain transfers
  const picked = [];
  const pickedHashes = new Set();
  const perKindCaps = {
    poison: 4,
    blob: 3,
    whale: 4,
    deploy: 2,
    approval: 4,
    exchange: 5,
    swap: 8,
    bridge: 3,
    defi: 4,
    nft: 3,
    mev: 4,
    token: 6,
    transfer: 4,
  };
  const perKindPicked = Object.fromEntries(CURATE_KIND_ORDER.map((k) => [k, 0]));

  // Interleaved round-robin order (alternating heavy/rare/interesting kinds so output isn't clumped!)
  const interleaveCycle = [
    'swap',
    'token',
    'exchange',
    'poison',
    'approval',
    'blob',
    'whale',
    'defi',
    'swap',
    'mev',
    'bridge',
    'nft',
    'deploy',
    'transfer',
  ];

  let progressed = true;
  while (picked.length < maxCount && progressed) {
    progressed = false;
    for (const kind of interleaveCycle) {
      if (picked.length >= maxCount) break;
      if (perKindPicked[kind] >= (perKindCaps[kind] ?? 4)) continue;
      const list = buckets.get(kind);
      while (list && list.length > 0) {
        const candidate = list.shift();
        if (!pickedHashes.has(candidate.hash)) {
          pickedHashes.add(candidate.hash);
          picked.push(candidate);
          perKindPicked[kind] += 1;
          progressed = true;
          break;
        }
      }
    }
  }

  // If block was sparse on rare kinds and still < maxCount, top up from remaining high-signal txs
  if (picked.length < maxCount) {
    const leftover = [];
    for (const kind of CURATE_KIND_ORDER) {
      const list = buckets.get(kind);
      if (list?.length) leftover.push(...list);
    }
    leftover.sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
    for (const tx of leftover) {
      if (picked.length >= maxCount) break;
      if (!pickedHashes.has(tx.hash)) {
        pickedHashes.add(tx.hash);
        picked.push(tx);
      }
    }
  }

  return picked;
}

/**
 * Pick up to 6 highlight transactions for the Boarding-Pass Block Inspector.
 */
function pickTopBlockTxs(classified, maxCount = 6) {
  if (!classified || classified.length === 0) return [];
  const byKind = new Map();
  for (const tx of classified) {
    let arr = byKind.get(tx.kind);
    if (!arr) {
      arr = [];
      byKind.set(tx.kind, arr);
    }
    arr.push(tx);
  }
  for (const arr of byKind.values()) {
    arr.sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
  }

  const top = [];
  const seen = new Set();

  // Pass 1: best 1 from each priority category
  for (const kind of TOP_TX_KIND_ORDER) {
    if (top.length >= maxCount) break;
    const arr = byKind.get(kind);
    if (arr && arr.length > 0) {
      const best = arr.shift();
      seen.add(best.hash);
      top.push(best);
    }
  }

  // Pass 2: fill up to maxCount with highest-scoring remaining txs (preferring distinct actionLabels)
  if (top.length < maxCount) {
    const rest = classified
      .filter((tx) => !seen.has(tx.hash))
      .sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
    for (const tx of rest) {
      if (top.length >= maxCount) break;
      seen.add(tx.hash);
      top.push(tx);
    }
  }

  return top;
}

/**
 * Fetch a full block (with complete transaction objects) via JSON-RPC, classify every tx,
 * compute exact txTypeCounts, curatedTxs (up to 28 interleaved), and topTxs (up to 6).
 * Results are cached in an LRU Map (size 20) and concurrent requests for the same block are deduped.
 */
export async function fetchFullBlockTxs(blockNumber, fallbackBaseFeeGwei = 0) {
  const bn = Number(blockNumber);
  if (!Number.isInteger(bn) || bn <= 0) return null;

  const cached = fullBlockLruGet(bn);
  if (cached) return cached;

  if (inFlightFullBlocks.has(bn)) {
    return inFlightFullBlocks.get(bn);
  }

  const hexBn = '0x' + bn.toString(16);
  const promise = (async () => {
    let rawBlock = null;
    for (const endpoint of HTTP_ENDPOINTS) {
      try {
        const resp = await jsonRpc(
          endpoint,
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'eth_getBlockByNumber',
            params: [hexBn, true],
          },
          8000
        );
        if (resp?.result && Array.isArray(resp.result.transactions)) {
          rawBlock = resp.result;
          break;
        }
      } catch {
        // try next RPC endpoint
      }
    }

    if (!rawBlock) return null;

    const header = normalizeBlockHeader(rawBlock);
    const effectiveBaseFee = header.baseFeeGwei > 0 ? header.baseFeeGwei : fallbackBaseFeeGwei;
    const rawTxs = rawBlock.transactions || [];
    const txTypeCounts = createEmptyTypeCounts();
    const classified = [];

    for (const rawTx of rawTxs) {
      if (!rawTx || typeof rawTx !== 'object' || !rawTx.hash) continue;
      const c = classifyTx(rawTx, effectiveBaseFee);
      // Tag with block number & block timestamp for provenance
      c.blockNumber = header.blockNumber;
      c.seenAt = header.timestampMs || Date.now();
      const k = Object.prototype.hasOwnProperty.call(txTypeCounts, c.kind) ? c.kind : 'transfer';
      txTypeCounts[k] += 1;
      classified.push(c);
    }

    const curatedTxs = curateBlockTxs(classified, 28);
    const topTxs = pickTopBlockTxs(classified, 6);

    const enriched = {
      ...header,
      txCount: classified.length,
      numTx: classified.length,
      txTypeCounts,
      curatedTxs,
      topTxs,
      hasFullTxs: true,
    };

    fullBlockLruSet(bn, enriched);
    return enriched;
  })();

  inFlightFullBlocks.set(bn, promise);
  try {
    return await promise;
  } finally {
    if (inFlightFullBlocks.get(bn) === promise) {
      inFlightFullBlocks.delete(bn);
    }
  }
}

export class EthereumFeed extends EventEmitter {
  constructor() {
    super();
    this.ws = null;
    this.endpointIdx = 0;
    this.stopped = false;
    this.reconnectDelayMs = 1000;
    this.reconnectTimer = null;
    this.watchdogTimer = null;
    this.batchTimer = null;
    this.connectedAt = 0;
    this.lastMessageAt = 0;
    this.startedAt = Date.now();

    this.subIds = {
      heads: null,
      pending: null,
    };
    this.pendingRpcIds = new Map();
    this.nextRpcId = 1;

    // Live telemetry
    this.status = 'connecting';
    this.currentEndpoint = WS_ENDPOINTS[0];
    this.baseFeeGwei = 0;
    this.totalTxsSeen = 0;
    this.txTimestamps = [];
    this.txKindWindow = []; // [{ ts, kind }] rolling 60s
    this.txTypeCounts = createEmptyTypeCounts();
    this.recentPriorities = [];
    this.pendingBuffer = new Map(); // hash -> classified tx
    this.recentTxs = []; // ring buffer up to 40
    this.recentHeads = []; // newest first, up to 16
  }

  getStats() {
    const now = Date.now();
    this.#pruneTimestamps(now);
    this.#pruneKindWindow(now);
    const windowSec = Math.max(1, Math.min(10, (now - this.startedAt) / 1000));
    const tps = Number((this.txTimestamps.length / windowSec).toFixed(1));

    let medianPriorityGwei = 0;
    if (this.recentPriorities.length > 0) {
      const sorted = [...this.recentPriorities].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      medianPriorityGwei = sorted.length % 2 === 1
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
      medianPriorityGwei = Number(medianPriorityGwei.toFixed(3));
    }

    return {
      tps,
      baseFeeGwei: this.baseFeeGwei,
      medianPriorityGwei,
      totalTxsSeen: this.totalTxsSeen,
      txTypeCounts: { ...this.txTypeCounts },
    };
  }

  getStatus() {
    return {
      state: this.status,
      endpoint: this.currentEndpoint,
    };
  }

  async fetchFullBlockTxs(blockNumber, fallbackBaseFeeGwei = this.baseFeeGwei) {
    return fetchFullBlockTxs(blockNumber, fallbackBaseFeeGwei);
  }

  getCachedFullBlock(blockNumber) {
    return fullBlockLruGet(Number(blockNumber));
  }

  async start() {
    this.stopped = false;
    this.startedAt = Date.now();

    // Start batch flush timer (every 350ms, max 6 txs per batch)
    this.batchTimer = setInterval(() => this.#flushBatch(), 350);

    // Fetch initial 8 blocks right away (non-blocking relative to WS connect)
    const bootstrapPromise = this.fetchInitialBlocks(8).catch((err) => {
      console.warn('[eth-feed] initial blocks fetch failed:', err.message);
      return [];
    });

    this.#connectWs();
    await bootstrapPromise;
  }

  stop() {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.batchTimer) {
      clearInterval(this.batchTimer);
      this.batchTimer = null;
    }
    this.#closeWs();
  }

  async fetchInitialBlocks(count = 8) {
    let lastError = null;
    for (const endpoint of HTTP_ENDPOINTS) {
      try {
        const tipResp = await jsonRpc(endpoint, {
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_blockNumber',
          params: [],
        });
        if (!tipResp?.result) throw new Error('Missing eth_blockNumber result');
        const tip = Number(parseBigIntSafe(tipResp.result));
        if (!tip) throw new Error('Invalid tip blockNumber');

        const batchReq = [];
        for (let i = 0; i < count; i++) {
          const bn = tip - i;
          batchReq.push({
            jsonrpc: '2.0',
            id: i + 10,
            method: 'eth_getBlockByNumber',
            params: ['0x' + bn.toString(16), false],
          });
        }

        const results = await jsonRpc(endpoint, batchReq, 10000);
        const list = Array.isArray(results) ? results : [];
        const blocks = list
          .map((r) => r?.result)
          .filter(Boolean)
          .map((b) => normalizeBlockHeader(b))
          .sort((a, b) => b.blockNumber - a.blockNumber);

        if (blocks.length > 0) {
          this.baseFeeGwei = blocks[0].baseFeeGwei || this.baseFeeGwei;
          this.recentHeads = blocks.slice(0, 16);
          for (const b of [...blocks].reverse()) {
            this.emit('new_head', b, { initial: true });
          }
          return blocks;
        }
      } catch (err) {
        lastError = err;
      }
    }
    if (lastError) throw lastError;
    return [];
  }

  #setStatus(state) {
    if (this.status !== state) {
      this.status = state;
      this.emit('status', this.getStatus());
    }
  }

  #connectWs() {
    if (this.stopped) return;
    this.#closeWs();

    const url = WS_ENDPOINTS[this.endpointIdx % WS_ENDPOINTS.length];
    this.currentEndpoint = url;
    this.#setStatus(this.connectedAt ? 'reconnecting' : 'connecting');

    let ws;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      console.warn(`[eth-feed] WebSocket constructor error (${url}):`, err.message);
      this.#scheduleReconnect(true);
      return;
    }

    this.ws = ws;
    this.subIds = { heads: null, pending: null };
    this.pendingRpcIds.clear();

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.connectedAt = Date.now();
      this.lastMessageAt = Date.now();
      this.#setStatus('live');

      this.#sendRpc('eth_subscribe', ['newHeads'], 'heads');
      this.#sendRpc('eth_subscribe', ['newPendingTransactions', true], 'pending');

      // Watchdog: ping every 15s, failover if silent > 30s
      if (this.watchdogTimer) clearInterval(this.watchdogTimer);
      this.watchdogTimer = setInterval(() => {
        if (this.stopped || this.ws !== ws) return;
        const now = Date.now();
        if (now - this.connectedAt > 15000) {
          this.reconnectDelayMs = 1000;
        }
        if (now - this.lastMessageAt > 30000) {
          console.warn(`[eth-feed] WS silent >30s on ${url}, failing over`);
          this.#scheduleReconnect(true);
          return;
        }
        try {
          if (ws.readyState === WebSocket.OPEN) {
            this.#sendRpc('eth_blockNumber', [], 'ping');
          }
        } catch {
          this.#scheduleReconnect(true);
        }
      }, 15000);
    });

    ws.addEventListener('message', (event) => {
      if (this.ws !== ws) return;
      this.lastMessageAt = Date.now();
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
      } catch {
        return;
      }

      if (msg.id != null && this.pendingRpcIds.has(msg.id)) {
        const tag = this.pendingRpcIds.get(msg.id);
        this.pendingRpcIds.delete(msg.id);
        if (msg.result && (tag === 'heads' || tag === 'pending')) {
          this.subIds[tag] = msg.result;
        } else if (msg.error && tag === 'pending') {
          console.warn(`[eth-feed] pending tx sub rejected by ${url}:`, msg.error.message || msg.error);
        }
        return;
      }

      if (msg.method === 'eth_subscription' && msg.params) {
        const { subscription, result } = msg.params;
        if (!result) return;
        if (subscription === this.subIds.heads) {
          this.#handleNewHead(result);
        } else if (subscription === this.subIds.pending) {
          this.#handlePendingTx(result);
        } else if (result.parentHash && result.baseFeePerGas) {
          this.#handleNewHead(result);
        } else if (result.hash && result.from) {
          this.#handlePendingTx(result);
        }
      }
    });

    ws.addEventListener('error', (err) => {
      if (this.ws !== ws) return;
      console.warn(`[eth-feed] WS error on ${url}:`, err?.message || 'socket error');
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      if (!this.stopped) {
        this.#scheduleReconnect(true);
      }
    });
  }

  #sendRpc(method, params, tag) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const id = this.nextRpcId++;
    this.pendingRpcIds.set(id, tag);
    this.ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  }

  #closeWs() {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
  }

  #scheduleReconnect(rotateEndpoint) {
    this.#closeWs();
    if (this.stopped) return;
    if (rotateEndpoint) {
      this.endpointIdx = (this.endpointIdx + 1) % WS_ENDPOINTS.length;
    }
    this.#setStatus('reconnecting');
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(30000, Math.round(this.reconnectDelayMs * 1.8));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.#connectWs();
    }, delay);
  }

  #handleNewHead(rawHead) {
    const block = normalizeBlockHeader(rawHead);
    if (!block.blockNumber) return;
    if (block.baseFeeGwei > 0) {
      this.baseFeeGwei = block.baseFeeGwei;
    }
    // Deduplicate by blockNumber
    const existingIdx = this.recentHeads.findIndex((b) => b.blockNumber === block.blockNumber);
    if (existingIdx !== -1) {
      this.recentHeads[existingIdx] = { ...this.recentHeads[existingIdx], ...block };
    } else {
      this.recentHeads.unshift(block);
      this.recentHeads.sort((a, b) => b.blockNumber - a.blockNumber);
      if (this.recentHeads.length > 16) this.recentHeads.length = 16;
    }
    this.emit('new_head', block, { initial: false });
  }

  #handlePendingTx(rawTx) {
    if (!rawTx || typeof rawTx !== 'object' || !rawTx.hash) return;
    const now = Date.now();
    this.totalTxsSeen += 1;
    this.txTimestamps.push(now);
    if (this.txTimestamps.length > 2000) {
      this.#pruneTimestamps(now);
    }

    const tx = classifyTx(rawTx, this.baseFeeGwei);
    const kindKey = Object.prototype.hasOwnProperty.call(this.txTypeCounts, tx.kind)
      ? tx.kind
      : 'transfer';
    this.txKindWindow.push({ ts: now, kind: kindKey });
    this.txTypeCounts[kindKey] += 1;
    if (this.txKindWindow.length > 8000) {
      this.#pruneKindWindow(now);
    }

    if (Number.isFinite(tx.priorityGwei)) {
      this.recentPriorities.push(tx.priorityGwei);
      if (this.recentPriorities.length > 200) {
        this.recentPriorities.shift();
      }
    }

    // Store in pending buffer (bounded to avoid memory bloat during spikes; never drop rare kinds)
    if (this.pendingBuffer.size < 250 || (KIND_PRIORITY[tx.kind] ?? 20) >= 56) {
      this.pendingBuffer.set(tx.hash, tx);
    }
  }

  #pruneTimestamps(now) {
    const cutoff = now - 10000;
    let i = 0;
    while (i < this.txTimestamps.length && this.txTimestamps[i] < cutoff) {
      i++;
    }
    if (i > 0) {
      this.txTimestamps.splice(0, i);
    }
  }

  #pruneKindWindow(now) {
    const cutoff = now - 60000;
    let i = 0;
    while (i < this.txKindWindow.length && this.txKindWindow[i].ts < cutoff) {
      const k = this.txKindWindow[i].kind;
      if (this.txTypeCounts[k] > 0) this.txTypeCounts[k] -= 1;
      i++;
    }
    if (i > 0) {
      this.txKindWindow.splice(0, i);
    }
  }

  #scoreTx(tx) {
    const base = KIND_PRIORITY[tx.kind] ?? 20;
    const tipBonus = Math.min(14, Math.log10(1 + tx.priorityGwei) * 6);
    const valBonus = Math.min(14, Math.log10(1 + tx.valueEth) * 7);
    const mevBonus = tx.isMev ? 6 : 0;
    return base + tipBonus + valBonus + mevBonus;
  }

  #flushBatch() {
    if (this.pendingBuffer.size === 0) return;
    const items = Array.from(this.pendingBuffer.values());
    this.pendingBuffer.clear();

    items.sort((a, b) => this.#scoreTx(b) - this.#scoreTx(a));

    // Pick up to 6 txs with diversity preference: first pick top tx of each distinct non-transfer kind
    // so rare categories (poison, blob, whale, deploy, approval, exchange, swap, mev, bridge, defi, nft, token)
    // always surface instead of being crowded out by repeats of one category.
    const batch = [];
    const seenKinds = new Set();
    const remainder = [];

    for (const tx of items) {
      if (batch.length >= 6) break;
      if (tx.kind !== 'transfer' && !seenKinds.has(tx.kind)) {
        seenKinds.add(tx.kind);
        batch.push(tx);
      } else {
        remainder.push(tx);
      }
    }

    for (const tx of remainder) {
      if (batch.length >= 6) break;
      batch.push(tx);
    }

    for (const tx of batch) {
      this.recentTxs.unshift(tx);
    }
    if (this.recentTxs.length > 40) {
      this.recentTxs.length = 40;
    }

    this.emit('tx_batch', {
      txs: batch,
      stats: this.getStats(),
    });
  }
}
