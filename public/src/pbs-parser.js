// Pure browser-compatible Ethereum PBS & Block-Transaction parser.
// Zero Node-only imports (uses Uint8Array + TextDecoder); runs identically in browsers,
// Cloudflare Workers, and Node 22+.

import {
  TX_KINDS,
  classifyTx,
  parseBigIntSafe,
  weiToEth,
  weiToGwei,
} from './protocol-labels.js';

export const GENESIS_SEC = 1606824023;
export const SLOT_DURATION_SEC = 12;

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
  { pattern: /blocknative/i, name: 'Blocknative' },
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

const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;

export function slotFromTimestamp(tsSec) {
  const sec = Number(tsSec);
  if (!Number.isFinite(sec) || sec <= GENESIS_SEC) {
    return getCurrentSlot();
  }
  return Math.floor((sec - GENESIS_SEC) / SLOT_DURATION_SEC);
}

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
  const cleaned = raw.replace(/^[^\w\d]+/, '').trim();
  if (!cleaned) return 'Unknown';
  if (/^0x[0-9a-fA-F]{16,}$/.test(cleaned)) {
    return shortenPubkey(cleaned);
  }
  for (const { pattern, name } of BUILDER_ALIASES) {
    if (pattern.test(cleaned)) return name;
  }
  const noParen = cleaned.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return (noParen || cleaned).slice(0, 22);
}

export function colorIdxForBuilder(name) {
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

export function isHumanBuilderName(name) {
  return Boolean(name && typeof name === 'string' && !name.includes('…') && !name.startsWith('0x'));
}

export function decodeExtraData(hex) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x') || hex.length <= 2) {
    return '';
  }
  try {
    const clean = hex.slice(2);
    const len = Math.floor(clean.length / 2);
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    const decoded = utf8Decoder
      ? utf8Decoder.decode(bytes)
      : String.fromCharCode(...bytes);
    const raw = decoded.replace(/[^\x20-\x7E]/g, '').trim();
    if (!raw) return '';
    for (const { pattern, name } of BUILDER_ALIASES) {
      if (pattern.test(raw)) return name;
    }
    return raw.slice(0, 32);
  } catch {
    return '';
  }
}

export function normalizeRpcBlockHeader(header) {
  if (!header) return null;
  const blockNumber = Number(parseBigIntSafe(header.number));
  const timestamp = Number(parseBigIntSafe(header.timestamp));
  const slot = slotFromTimestamp(timestamp);

  const baseFeeGwei = Number(weiToGwei(header.baseFeePerGas).toFixed(4));
  const gasUsed = Number(parseBigIntSafe(header.gasUsed));
  const gasLimit = Number(parseBigIntSafe(header.gasLimit));
  const blobGasUsed = Number(parseBigIntSafe(header.blobGasUsed));
  const blobCount = blobGasUsed > 0 ? Math.round(blobGasUsed / 131072) : 0;
  const extraDataTag = decodeExtraData(header.extraData);
  const txCount = Array.isArray(header.transactions) ? header.transactions.length : null;

  return {
    blockNumber,
    blockHash: header.hash ? String(header.hash).toLowerCase() : '',
    parentHash: header.parentHash ? String(header.parentHash).toLowerCase() : '',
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
    ...(txCount != null ? { txCount, numTx: txCount } : {}),
  };
}

function roundEth(val) {
  return Number(Number(val || 0).toFixed(6));
}

function createEmptyTypeCounts() {
  const counts = {};
  for (const k of TX_KINDS) counts[k] = 0;
  return counts;
}

/**
 * Compute monotone "new-highs" frontier from [{ ms, valueEth }] sorted by ms asc.
 * Folds pre-window bids (ms < windowMinMs) into an opening anchor at windowMinMs.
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

/**
 * Parse pbs.show/api/slot/:slot columnar JSON into normalized SlotAuction.
 */
export function parsePbsShowSlot(raw, pubkeyCache = null) {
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

  if (pubkeyCache && raw.delivered?.builderPubkey && raw.delivered?.builderKey) {
    const pk = String(raw.delivered.builderPubkey).toLowerCase();
    const nm = normalizeBuilderName(raw.delivered.builderKey);
    if (isHumanBuilderName(nm)) pubkeyCache.set(pk, nm);
  }

  const builderAgg = new Map();
  let peakEth = -1;
  let peakBuilder = '';
  let peakMs = 0;

  for (let i = 0; i < len; i++) {
    const bIdx = bArr[i];
    const pIdx = pArr[i];
    const rIdx = rArr[i];
    const rawBuilderName = bIdx != null ? buildersDict[bIdx] : null;
    const pk = pIdx != null ? pubkeysDict[pIdx] : null;
    const pkLc = pk ? String(pk).toLowerCase() : null;

    const name = rawBuilderName
      ? normalizeBuilderName(rawBuilderName)
      : pkLc
        ? (pubkeyCache?.get(pkLc) || shortenPubkey(pkLc))
        : 'Unknown';

    if (pubkeyCache && pkLc && isHumanBuilderName(name) && name !== 'Unknown') {
      pubkeyCache.set(pkLc, name);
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
      d.builderKey || (pk ? pubkeyCache?.get(pk) : null) || pk
    );
    const colorIdx = colorIdxForBuilder(builder);
    const valueEth = roundEth(weiToEth(d.valueWei));
    const winIdx = typeof cols.w === 'number' ? cols.w : -1;
    let revealMs = null;
    if (winIdx >= 0 && winIdx < mArr.length && mArr[winIdx] != null) {
      revealMs = Math.round(Number(mArr[winIdx]));
    } else {
      const winAgg = builderAgg.get(builder);
      if (winAgg) revealMs = Math.round(winAgg.maxBidMs);
    }

    delivered = {
      slot,
      blockNumber: Number(d.blockNumber || 0),
      blockHash: d.blockHash ? String(d.blockHash).toLowerCase() : '',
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
    colorIdx: colorIdxForBuilder(b.name),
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

/**
 * Parse direct MEV-Boost relay responses (deliveredItem + rawBids) into the exact same SlotAuction schema.
 */
export function parseDirectRelaySlot(slotNum, deliveredItem, rawBids = [], pubkeyCache = null) {
  const slot = Number(slotNum || deliveredItem?.slot || 0);
  if (!slot) return null;
  const slotStartMs = getSlotStartMs(slot);
  const bids = Array.isArray(rawBids) ? rawBids : [];
  const builderAgg = new Map();
  const seenRelays = new Set();

  if (Array.isArray(deliveredItem?.relays)) {
    for (const r of deliveredItem.relays) seenRelays.add(r);
  } else if (deliveredItem?._relay) {
    seenRelays.add(deliveredItem._relay);
  }

  let peakEth = -1;
  let peakBuilder = '';
  let peakMs = 0;

  for (const bid of bids) {
    if (!bid) continue;
    const pk = bid.builder_pubkey ? String(bid.builder_pubkey).toLowerCase() : '';
    const name = (pk && pubkeyCache?.get(pk)) || shortenPubkey(pk);
    const valueEth = weiToEth(bid.value);
    const tsMs = Number(bid.timestamp_ms || slotStartMs);
    const ms = tsMs - slotStartMs;
    const relayId = bid._relay || bid.relay || null;
    if (relayId) seenRelays.add(relayId);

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
    if (relayId) entry.relays.add(relayId);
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

  if (bids.length === 0 && !deliveredItem) return null;

  let delivered = null;
  if (deliveredItem) {
    const pk = deliveredItem.builder_pubkey
      ? String(deliveredItem.builder_pubkey).toLowerCase()
      : '';
    const builder = (pk && pubkeyCache?.get(pk)) || shortenPubkey(pk);
    const colorIdx = colorIdxForBuilder(builder);
    const valueEth = roundEth(weiToEth(deliveredItem.value));
    const winAgg = builderAgg.get(builder);
    const revealMs = winAgg ? Math.round(winAgg.maxBidMs) : 400;
    const rels = Array.isArray(deliveredItem.relays)
      ? deliveredItem.relays
      : deliveredItem._relay
        ? [deliveredItem._relay]
        : Array.from(seenRelays);

    delivered = {
      slot,
      blockNumber: Number(deliveredItem.block_number || 0),
      blockHash: deliveredItem.block_hash ? String(deliveredItem.block_hash).toLowerCase() : '',
      builder,
      builderRaw: builder,
      builderPubkey: pk,
      colorIdx,
      proposerPubkey: deliveredItem.proposer_pubkey || '',
      proposerFeeRecipient: deliveredItem.proposer_fee_recipient
        ? String(deliveredItem.proposer_fee_recipient).toLowerCase()
        : '',
      valueEth,
      valueWei: String(deliveredItem.value || '0'),
      numTx: Number(deliveredItem.num_tx || 0),
      gasUsed: Number(deliveredItem.gas_used || 0),
      gasLimit: Number(deliveredItem.gas_limit || 0),
      relays: rels,
      revealMs,
      bidCount: bids.length,
      builderCount: builderAgg.size,
      timestampMs: slotStartMs,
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
    colorIdx: colorIdxForBuilder(b.name),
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
    slot,
    slotStartMs,
    isLive: false,
    source: 'direct-relays',
    totalBids: bids.length,
    builderCount: builderAgg.size || builders.length,
    relays: Array.from(seenRelays),
    builders,
    winner,
    delivered,
    shortfall,
  };
}

export function parseRelayDeliveredItem(row, relayId = 'ultrasound', pubkeyCache = null) {
  if (!row) return null;
  const blockNumber = Number(row.block_number || row.blockNumber || 0);
  const slot = Number(row.slot || 0);
  if (!blockNumber || !slot) return null;
  const pk = (row.builder_pubkey || row.builderPubkey || '').toLowerCase();
  const cached = pk && pubkeyCache ? pubkeyCache.get(pk) : null;
  const builder = cached || shortenPubkey(pk);
  const gasUsed = Number(row.gas_used ?? row.gasUsed ?? 0);
  const gasLimit = Number(row.gas_limit ?? row.gasLimit ?? 0);
  const valueEth = row.valueEth != null ? roundEth(row.valueEth) : roundEth(weiToEth(row.value));

  return {
    slot,
    blockNumber,
    blockHash: (row.block_hash || row.blockHash || '').toLowerCase(),
    builder,
    builderPubkey: pk,
    colorIdx: colorIdxForBuilder(builder),
    valueEth,
    isLocal: !(valueEth > 0),
    relays: Array.isArray(row.relays) ? row.relays : (relayId ? [relayId] : []),
    proposerFeeRecipient: (row.proposer_fee_recipient || row.proposerFeeRecipient || '').toLowerCase(),
    numTx: Number(row.num_tx ?? row.numTx ?? 0),
    txCount: Number(row.num_tx ?? row.numTx ?? 0),
    gasUsed,
    gasLimit,
    gasUtilization: gasLimit > 0 ? Number((gasUsed / gasLimit).toFixed(4)) : 0,
    timestampMs: getSlotStartMs(slot),
  };
}

function scoreTxInterestingness(tx) {
  const base = KIND_PRIORITY[tx.kind] ?? 20;
  const tipBonus = Math.min(14, Math.log10(1 + (tx.priorityGwei || 0)) * 6);
  const valBonus = Math.min(18, Math.log10(1 + (tx.valueEth || 0)) * 9);
  const mevBonus = tx.isMev ? 6 : 0;
  const approvalBonus = tx.approvalScope === 'unlimited' ? 8 : (tx.approvalScope === 'revoke' ? 6 : 0);
  const knownVenueBonus =
    tx.actionLabel &&
    tx.actionLabel !== 'DEX SWAP' &&
    tx.actionLabel !== 'CALL' &&
    tx.actionLabel !== 'ERC-20'
      ? 5
      : 0;
  return base + tipBonus + valBonus + mevBonus + approvalBonus + knownVenueBonus;
}

/**
 * Classify every confirmed transaction in a block via classifyTx() and return:
 * { txTypeCounts, curatedTxs (up to 28 interleaved diverse), topTxs (up to 6 highlights), txCount }.
 */
export function curateBlockTxs(rawTxs, baseFeeGwei = 0, blockMeta = null) {
  const txTypeCounts = createEmptyTypeCounts();
  const list = Array.isArray(rawTxs) ? rawTxs : [];
  const classified = [];

  for (const rawTx of list) {
    if (!rawTx || typeof rawTx !== 'object' || !rawTx.hash) continue;
    const c = classifyTx(rawTx, baseFeeGwei);
    if (blockMeta?.blockNumber) c.blockNumber = blockMeta.blockNumber;
    if (blockMeta?.timestampMs) c.seenAt = blockMeta.timestampMs;
    const k = Object.prototype.hasOwnProperty.call(txTypeCounts, c.kind) ? c.kind : 'transfer';
    txTypeCounts[k] += 1;
    classified.push(c);
  }

  // Build curatedTxs (up to 28 interleaved diverse)
  const buckets = new Map();
  for (const k of CURATE_KIND_ORDER) buckets.set(k, []);
  for (const tx of classified) {
    (buckets.get(tx.kind) || buckets.get('transfer')).push(tx);
  }

  for (const [kind, arr] of buckets.entries()) {
    arr.sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
    if (arr.length > 1) {
      const distinctFirst = [];
      const repeats = [];
      const seenLabels = new Set();
      for (const tx of arr) {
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

  const maxCurated = 28;
  const curatedTxs = [];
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
  while (curatedTxs.length < maxCurated && progressed) {
    progressed = false;
    for (const kind of interleaveCycle) {
      if (curatedTxs.length >= maxCurated) break;
      if (perKindPicked[kind] >= (perKindCaps[kind] ?? 4)) continue;
      const arr = buckets.get(kind);
      while (arr && arr.length > 0) {
        const candidate = arr.shift();
        if (!pickedHashes.has(candidate.hash)) {
          pickedHashes.add(candidate.hash);
          curatedTxs.push(candidate);
          perKindPicked[kind] += 1;
          progressed = true;
          break;
        }
      }
    }
  }

  if (curatedTxs.length < maxCurated) {
    const leftover = [];
    for (const kind of CURATE_KIND_ORDER) {
      const arr = buckets.get(kind);
      if (arr?.length) leftover.push(...arr);
    }
    leftover.sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
    for (const tx of leftover) {
      if (curatedTxs.length >= maxCurated) break;
      if (!pickedHashes.has(tx.hash)) {
        pickedHashes.add(tx.hash);
        curatedTxs.push(tx);
      }
    }
  }

  // Build topTxs (up to 6 highlights for Boarding-Pass Inspector)
  const byKindTop = new Map();
  for (const tx of classified) {
    let arr = byKindTop.get(tx.kind);
    if (!arr) {
      arr = [];
      byKindTop.set(tx.kind, arr);
    }
    arr.push(tx);
  }
  for (const arr of byKindTop.values()) {
    arr.sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
  }

  const topTxs = [];
  const topSeen = new Set();
  for (const kind of TOP_TX_KIND_ORDER) {
    if (topTxs.length >= 6) break;
    const arr = byKindTop.get(kind);
    if (arr && arr.length > 0) {
      const best = arr.shift();
      topSeen.add(best.hash);
      topTxs.push(best);
    }
  }
  if (topTxs.length < 6) {
    const rest = classified
      .filter((tx) => !topSeen.has(tx.hash))
      .sort((a, b) => scoreTxInterestingness(b) - scoreTxInterestingness(a));
    for (const tx of rest) {
      if (topTxs.length >= 6) break;
      topSeen.add(tx.hash);
      topTxs.push(tx);
    }
  }

  return {
    txTypeCounts,
    curatedTxs,
    topTxs,
    txCount: classified.length,
  };
}
