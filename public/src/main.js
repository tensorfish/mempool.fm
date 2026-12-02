// MEMPOOL.FM — Main Client Orchestration (Serverless 1-Block-Lag Architecture)
// Connects 100% browser-side Ethereum RPC + Edge PBS (`createClientFeed`) to the
// unified Penguin Foundry stage, Swiss hairline header, 7-pill live Tx Taxonomy strip,
// desktop hover ink-loupe, and Marathon Boarding-Pass / Forensic Tx Inspector drawer.

import { createMempoolStage } from './pbs-stage.js';
import { createTicketDrawer } from './ticket.js';
import { createClientFeed } from './client-feed.js';
import { THEMES, getActiveTheme, setActiveTheme } from './themes.js';

const $ = (id) => document.getElementById(id);

const els = {
  bootScreen: $('boot-screen'),
  bootStatusLine: $('boot-status-line'),
  bootProgressFill: $('boot-progress-fill'),
  bootPct: $('boot-pct'),
  bootSteps: $('boot-steps'),
  bootStep1: $('boot-step-1'),
  bootStep2: $('boot-step-2'),
  bootStep3: $('boot-step-3'),
  bootRetryBtn: $('boot-retry-btn'),
  stageCanvas: $('stage'),
  feedPill: $('feed-pill'),
  feedStatusText: $('feed-status-text'),
  ethPrice: $('eth-price'),
  slotNumber: $('slot-number'),
  slotPhase: $('slot-phase'),
  slotClock: $('slot-clock'),
  vernierFill: $('vernier-fill'),
  vernierHead: $('vernier-head'),
  kpiTopBid: $('kpi-top-bid'),
  kpiBaseFee: $('kpi-base-fee'),
  kpiTps: $('kpi-tps'),
  btnBlockSfx: $('btn-block-sfx'),
  btnAudio: $('btn-audio'),
  btnTheme: $('btn-theme'),
  stateTheme: $('state-theme'),
  themeMenu: $('theme-menu'),
  txFilterBar: $('tx-filter-bar'),
  txCountAll: $('tx-count-all'),
  txCountSwap: $('tx-count-swap'),
  txCountToken: $('tx-count-token'),
  txCountExchange: $('tx-count-exchange'),
  txCountApproval: $('tx-count-approval'),
  txCountPoison: $('tx-count-poison'),
  txCountBlob: $('tx-count-blob'),
  loupe: $('loupe'),
  drawerBackdrop: $('drawer-backdrop'),
  ticketDrawer: $('ticket-drawer'),
};

const THEME_META = {
  paper: { short: 'PAPER', themeColor: '#F3EEE0' },
  blueprint: { short: 'CYAN', themeColor: '#0E213A' },
  matcha: { short: 'WASHI', themeColor: '#E9EFE2' },
  terracotta: { short: 'LINEN', themeColor: '#F4E9D7' },
  obsidian: { short: 'HUD', themeColor: '#141518' },
  plum: { short: 'PLUM', themeColor: '#1B1222' },
};

const initialThemeAttr = document.documentElement.dataset.theme;
const initialTheme = initialThemeAttr && THEME_META[initialThemeAttr] ? initialThemeAttr : 'paper';

const state = {
  theme: initialTheme,
  themeMenuOpen: false,
  ethUsd: 0,
  audioEnabled: false,
  blockSoundEnabled: false,
  soloBuilder: null,
  txTypeFilter: null,
  txTypeCounts: {},
  usingBlockTxCounts: false,
  lastReplayCountsRef: null,
  localTxWindow: [],
  currentAuction: null,
  recentBlocks: [],
  slotCache: new Map(),
  stats: {
    tps: 0,
    baseFeeGwei: null,
  },
  feedStatus: {
    connected: false,
    pbsSource: 'pbs.show',
    pbsFallback: false,
    rpcProvider: '',
    mode: 'serverless',
  },
  lastHudUpdateMs: 0,
};

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtInt(n) {
  const num = Number(n);
  return Number.isFinite(num) ? Math.round(num).toLocaleString('en-US') : '—';
}

function fmtEth(v, digits = 4) {
  const num = Number(v);
  if (!Number.isFinite(num) || num < 0) return '—';
  if (num >= 10) return num.toFixed(2);
  if (num >= 1) return num.toFixed(3);
  return num.toFixed(digits);
}

// ============================================================================
// STATUS PILL & ESSENTIAL HUD UPDATERS
// ============================================================================

function renderFeedStatus() {
  const { connected, pbsFallback, pbsSource, rpcProvider, mode } = state.feedStatus;
  els.feedPill.classList.remove('is-live', 'is-relay', 'is-reconnecting', 'is-connecting');

  if (!connected) {
    els.feedPill.classList.add('is-reconnecting');
    els.feedStatusText.textContent = 'SYNC';
    els.feedPill.title = 'Connecting to Ethereum mainnet RPC…';
    return;
  }

  const rpcTag = rpcProvider ? ` · ${rpcProvider}` : '';

  if (mode === 'static' || pbsSource === 'none' || pbsSource === 'rpc-only') {
    els.feedPill.classList.add('is-live');
    els.feedStatusText.textContent = 'LIVE';
    els.feedPill.title = `STATIC · -1 BLK (direct RPC${rpcTag})`;
    return;
  }

  if (pbsFallback || pbsSource === 'direct-relays' || pbsSource === 'relays') {
    els.feedPill.classList.add('is-relay');
    els.feedStatusText.textContent = 'RELAYS';
    els.feedPill.title = `LIVE · -1 BLK (direct RPC + MEV-Boost relays${rpcTag})`;
    return;
  }

  els.feedPill.classList.add('is-live');
  els.feedStatusText.textContent = 'LIVE';
  els.feedPill.title = `LIVE · -1 BLK (direct RPC + PBS${rpcTag})`;
}

function updateEthPrice(price) {
  const num = Number(price);
  if (!Number.isFinite(num) || num <= 0) return;
  state.ethUsd = num;
  els.ethPrice.textContent = `$${Math.round(num).toLocaleString('en-US')}`;
  ticketDrawer.updateEthUsd(num);
}

function updateStatsHud() {
  if (Number.isFinite(state.stats.baseFeeGwei)) {
    const bf = state.stats.baseFeeGwei;
    els.kpiBaseFee.textContent = `${bf >= 10 ? bf.toFixed(1) : bf.toFixed(2)} gwei`;
  }
  if (Number.isFinite(state.stats.tps)) {
    els.kpiTps.textContent = state.stats.tps.toFixed(1);
  }
}

function setSoloBuilder(name) {
  state.soloBuilder = name || null;
  stage.setSoloBuilder?.(state.soloBuilder);
  ticketDrawer.refreshSoloState(state.soloBuilder);
}

// ============================================================================
// BLOCK MERGE & BOARDING-PASS DRAWER HELPERS
// ============================================================================

function mergeBlock(incoming) {
  if (!incoming) return null;
  const blkNum = Number(incoming.blockNumber ?? incoming.number);
  const slotNum = Number(incoming.slot);
  const hash = incoming.blockHash || incoming.hash;

  let existing = state.recentBlocks.find(
    (b) =>
      (Number.isFinite(blkNum) && Number(b.blockNumber) === blkNum) ||
      (Number.isFinite(slotNum) && Number(b.slot) === slotNum) ||
      (hash && (b.blockHash === hash || b.hash === hash))
  );

  if (existing) {
    Object.assign(existing, {
      ...incoming,
      builder: incoming.builder || existing.builder,
      valueEth: incoming.valueEth ?? existing.valueEth,
      baseFeeGwei: incoming.baseFeeGwei ?? existing.baseFeeGwei,
      blobCount: incoming.blobCount ?? existing.blobCount,
      gasUsed: incoming.gasUsed ?? existing.gasUsed,
      gasLimit: incoming.gasLimit ?? existing.gasLimit,
      relays: incoming.relays?.length ? incoming.relays : existing.relays,
      shortfall: incoming.shortfall || existing.shortfall,
      txTypeCounts: incoming.txTypeCounts || existing.txTypeCounts,
      topTxs: incoming.topTxs?.length ? incoming.topTxs : existing.topTxs,
      curatedTxs: incoming.curatedTxs?.length ? incoming.curatedTxs : existing.curatedTxs,
      txCount: incoming.txCount ?? existing.txCount,
      isLocal: incoming.isLocal ?? existing.isLocal,
    });
  } else {
    existing = { ...incoming };
    state.recentBlocks.unshift(existing);
    state.recentBlocks.sort(
      (a, b) => Number(b.slot || b.blockNumber || 0) - Number(a.slot || a.blockNumber || 0)
    );
    if (state.recentBlocks.length > 24) {
      state.recentBlocks.length = 24;
    }
  }

  return existing;
}

function getAdjacentSlots(slot) {
  if (!Number.isFinite(Number(slot))) return { prev: null, next: null };
  const slots = state.recentBlocks
    .map((b) => Number(b.slot))
    .filter((s) => Number.isFinite(s))
    .sort((a, b) => a - b);
  const idx = slots.indexOf(Number(slot));
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? slots[idx - 1] : null,
    next: idx < slots.length - 1 ? slots[idx + 1] : null,
  };
}

function syncDrawerBackdrop(open) {
  if (!els.drawerBackdrop) return;
  els.drawerBackdrop.hidden = !open;
}

function openSlotTicket(slotNum) {
  const slot = Number(slotNum);
  const block = state.recentBlocks.find((b) => Number(b.slot) === slot) || { slot };
  const cached =
    state.slotCache.get(slot) ||
    (state.currentAuction?.slot === slot ? state.currentAuction : null);
  syncDrawerBackdrop(true);
  ticketDrawer.showBlock(block, {
    ethUsd: state.ethUsd,
    cachedAuction: cached,
    adjacentSlots: getAdjacentSlots(slot),
    onLoadedSlot: (s, auction) => {
      if (auction) state.slotCache.set(Number(s), auction);
    },
  });
}

// ============================================================================
// DESKTOP HOVER INK-LOUPE TOOLTIP (Zero-Reflow Entity-Key Cached)
// ============================================================================

let lastLoupeKey = null;
let cachedLoupeW = 220;
let cachedLoupeH = 110;

function getLoupeEntityKey(entity) {
  if (!entity) return null;
  if (entity.kind === 'block' && entity.block) {
    const blk = entity.block;
    return `block:${blk.blockNumber ?? blk.number ?? ''}:${blk.slot ?? ''}:${blk.valueEth ?? ''}`;
  }
  if (entity.kind === 'builder') {
    const bName =
      typeof entity.builder === 'string'
        ? entity.builder
        : entity.builder?.name || entity.name || 'Builder';
    const bidEth = Number(entity.currentBidEth ?? entity.builder?.maxBidEth ?? 0);
    return `builder:${bName}:${entity.isLeader ? 1 : 0}:${Math.round(bidEth * 10000)}`;
  }
  if (entity.kind === 'tx' && entity.tx) {
    const tx = entity.tx;
    return `tx:${tx.hash || tx.actionLabel || tx.protocol || ''}`;
  }
  return null;
}

function hideLoupe() {
  if (lastLoupeKey !== null || !els.loupe.hidden) {
    lastLoupeKey = null;
    els.loupe.hidden = true;
  }
}

function renderLoupe(entity, pointer) {
  if (!entity || !pointer) {
    hideLoupe();
    return;
  }

  const key = getLoupeEntityKey(entity);
  if (!key) {
    hideLoupe();
    return;
  }

  if (key !== lastLoupeKey) {
    let html = '';
    if (entity.kind === 'block' && entity.block) {
      const blk = entity.block;
      const reward = Number(blk.valueEth ?? blk.rewardEth ?? 0);
      const gasPct =
        blk.gasUsed && blk.gasLimit
          ? `${((blk.gasUsed / blk.gasLimit) * 100).toFixed(0)}%`
          : '—';
      html = `
        <div class="loupe-head">
          <span>BLOCK #${fmtInt(blk.blockNumber ?? blk.number)}</span>
          <span class="loupe-tag">SEALED ✓</span>
        </div>
        <div class="loupe-rows">
          <span class="loupe-k">SLOT</span><span class="loupe-v">#${fmtInt(blk.slot)}</span>
          <span class="loupe-k">BUILDER</span><span class="loupe-v">${escapeHtml(blk.builder || 'Vanilla')}</span>
          <span class="loupe-k">REWARD</span><span class="loupe-v">${reward > 0 ? `${fmtEth(reward, 4)} Ξ` : 'VANILLA'}</span>
          <span class="loupe-k">GAS / BLOBS</span><span class="loupe-v">${gasPct} · ${blk.blobCount ?? 0}B</span>
        </div>
        <div class="loupe-hint">CLICK TO OPEN BOARDING PASS ▸</div>
      `;
    } else if (entity.kind === 'builder') {
      const bName =
        typeof entity.builder === 'string'
          ? entity.builder
          : entity.builder?.name || entity.name || 'Builder';
      const bidEth = Number(entity.currentBidEth ?? entity.builder?.maxBidEth ?? 0);
      html = `
        <div class="loupe-head">
          <span>${escapeHtml(bName.toUpperCase())}</span>
          <span class="loupe-tag">${entity.isLeader ? '◆ LEADER' : 'QUARRY'}</span>
        </div>
        <div class="loupe-rows">
          <span class="loupe-k">LIVE BID</span><span class="loupe-v">${fmtEth(bidEth, 4)} Ξ</span>
          ${state.ethUsd > 0 ? `<span class="loupe-k">USD</span><span class="loupe-v">$${(bidEth * state.ethUsd).toFixed(2)}</span>` : ''}
        </div>
        <div class="loupe-hint">CLICK TO INSPECT / SOLO ▸</div>
      `;
    } else if (entity.kind === 'tx' && entity.tx) {
      const tx = entity.tx;
      const kindLower = String(tx.kind || 'transfer').toLowerCase();
      const kind = kindLower.toUpperCase();
      const headline = tx.actionLabel || tx.protocol || 'Ethereum';
      const summary = tx.actionSummary || null;
      const detail =
        tx.poisonReason ||
        (tx.exchangeName
          ? `${tx.exchangeDir === 'withdrawal' ? '← ' : '→ '}${tx.exchangeName}`
          : null) ||
        (tx.spenderLabel ? `Spender: ${tx.spenderLabel}` : null) ||
        (tx.tokenAmountFormatted && tx.tokenSymbol
          ? `${tx.tokenAmountFormatted} ${tx.tokenSymbol}`
          : null) ||
        tx.protocol ||
        tx.tokenSymbol ||
        null;
      const valStr =
        tx.tokenAmountFormatted && tx.tokenSymbol
          ? `${tx.tokenAmountFormatted} ${tx.tokenSymbol}`
          : `${fmtEth(tx.valueEth ?? 0, 4)} Ξ`;
      html = `
        <div class="loupe-head">
          <span>${escapeHtml(headline)}</span>
          <span class="loupe-tag kind-${escapeHtml(kindLower)}">${escapeHtml(kind)}</span>
        </div>
        ${
          kindLower === 'poison'
            ? `<div class="loupe-alert">⚠ ${escapeHtml(summary || tx.poisonReason || 'Address poisoning / dust spoof')}</div>`
            : summary
              ? `<div class="loupe-summary">${escapeHtml(summary)}</div>`
              : ''
        }
        <div class="loupe-rows">
          ${detail && kindLower !== 'poison' && detail !== summary ? `<span class="loupe-k">DETAIL</span><span class="loupe-v">${escapeHtml(detail)}</span>` : ''}
          ${tx.methodName ? `<span class="loupe-k">METHOD</span><span class="loupe-v">${escapeHtml(tx.methodName)}()</span>` : ''}
          <span class="loupe-k">VALUE</span><span class="loupe-v">${escapeHtml(valStr)}</span>
          <span class="loupe-k">TIP</span><span class="loupe-v">${Number(tx.priorityGwei ?? 0).toFixed(2)} gwei${tx.isMev ? ' ⚡' : ''}</span>
        </div>
        <div class="loupe-hint">CLICK FOR FORENSIC TICKET ▸</div>
      `;
    } else {
      hideLoupe();
      return;
    }

    lastLoupeKey = key;
    els.loupe.innerHTML = html;
    els.loupe.hidden = false;
    const rect = els.loupe.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      cachedLoupeW = rect.width;
      cachedLoupeH = rect.height;
    }
  } else if (els.loupe.hidden) {
    els.loupe.hidden = false;
  }

  const margin = 12;
  const topBound = 54;
  const bottomBound = window.innerHeight - 14;

  let left = pointer.x + 18;
  let top = pointer.y - 16;

  if (left + cachedLoupeW + margin > window.innerWidth) {
    left = pointer.x - cachedLoupeW - 18;
  }
  left = Math.max(margin, Math.min(window.innerWidth - cachedLoupeW - margin, left));

  if (top + cachedLoupeH > bottomBound) {
    top = bottomBound - cachedLoupeH;
  }
  top = Math.max(topBound, top);

  els.loupe.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
}

// ============================================================================
// INSTANTIATE TICKET DRAWER & PENGUIN FOUNDRY STAGE
// ============================================================================

let feed = null;

const ticketDrawer = createTicketDrawer(els.ticketDrawer, {
  onClose: () => {
    syncDrawerBackdrop(false);
  },
  onSelectSlot: (slot) => openSlotTicket(slot),
  onSoloBuilder: (name) => setSoloBuilder(state.soloBuilder === name ? null : name),
  fetchSlotDetail: (slot, blockNumber) => feed?.fetchSlotDetail?.(slot, blockNumber),
});

if (els.drawerBackdrop) {
  els.drawerBackdrop.addEventListener('click', () => {
    ticketDrawer.close();
  });
}

// Zero-reflow HUD memoization & cached vernier track width
let lastSlotText = '';
let lastPhaseText = '';
let lastClockText = '';
let lastTopBidText = '';
let cachedVernierTrackW = 0;

function measureVernierTrack() {
  const track = els.vernierFill?.parentElement;
  if (track) {
    const w = track.clientWidth;
    if (w > 0) cachedVernierTrackW = w;
  }
}

measureVernierTrack();
window.addEventListener('resize', measureVernierTrack, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(measureVernierTrack, 80), { passive: true });

const stage = createMempoolStage(els.stageCanvas, {
  onHoverEntity(entity, pointer) {
    renderLoupe(entity, pointer);
  },

  onSelectEntity(entity) {
    if (!entity) return;
    hideLoupe();
    if (entity.kind === 'block' && entity.block) {
      const blk = entity.block;
      const slot = Number(blk.slot);
      const cached =
        (Number.isFinite(slot) ? state.slotCache.get(slot) : null) ||
        (state.currentAuction?.slot === slot ? state.currentAuction : null);
      syncDrawerBackdrop(true);
      ticketDrawer.showBlock(blk, {
        ethUsd: state.ethUsd,
        cachedAuction: cached,
        adjacentSlots: getAdjacentSlots(slot),
        onLoadedSlot: (s, auction) => {
          if (auction) state.slotCache.set(Number(s), auction);
        },
      });
    } else if (entity.kind === 'builder') {
      syncDrawerBackdrop(true);
      ticketDrawer.showBuilder(entity, {
        currentAuction: state.currentAuction,
        recentBlocks: state.recentBlocks,
        ethUsd: state.ethUsd,
        soloBuilder: state.soloBuilder,
      });
    } else if (entity.kind === 'tx' && entity.tx) {
      syncDrawerBackdrop(true);
      ticketDrawer.showTx(entity.tx, { ethUsd: state.ethUsd });
    }
  },

  onReplayTick(replayState) {
    if (!replayState) return;

    const now = performance.now();
    if (now - state.lastHudUpdateMs < 65) return;
    state.lastHudUpdateMs = now;

    if (replayState.slot) {
      const slotText = `#${fmtInt(replayState.slot)}`;
      if (slotText !== lastSlotText) {
        lastSlotText = slotText;
        els.slotNumber.textContent = slotText;
      }
    }

    const phase = String(replayState.phase || 'BIDDING').toUpperCase();
    if (phase !== lastPhaseText) {
      lastPhaseText = phase;
      els.slotPhase.textContent = phase;
      els.slotPhase.className = `phase-pill phase-${phase.toLowerCase()}`;
    }

    const elapsed = Number.isFinite(replayState.elapsedSec)
      ? replayState.elapsedSec
      : Number.isFinite(replayState.progress01)
        ? replayState.progress01 * 12
        : 0;
    const clampedSec = Math.max(0, Math.min(12, elapsed));
    const progress01 = Math.max(0, Math.min(1, clampedSec / 12));

    const clockText = `${clampedSec.toFixed(1)}s / 12.0s`;
    if (clockText !== lastClockText) {
      lastClockText = clockText;
      els.slotClock.textContent = clockText;
    }

    // 100% GPU-composited vernier updates (zero layout reflow)
    els.vernierFill.style.transform = `scaleX(${progress01.toFixed(4)})`;
    if (cachedVernierTrackW <= 0) measureVernierTrack();
    if (cachedVernierTrackW > 0) {
      const headX = progress01 * cachedVernierTrackW - 1;
      els.vernierHead.style.transform = `translate3d(${headX.toFixed(1)}px, 0, 0)`;
    }

    if (Number.isFinite(replayState.topBidEth) && replayState.topBidEth > 0) {
      const topBidText = `${fmtEth(replayState.topBidEth, 4)} Ξ`;
      if (topBidText !== lastTopBidText) {
        lastTopBidText = topBidText;
        els.kpiTopBid.textContent = topBidText;
      }
    }

    if (
      replayState.activeBlockTxCounts &&
      replayState.activeBlockTxCounts !== state.lastReplayCountsRef
    ) {
      state.lastReplayCountsRef = replayState.activeBlockTxCounts;
      state.usingBlockTxCounts = true;
      renderTxTypeCounts(replayState.activeBlockTxCounts);
    }
  },
});

// ============================================================================
// AMBIENT HEADER CONTROLS (AUDIO & THEME ONLY)
// ============================================================================

function syncAudioController(enabled) {
  const audio = stage.getAudio?.();
  if (!audio) return;
  try {
    if (typeof audio.unlock === 'function' && enabled) audio.unlock();
    if (typeof audio.resume === 'function' && enabled) audio.resume();
    if (typeof audio.setEnabled === 'function') {
      audio.setEnabled(enabled);
    } else if (typeof audio.setMuted === 'function') {
      audio.setMuted(!enabled);
    } else if (typeof audio.toggle === 'function') {
      const currentlyOn = Boolean(audio.enabled ?? audio.isEnabled?.() ?? false);
      if (currentlyOn !== enabled) audio.toggle();
    }
  } catch {
    // Ignore audio context autoplay errors until next gesture
  }
}

function pulseBlockSfxButton() {
  if (!els.btnBlockSfx) return;
  els.btnBlockSfx.classList.remove('is-ringing');
  void els.btnBlockSfx.offsetWidth;
  els.btnBlockSfx.classList.add('is-ringing');
}

const stageAudio = stage.getAudio?.();
if (stageAudio) {
  stageAudio.onBlockChime = () => {
    if (state.blockSoundEnabled || state.audioEnabled) {
      pulseBlockSfxButton();
    }
  };
}

if (els.btnBlockSfx) {
  els.btnBlockSfx.addEventListener('click', () => {
    state.blockSoundEnabled = !state.blockSoundEnabled;
    const audio = stage.getAudio?.();
    try {
      audio?.setBlockSoundEnabled?.(state.blockSoundEnabled);
      if (state.blockSoundEnabled) {
        audio?.previewBlockChime?.();
        pulseBlockSfxButton();
      }
    } catch {}
    els.btnBlockSfx.classList.toggle('is-active', state.blockSoundEnabled);
    els.btnBlockSfx.setAttribute('aria-pressed', String(state.blockSoundEnabled));
  });
}

els.btnAudio.addEventListener('click', () => {
  state.audioEnabled = !state.audioEnabled;
  syncAudioController(state.audioEnabled);
  els.btnAudio.classList.toggle('is-active', state.audioEnabled);
  els.btnAudio.setAttribute('aria-pressed', String(state.audioEnabled));
});

function setThemeMenuOpen(open) {
  state.themeMenuOpen = Boolean(open);
  if (els.themeMenu) els.themeMenu.hidden = !state.themeMenuOpen;
  els.btnTheme.classList.toggle('is-active', state.themeMenuOpen);
  els.btnTheme.setAttribute('aria-expanded', String(state.themeMenuOpen));
}

function applyTheme(nextTheme, { persist = true } = {}) {
  const normalized = THEME_META[nextTheme] ? nextTheme : 'paper';
  const meta = THEME_META[normalized];
  state.theme = normalized;
  document.documentElement.dataset.theme = normalized;
  const themeObj = setActiveTheme(normalized) || getActiveTheme() || THEMES[normalized];
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', meta.themeColor || themeObj?.themeColor || themeObj?.bg || '#F3EEE0');
  }
  if (persist) {
    try {
      localStorage.setItem('mempool-theme', normalized);
    } catch {}
  }

  if (els.stateTheme) els.stateTheme.textContent = meta.short;
  if (els.themeMenu) {
    els.themeMenu.querySelectorAll('[data-theme-pick]').forEach((btn) => {
      const isCurrent = btn.dataset.themePick === normalized;
      btn.classList.toggle('is-active', isCurrent);
      btn.setAttribute('aria-checked', String(isCurrent));
    });
  }

  stage.setTheme(normalized);
  ticketDrawer.refreshTheme();
}

els.btnTheme.addEventListener('click', (e) => {
  e.stopPropagation();
  setThemeMenuOpen(!state.themeMenuOpen);
});

if (els.themeMenu) {
  els.themeMenu.querySelectorAll('[data-theme-pick]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      applyTheme(btn.dataset.themePick, { persist: true });
      setThemeMenuOpen(false);
    });
  });
}

document.addEventListener('click', (e) => {
  if (
    state.themeMenuOpen &&
    els.themeMenu &&
    !els.themeMenu.contains(e.target) &&
    !els.btnTheme.contains(e.target)
  ) {
    setThemeMenuOpen(false);
  }
});

// Sync stage & theme menu immediately on load with saved/initial theme
applyTheme(state.theme, { persist: false });

// ============================================================================
// 7-PILL LIVE TX TAXONOMY FILTER BAR
// ============================================================================

function setTxTypeFilter(nextKind) {
  const normalized = nextKind ? String(nextKind).toLowerCase() : null;
  state.txTypeFilter = state.txTypeFilter === normalized ? null : normalized;
  stage.setTxTypeFilter?.(state.txTypeFilter);
  if (els.txFilterBar) {
    els.txFilterBar.querySelectorAll('.tx-filter-pill').forEach((btn) => {
      const k = btn.dataset.txKind || null;
      const active = k === state.txTypeFilter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
}

if (els.txFilterBar) {
  els.txFilterBar.querySelectorAll('.tx-filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.txKind || null;
      if (!k) {
        state.txTypeFilter = null;
        stage.setTxTypeFilter?.(null);
        els.txFilterBar.querySelectorAll('.tx-filter-pill').forEach((b) => {
          const isAll = !b.dataset.txKind;
          b.classList.toggle('is-active', isAll);
          b.setAttribute('aria-pressed', String(isAll));
        });
      } else {
        setTxTypeFilter(k);
      }
    });
  });
}

function renderTxTypeCounts(counts) {
  if (!counts || typeof counts !== 'object') return;
  state.txTypeCounts = counts;
  const swap = Number(counts.swap ?? counts.dex ?? 0);
  const token = Number(counts.token ?? counts.stable ?? 0);
  const exchange = Number(counts.exchange ?? 0);
  const approval = Number(counts.approval ?? 0);
  const poison = Number(counts.poison ?? 0);
  const blob = Number(counts.blob ?? 0);
  const total = Object.values(counts).reduce((acc, v) => acc + (Number(v) || 0), 0);

  if (els.txCountAll) els.txCountAll.textContent = String(total);
  if (els.txCountSwap) els.txCountSwap.textContent = String(swap);
  if (els.txCountToken) els.txCountToken.textContent = String(token);
  if (els.txCountExchange) els.txCountExchange.textContent = String(exchange);
  if (els.txCountApproval) els.txCountApproval.textContent = String(approval);
  if (els.txCountPoison) els.txCountPoison.textContent = String(poison);
  if (els.txCountBlob) els.txCountBlob.textContent = String(blob);

  const poisonPill = els.txFilterBar?.querySelector('[data-tx-kind="poison"]');
  if (poisonPill) {
    poisonPill.classList.toggle('has-alert', poison > 0);
  }
}

function recordLocalTxFallback(txs) {
  if (!Array.isArray(txs) || !txs.length) return;
  const now = Date.now();
  for (const tx of txs) {
    const kind = String(tx?.kind || 'transfer').toLowerCase();
    state.localTxWindow.push({ kind, at: now });
  }
  const cutoff = now - 60_000;
  while (state.localTxWindow.length && state.localTxWindow[0].at < cutoff) {
    state.localTxWindow.shift();
  }
  const counts = {};
  for (const item of state.localTxWindow) {
    counts[item.kind] = (counts[item.kind] || 0) + 1;
  }
  renderTxTypeCounts(counts);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (state.themeMenuOpen) {
      setThemeMenuOpen(false);
    } else if (ticketDrawer.isOpen()) {
      ticketDrawer.close();
    } else if (state.soloBuilder) {
      setSoloBuilder(null);
    } else if (state.txTypeFilter) {
      setTxTypeFilter(state.txTypeFilter);
    }
  }
});

// ============================================================================
// AUCTION & FEED APPLICATION
// ============================================================================

function applyAuction(auction, deliveredBlock = null) {
  if (!auction) return;
  state.currentAuction = auction;
  if (Number.isFinite(Number(auction.slot))) {
    state.slotCache.set(Number(auction.slot), auction);
  }

  if (deliveredBlock) {
    mergeBlock(deliveredBlock);
  } else if (auction.delivered) {
    mergeBlock({ ...auction.delivered, slot: auction.slot, shortfall: auction.shortfall });
  }

  const blockTxCounts =
    deliveredBlock?.txTypeCounts ||
    auction.delivered?.txTypeCounts ||
    auction.txTypeCounts ||
    null;
  if (blockTxCounts) {
    state.usingBlockTxCounts = true;
    state.lastReplayCountsRef = blockTxCounts;
    renderTxTypeCounts(blockTxCounts);
  }

  const topBuilder = auction.builders?.[0];
  if (topBuilder && Number.isFinite(topBuilder.maxBidEth)) {
    const topBidText = `${fmtEth(topBuilder.maxBidEth, 4)} Ξ`;
    if (topBidText !== lastTopBidText) {
      lastTopBidText = topBidText;
      els.kpiTopBid.textContent = topBidText;
    }
  }
}

function applyFeedStatus(fs) {
  if (!fs || typeof fs !== 'object') return;
  const pbsObj = typeof fs.pbs === 'object' && fs.pbs !== null ? fs.pbs : null;
  const source = fs.pbsSource ?? pbsObj?.source;
  const fallback = fs.pbsFallback ?? fs.fallbackActive ?? pbsObj?.fallbackActive;
  if (typeof fs.connected === 'boolean') {
    state.feedStatus.connected = fs.connected;
  } else if (typeof fs.eth === 'string') {
    state.feedStatus.connected = fs.eth === 'live' || fs.eth === 'connected';
  } else if (typeof fs.eth?.connected === 'boolean') {
    state.feedStatus.connected = fs.eth.connected;
  }
  if (typeof source === 'string') state.feedStatus.pbsSource = source;
  if (typeof fallback === 'boolean') state.feedStatus.pbsFallback = fallback;
  if (typeof fs.rpcProvider === 'string') state.feedStatus.rpcProvider = fs.rpcProvider;
  if (typeof fs.mode === 'string') state.feedStatus.mode = fs.mode;
  renderFeedStatus();
}

// ============================================================================
// INITIAL BOOT / LOADING SCREEN CONTROLLER
// ============================================================================

let bootDismissed = false;
let bootRetryTimer = null;

function setBootProgress({ step = 1, detail = '', pct = 15 } = {}) {
  if (bootDismissed || !els.bootScreen) return;
  const clampedPct = Math.max(8, Math.min(100, Math.round(pct)));
  if (els.bootProgressFill) els.bootProgressFill.style.width = `${clampedPct}%`;
  if (els.bootPct) els.bootPct.textContent = `${clampedPct}%`;

  const stepEls = els.bootSteps ? Array.from(els.bootSteps.querySelectorAll('.boot-step')) : [];
  stepEls.forEach((li) => {
    const n = Number(li.dataset.bootStep);
    li.classList.toggle('is-done', n < step);
    li.classList.toggle('is-active', n === step);
  });

  if (step === 1) {
    if (els.bootStatusLine) els.bootStatusLine.textContent = 'SYNCING ETHEREUM MAINNET HEAD…';
    if (els.bootStep1) els.bootStep1.textContent = '…';
  } else if (step === 2) {
    if (els.bootStatusLine) els.bootStatusLine.textContent = `FETCHING ${detail || 'CONFIRMED BLOCK'} TXS…`;
    if (els.bootStep1) els.bootStep1.textContent = `${detail || 'OK'} ✓`;
    if (els.bootStep2) els.bootStep2.textContent = '…';
  } else if (step === 3) {
    if (els.bootStatusLine) els.bootStatusLine.textContent = 'LOADING 7-RELAY MEV-BOOST BIDS…';
    if (els.bootStep2) els.bootStep2.textContent = `${detail || 'OK'} ✓`;
    if (els.bootStep3) els.bootStep3.textContent = '…';
  } else if (step >= 4) {
    if (els.bootStatusLine) els.bootStatusLine.textContent = 'FOUNDRY SYNCHRONIZED · READY';
    if (els.bootStep3) els.bootStep3.textContent = `${detail || 'READY'} ✓`;
  }
}

function dismissBootScreen() {
  if (bootDismissed || !els.bootScreen) return;
  bootDismissed = true;
  if (bootRetryTimer) {
    clearTimeout(bootRetryTimer);
    bootRetryTimer = null;
  }
  let started = false;
  const startFade = () => {
    if (started || !els.bootScreen) return;
    started = true;
    els.bootScreen.classList.add('is-leaving');
    setTimeout(() => {
      if (els.bootScreen) els.bootScreen.hidden = true;
    }, 340);
  };
  // Paint first live frame if foregrounded, with guaranteed 60ms fallback for throttled/background tabs
  requestAnimationFrame(() => requestAnimationFrame(startFade));
  setTimeout(startFade, 60);
}

if (els.bootRetryBtn) {
  els.bootRetryBtn.addEventListener('click', () => {
    els.bootRetryBtn.hidden = true;
    setBootProgress({ step: 1, detail: '', pct: 18 });
    feed?.stop?.();
    feed?.start?.();
  });
}

// Show retry affordance if upstream mainnet RPC takes >8s
bootRetryTimer = setTimeout(() => {
  if (!bootDismissed && els.bootRetryBtn) {
    els.bootRetryBtn.hidden = false;
    if (els.bootStatusLine) {
      els.bootStatusLine.textContent = 'SLOW MAINNET RPC — STILL SYNCING…';
    }
  }
}, 8000);

// ============================================================================
// SERVERLESS CLIENT FEED (DIRECT MAINNET RPC + EDGE PBS)
// ============================================================================

feed = createClientFeed({
  onProgress(info) {
    setBootProgress(info);
  },

  onBootstrap(data) {
    if (!data) return;
    if (data.ethUsd) updateEthPrice(data.ethUsd);
    if (data.feedStatus) applyFeedStatus(data.feedStatus);

    if (data.stats) {
      if (Number.isFinite(data.stats.tps)) state.stats.tps = data.stats.tps;
      if (Number.isFinite(data.stats.baseFeeGwei)) state.stats.baseFeeGwei = data.stats.baseFeeGwei;
      if (data.stats.txTypeCounts) renderTxTypeCounts(data.stats.txTypeCounts);
    }

    if (Array.isArray(data.recentBlocks)) {
      data.recentBlocks.forEach((b) => mergeBlock(b));
      const latest = state.recentBlocks[0];
      if (latest && Number.isFinite(latest.baseFeeGwei)) {
        state.stats.baseFeeGwei = latest.baseFeeGwei;
      }
    }
    updateStatsHud();

    stage.setBootstrap(data);

    if (data.currentAuction) {
      const matchingBlock = state.recentBlocks.find(
        (b) =>
          (data.currentAuction.slot && Number(b.slot) === Number(data.currentAuction.slot)) ||
          (data.currentAuction.delivered?.blockNumber &&
            Number(b.blockNumber) === Number(data.currentAuction.delivered.blockNumber))
      );
      applyAuction(data.currentAuction, matchingBlock || null);
    }

    if (Array.isArray(data.recentTxs) && data.recentTxs.length) {
      stage.pushTxBatch(data.recentTxs.slice(0, 8));
      if (!state.usingBlockTxCounts && !data.stats?.txTypeCounts) {
        recordLocalTxFallback(data.recentTxs);
      }
    }

    dismissBootScreen();
  },

  onAuction(payload) {
    if (!payload) return;
    const auction = payload.auction || payload;
    const block = payload.block || payload.deliveredBlock || null;
    if (payload.stats) {
      if (Number.isFinite(payload.stats.tps)) state.stats.tps = payload.stats.tps;
      if (Number.isFinite(payload.stats.baseFeeGwei)) {
        state.stats.baseFeeGwei = payload.stats.baseFeeGwei;
      }
      updateStatsHud();
    }
    if (!auction) return;
    const mergedBlock = block ? mergeBlock(block) : null;
    if (Number.isFinite(mergedBlock?.baseFeeGwei)) {
      state.stats.baseFeeGwei = mergedBlock.baseFeeGwei;
      updateStatsHud();
    }
    applyAuction(auction, mergedBlock);
    stage.pushAuction(auction, mergedBlock);
  },

  onStats(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (Number.isFinite(payload.tps)) state.stats.tps = payload.tps;
    if (Number.isFinite(payload.baseFeeGwei)) state.stats.baseFeeGwei = payload.baseFeeGwei;
    updateStatsHud();
    if (!state.usingBlockTxCounts && payload.txTypeCounts) {
      renderTxTypeCounts(payload.txTypeCounts);
    }
  },

  onEthPrice(payload) {
    updateEthPrice(payload?.ethUsd ?? payload?.usd ?? payload?.price ?? payload);
  },

  onStatus(status) {
    applyFeedStatus(status);
  },
});

// Kick off serverless client feed immediately
renderFeedStatus();
feed.start();
