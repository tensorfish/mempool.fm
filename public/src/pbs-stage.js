// Unified 5-Beat Synchronous Penguin Foundry Orchestrator for mempool.fm.
// Drives the 60fps rAF loop, Genesis-synced 12.0s synchronous PBS choreography
// (Orderflow/Mining -> Live Bidding Envelopes -> Relay Verdict & Block Delivery ->
// Proposer Walk/Leap/Wax-Stamp/Nudge -> Chute Drop & 1:1 Pixel-Locked Crew Heave),
// full-width mempool penguins, Hero Penguin, desktop/mobile touch ergonomics, and Train Jazz audio.

import {
  getActiveTheme,
  getActiveThemeName,
  setActiveTheme,
  getBuilderColor,
  getBuilderColorIndex,
  getTxKindStyle,
  normalizeTxKind,
} from './themes.js';
import { createPaperPattern } from './ink.js';
import { PenguinActor } from './penguin.js';
import { MempoolWorld } from './world.js';
import { MempoolAudio } from './audio.js';

const DEFAULT_GENESIS_SEC = 1606824023;
const DEFAULT_SLOT_DURATION_SEC = 12;
const MAX_TX_PENGUINS_DESKTOP = 20;
const MAX_TX_PENGUINS_MOBILE = 12;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutCubic(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function normalizeAuction(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawBuilders = Array.isArray(raw.builders) ? raw.builders : [];
  const builders = rawBuilders
    .map((b, idx) => {
      const name = b.name || b.builder || b.key || `Builder ${idx + 1}`;
      const rawPoints = Array.isArray(b.points) ? b.points : Array.isArray(b.bids) ? b.bids : [];
      const points = rawPoints
        .map((pt) => ({
          ms: Number(pt.ms ?? pt.msIntoSlot ?? pt.t ?? 0),
          eth: Number(pt.eth ?? pt.valueEth ?? pt.v ?? 0),
        }))
        .filter((pt) => Number.isFinite(pt.ms) && Number.isFinite(pt.eth) && pt.eth >= 0)
        .sort((a, c) => a.ms - c.ms);

      const maxBidEth = Number.isFinite(b.maxBidEth)
        ? b.maxBidEth
        : points.length
          ? points[points.length - 1].eth
          : 0;

      return {
        name,
        colorIdx: Number.isFinite(b.colorIdx) ? b.colorIdx : getBuilderColorIndex(name),
        maxBidEth,
        bidCount: Number(b.bidCount ?? points.length ?? 0),
        points,
      };
    })
    .filter((b) => b.points.length > 0 || b.maxBidEth > 0)
    .sort((a, b) => b.maxBidEth - a.maxBidEth);

  const d = raw.delivered || raw.winner || null;
  const delivered = d
    ? {
        slot: Number(d.slot ?? raw.slot ?? 0),
        blockNumber: Number(d.blockNumber ?? d.number ?? 0),
        blockHash: d.blockHash || d.hash || '',
        builder: d.builder || d.name || builders[0]?.name || 'Vanilla',
        valueEth: Number(d.valueEth ?? d.eth ?? d.bidEth ?? builders[0]?.maxBidEth ?? 0),
        gasUsed: Number(d.gasUsed ?? 0),
        gasLimit: Number(d.gasLimit ?? 30_000_000),
        blobCount: Number(d.blobCount ?? d.blobs ?? 0),
        numTx: Number(d.numTx ?? 0),
        relays: Array.isArray(d.relays) ? d.relays : [],
        revealMs: Number.isFinite(Number(d.revealMs)) ? Number(d.revealMs) : 1400,
        proposerFeeRecipient: d.proposerFeeRecipient || '',
        curatedTxs: Array.isArray(d.curatedTxs) ? d.curatedTxs : null,
        topTxs: Array.isArray(d.topTxs) ? d.topTxs : null,
        txTypeCounts: d.txTypeCounts || null,
        txCount: Number(d.txCount ?? d.numTx ?? 0),
        isLocal: Boolean(d.isLocal),
      }
    : null;

  return {
    slot: Number(raw.slot ?? delivered?.slot ?? 0),
    builders,
    delivered,
    shortfall: raw.shortfall || null,
    totalBids: Number(raw.totalBids ?? 0),
    blockTxs: Array.isArray(raw.blockTxs)
      ? raw.blockTxs
      : (Array.isArray(raw.curatedTxs) ? raw.curatedTxs : (delivered?.curatedTxs || null)),
    txTypeCounts: raw.txTypeCounts || delivered?.txTypeCounts || null,
    topTxs: Array.isArray(raw.topTxs) ? raw.topTxs : (delivered?.topTxs || null),
  };
}

function evalFrontierAt(points, ms) {
  if (!points || points.length === 0) return 0;
  if (ms < points[0].ms) return 0;
  let val = 0;
  for (let i = 0; i < points.length; i++) {
    if (points[i].ms <= ms) val = points[i].eth;
    else break;
  }
  return val;
}

export function createMempoolStage(canvas, callbacks = {}) {
  const ctx = canvas.getContext('2d');
  const audio = new MempoolAudio();

  let width = window.innerWidth || 1280;
  let height = window.innerHeight || 800;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let paperPattern = null;

  let genesisSec = DEFAULT_GENESIS_SEC;
  let slotDurationSec = DEFAULT_SLOT_DURATION_SEC;

  const world = new MempoolWorld(width, height);

  // --- ACTORS ---
  // 1. Playable Hero Little Penguin
  const hero = new PenguinActor(
    Math.max(120, Math.round(world.splitX * 0.50)),
    world.groundY,
    { role: 'hero', scale: 0.80, lod: 'full', seed: 101, enableWashLag: true }
  );

  // 2. 3 Competing Builder Penguins matched 1:1 with the 3 Quarry Mounds & 3 Relay Rows
  let builderPenguins = [];
  function syncBuilderPenguinsToMounds() {
    const next = [];
    const mob = world.isMobile;
    const bScale = mob ? 0.44 : 0.56;
    const xOff = mob ? 21 : 30;
    for (let i = 0; i < world.builderMounds.length; i++) {
      const m = world.builderMounds[i];
      const existing = builderPenguins[i];
      const pigment = getBuilderColor(m.colorIdx);
      const bx = m.x - xOff;
      const by = m.y;
      if (existing) {
        existing.x = bx;
        existing.scale = bScale;
        if (existing.grounded) existing.y = by;
        existing.activePlatform = m;
        existing.builderName = m.builderName;
        existing.accentColor = pigment;
        existing.enableWashLag = true;
        next.push(existing);
      } else {
        const bp = new PenguinActor(bx, by, {
          role: 'builder',
          scale: bScale,
          lod: 'full',
          facing: 1,
          builderName: m.builderName,
          accentColor: pigment,
          seed: 300 + i * 29,
          enableWashLag: true,
        });
        bp.activePlatform = m;
        next.push(bp);
      }
    }
    builderPenguins = next;
  }

  // 3. Synchronous Kinematic Crew Penguins: Proposer Stamp Penguin (02) + 2 Block-Hauler Crew (03)
  const proposerPenguin = new PenguinActor(
    world.spine.proposerReadyX || 200,
    world.spine.deckY || 500,
    {
      role: 'crew',
      crewType: 'proposer',
      scale: 0.52,
      lod: 'full',
      facing: 1,
      kinematic: true,
      seed: 511,
      enableWashLag: true,
    }
  );

  const haulerPenguins = [
    new PenguinActor(world.chainGeometry.nextSlotRightX || 300, world.spine.haulerY || 700, {
      role: 'crew',
      crewType: 'hauler',
      scale: 0.42,
      lod: 'compact',
      facing: -1,
      kinematic: true,
      seed: 601,
      enableWashLag: true,
    }),
    new PenguinActor((world.chainGeometry.nextSlotRightX || 300) + 16, world.spine.haulerY || 700, {
      role: 'crew',
      crewType: 'hauler',
      scale: 0.42,
      lod: 'compact',
      facing: -1,
      kinematic: true,
      seed: 607,
      enableWashLag: true,
    }),
  ];

  function getCrewReadyXs() {
    const cg = world.chainGeometry;
    const t3 = world.spine.tier3;
    const baseRight = cg.nextSlotRightX || (t3 ? t3.x + t3.w - 30 : width - 30);
    const maxR = t3 ? t3.x + t3.w - 8 : width - 10;
    const x0 = Math.min(baseRight + (world.isMobile ? 9 : 11), maxR - 12);
    const x1 = Math.min(x0 + (world.isMobile ? 12 : 16), maxR);
    return [x0, x1];
  }

  function syncCrewAnchors() {
    const mob = world.isMobile;
    hero.scale = mob ? 0.64 : 0.80;
    proposerPenguin.scale = mob ? 0.42 : 0.52;
    proposerPenguin.anchorY = world.spine.deckY || proposerPenguin.y;
    if (proposerState === 'watching') {
      proposerPenguin.x = world.spine.proposerReadyX || proposerPenguin.x;
      proposerPenguin.y = proposerPenguin.anchorY;
    }

    const hScale = mob ? 0.35 : 0.42;
    const hy = world.spine.haulerY || height - 20;
    const [rx0, rx1] = getCrewReadyXs();
    haulerPenguins[0].scale = hScale;
    haulerPenguins[1].scale = hScale;
    haulerPenguins[0].anchorY = hy;
    haulerPenguins[1].anchorY = hy;
    if (crewState === 'ready') {
      haulerPenguins[0].x = rx0;
      haulerPenguins[0].y = hy;
      haulerPenguins[1].x = rx1;
      haulerPenguins[1].y = hy;
    }
  }

  // 4. Live Mempool Tx Penguins + Choreographed Full-Block Cycle Tx Queue
  const txPenguins = [];
  const txSpawnQueue = [];       // fallback raw pending tx queue (used ONLY when block has no curatedTxs)
  let cycleTxQueue = [];         // curated real confirmed txs from the exact active block!
  let cycleTxSourceActive = false;
  let cycleTxInterval = 0.32;
  let activeCycleBlock = null;
  const recentTxArrivalMs = [];
  let spawnTimer = 0;

  // --- STAGE STATE ---
  let soloBuilder = null;
  let txTypeFilter = null;
  let placeMoundMode = false;
  let nextPlaceKind = 'mound';

  // --- 5-BEAT SYNCHRONOUS 12.0s REPLAY CLOCK STATE ---
  let activeAuction = null;
  let queuedAuction = null;
  let queuedBlock = null;
  let replayElapsedSec = 0;
  let lastLeaderName = null;
  let sentBuilderBids = new Map();      // frontier bids launched via flying Bid Envelope
  let displayedRelayBids = new Map();   // relay bids updated ONLY on physical Bid Envelope arrival!
  let bidPulseTimer = 0.45;
  let bidPulseCursor = 0;

  // --- QUARRY FOREMAN / AUCTIONEER AUTONOMOUS AI STATE ---
  let manualControlTimer = 0;      // Yields immediately to user for 4.5s on any manual input
  let foremanState = 'patrol';     // 'patrol' | 'lead' | 'alert' | 'sold' | 'cheer' | 'manual'
  let foremanAlertCooldown = 0;    // Rate-limit traffic alerts (~4.0s)
  let foremanPatrolTimer = 0.5;
  let foremanPatrolFlip = 0;
  let foremanSoldTriggered = false;
  let foremanCheerTriggered = false;
  let foremanSlideTimer = 0;

  // One-shot beat triggers per 12.0s cycle
  let beatName = 'ORDERFLOW_BIDDING';
  let proposerState = 'watching';
  let crewState = 'ready';
  let chainShiftProgress = 0;
  let verdictTriggered = false;
  let deliveryStarted = false;
  let anvilLanded = false;
  let stampImpacted = false;
  let chuteStarted = false;
  let nextSlotLanded = false;
  let chainCommitted = false;
  let cycleWinBlock = null;
  let proposerFlipThisCycle = false;
  let crewBackflipThisCycle = false;

  function resetCycleFlags() {
    lastLeaderName = null;
    sentBuilderBids = new Map();
    displayedRelayBids = new Map();
    verdictTriggered = false;
    deliveryStarted = false;
    anvilLanded = false;
    stampImpacted = false;
    chuteStarted = false;
    nextSlotLanded = false;
    chainCommitted = false;
    foremanSoldTriggered = false;
    foremanCheerTriggered = false;
    foremanSlideTimer = 0;
    cycleWinBlock = null;
    // Keep crew flips rare & special (~1 in 4-5 blocks)
    proposerFlipThisCycle = Math.random() < 0.22;
    crewBackflipThisCycle = Math.random() < 0.18;
    chainShiftProgress = 0;
    world.deliveringBlock = null;
    world.anvilBlock = null;
    world.chuteBlock = null;
    world.chainLandingBlock = null;
    world.chainShiftPx = 0;
    proposerState = 'watching';
    crewState = 'ready';
    proposerPenguin.stampRaise = 0;
    proposerPenguin.heaveEffort = 0;
    proposerPenguin.grounded = true;
    proposerPenguin.clearFlip();
    haulerPenguins.forEach((hp) => {
      hp.heaveEffort = 0;
      hp.grounded = true;
      hp.facing = -1;
      hp.clearFlip();
    });
  }

  // --- CAUSAL PHYSICAL ARRIVAL CALLBACKS ---
  // Beat 1 Causality: Ore arc physically impacts Builder Candidate Block -> Builder swings pickaxe & squashes!
  world.onOreImpact = (moundIdx) => {
    const bp = builderPenguins[moundIdx];
    if (!bp) return;
    bp.swingPickaxe(world);
    bp.scaleX = 1.12;
    bp.scaleY = 0.89;
  };

  // Beat 2 Causality: Flying Bid Envelope physically arrives at 01 RELAY AUCTION row -> surge bid bar & chime!
  world.onBidEnvelopeArrive = (env) => {
    const prev = displayedRelayBids.get(env.builderName) || 0;
    if (env.bidEth > prev) {
      displayedRelayBids.set(env.builderName, env.bidEth);
    }
    if (env.isLeadChange) {
      audio.leadChange(getBuilderColorIndex(env.builderName));
    }
  };

  // Input state (keyboard + touch swipe gestures)
  const input = {
    left: false,
    right: false,
    down: false,
    downJustPressed: false,
    jumpHeld: false,
  };
  let touchSlideTimer = 0;
  let touchGlideTimer = 0;
  let touchGesture = null;
  let canvasRect = canvas.getBoundingClientRect();
  let pendingPointerMove = null;

  function refreshCanvasRect() {
    canvasRect = canvas.getBoundingClientRect();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, canvas.clientWidth || window.innerWidth || 1280);
    height = Math.max(420, canvas.clientHeight || window.innerHeight || 800);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    refreshCanvasRect();

    world.dpr = dpr;
    world.rebuildLayout(width, height, false);
    world.invalidateBackdrop();
    paperPattern = createPaperPattern(ctx, getActiveThemeName());
    hero.x = clamp(hero.x, 30, Math.max(100, (world.isMobile ? width : world.splitX) - 30));
    if (hero.grounded && !hero.activePlatform) {
      hero.y = world.groundY;
    }
    for (const p of txPenguins) {
      const targetFloor = p.lane === 'upper' && world.midTrailY ? world.midTrailY : world.groundY;
      p.groundFloorY = targetFloor;
      if (p.grounded) p.y = targetFloor;
    }
    syncBuilderPenguinsToMounds();
    syncCrewAnchors();
  }

  syncBuilderPenguinsToMounds();
  syncCrewAnchors();
  resize();
  requestAnimationFrame(resize);

  // --- BLOCK LIST MERGING ---
  function upsertSealedBlock(incoming) {
    if (!incoming) return;
    const num = Number(incoming.blockNumber ?? incoming.number ?? 0);
    const slot = Number(incoming.slot ?? 0);
    const hash = incoming.blockHash || incoming.hash || '';

    const existing = world.sealedBlocks.find(
      (b) =>
        (num > 0 && Number(b.blockNumber) === num) ||
        (slot > 0 && Number(b.slot) === slot) ||
        (hash && b.blockHash === hash)
    );

    if (existing) {
      Object.assign(existing, {
        ...incoming,
        blockNumber: num || existing.blockNumber,
        slot: slot || existing.slot,
        builder: incoming.builder || incoming.builderKey || existing.builder,
        valueEth: incoming.valueEth ?? existing.valueEth,
        gasUsed: incoming.gasUsed ?? existing.gasUsed,
        gasLimit: incoming.gasLimit ?? existing.gasLimit,
        blobCount: incoming.blobCount ?? existing.blobCount,
        baseFeeGwei: incoming.baseFeeGwei ?? existing.baseFeeGwei,
        relays: incoming.relays?.length ? incoming.relays : existing.relays,
        shortfall: incoming.shortfall || existing.shortfall,
      });
    } else {
      world.sealedBlocks.unshift({
        ...incoming,
        blockNumber: num,
        slot,
        blockHash: hash,
      });
      world.sealedBlocks.sort(
        (a, b) => Number(b.blockNumber || b.slot || 0) - Number(a.blockNumber || a.slot || 0)
      );
      if (world.sealedBlocks.length > 20) world.sealedBlocks.length = 20;
    }
  }

  // --- FULL-BLOCK CURATED TX CHOREOGRAPHY QUEUE ---
  function extractBlockCuratedTxs(auction, block) {
    if (Array.isArray(block?.curatedTxs) && block.curatedTxs.length > 0) return block.curatedTxs;
    if (Array.isArray(auction?.blockTxs) && auction.blockTxs.length > 0) return auction.blockTxs;
    if (Array.isArray(auction?.delivered?.curatedTxs) && auction.delivered.curatedTxs.length > 0) {
      return auction.delivered.curatedTxs;
    }
    const blkNum = Number(block?.blockNumber ?? auction?.delivered?.blockNumber ?? 0);
    if (blkNum > 0) {
      const found = world.sealedBlocks.find((b) => Number(b.blockNumber) === blkNum);
      if (Array.isArray(found?.curatedTxs) && found.curatedTxs.length > 0) return found.curatedTxs;
    }
    return null;
  }

  function loadCycleTxQueue(auction, associatedBlock, elapsedSec = 0) {
    const curated = extractBlockCuratedTxs(auction, associatedBlock);
    if (!curated || curated.length === 0) {
      cycleTxSourceActive = false;
      cycleTxQueue = [];
      return;
    }

    cycleTxSourceActive = true;
    cycleTxQueue = [...curated];

    // If meadow is sparse at cycle start, immediately seed 5-6 real txs from this block mid-stride!
    if (txPenguins.length < 5) {
      const seedCount = Math.min(world.isMobile ? 5 : 6, cycleTxQueue.length);
      for (let i = 0; i < seedCount; i++) {
        const tx = cycleTxQueue.shift();
        spawnTxPenguin(tx, {
          midStride: true,
          silent: true,
          forceLane: i % 2 === 0 ? 'upper' : 'ground',
        });
      }
    }

    // Pace remaining block transactions smoothly across Beats 1-2 (0.0s -> 6.8s)
    const remainingWindow = Math.max(2.2, 6.8 - clamp(elapsedSec, 0, 5.0));
    const remainingCount = Math.max(1, cycleTxQueue.length);
    const ideal = remainingWindow / remainingCount;
    cycleTxInterval = world.isMobile
      ? clamp(ideal, 0.38, 0.56)
      : clamp(ideal, 0.24, 0.40);
    spawnTimer = 0.08;
  }

  // --- AUCTION ACTIVATION ---
  function activateAuction(auction, associatedBlock = null, alignToWallClock = false) {
    const norm = normalizeAuction(auction);
    if (!norm) return;

    activeAuction = norm;
    queuedAuction = null;
    queuedBlock = associatedBlock || null;
    activeCycleBlock = associatedBlock
      ? { ...associatedBlock }
      : (norm.delivered
          ? {
              ...norm.delivered,
              slot: norm.slot,
              shortfall: norm.shortfall,
              curatedTxs: norm.blockTxs || norm.delivered.curatedTxs || null,
              txTypeCounts: norm.txTypeCounts || norm.delivered.txTypeCounts || null,
              topTxs: norm.topTxs || norm.delivered.topTxs || null,
            }
          : null);

    resetCycleFlags();

    world.auctionSeries = norm.builders;
    world.auctionDelivered = norm.delivered;
    world.auctionShortfall = norm.shortfall;

    if (alignToWallClock) {
      const nowSec = Date.now() / 1000;
      const wallElapsed = ((nowSec - genesisSec) % slotDurationSec + slotDurationSec) % slotDurationSec;
      // Start cleanly inside active bidding on first page load so the user sees envelopes & curve right away!
      replayElapsedSec = wallElapsed > 6.5 ? 1.4 : wallElapsed;
    } else {
      replayElapsedSec = 0;
    }

    // Load this exact block's confirmed curated transactions into the choreographed meadow queue!
    loadCycleTxQueue(norm, activeCycleBlock, replayElapsedSec);

    // Bind top 3 competing builders 1:1 onto the 3 Builder Quarry Mounds!
    const topBuilders = norm.builders.slice(0, world.builderMounds.length);
    for (let i = 0; i < world.builderMounds.length; i++) {
      const m = world.builderMounds[i];
      const b = topBuilders[i];
      if (b) {
        m.builderName = b.name;
        m.colorIdx = b.colorIdx;
        m.bidEth = 0;
        m.bidCount = b.bidCount;
        m.isLeader = false;
        m.isWinner = false;
        m.targetGasFill = 0.24 + i * 0.05;
      }
    }
    syncBuilderPenguinsToMounds();
  }

  // --- TX PENGUIN SPAWNING ---
  function spawnTxPenguin(tx, opts = {}) {
    if (!tx) return;

    const maxTx = world.isMobile ? MAX_TX_PENGUINS_MOBILE : MAX_TX_PENGUINS_DESKTOP;
    if (txPenguins.length >= maxTx) {
      const oldestExit = txPenguins.findIndex((p) => p.state === 'exiting' || p.oreDelivered);
      if (oldestExit !== -1) txPenguins.splice(oldestExit, 1);
      else return;
    }

    const kind = normalizeTxKind(tx.kind || 'transfer');
    const prio = Number(tx.priorityGwei || 0.5);
    const mobScale = world.isMobile ? 0.84 : 1;
    const scale = (
      kind === 'whale' ? 0.64 :
      kind === 'blob' ? 0.57 :
      kind === 'poison' ? 0.55 :
      kind === 'mev' ? 0.54 :
      kind === 'exchange' || kind === 'approval' || kind === 'deploy' ? 0.52 :
      clamp(0.46 + Math.log10(1 + prio) * 0.08, 0.45, 0.55)
    ) * mobScale;

    const speed =
      kind === 'mev' ? 215 + Math.random() * 45 :
      kind === 'swap' ? 138 + Math.random() * 32 :
      kind === 'poison' ? 116 + Math.random() * 26 :
      kind === 'exchange' ? 124 + Math.random() * 24 :
      kind === 'whale' ? 84 + Math.random() * 18 :
      kind === 'blob' ? 108 + Math.random() * 22 :
      96 + Math.random() * 34;

    // Both desktop and mobile now have FULL-WIDTH unobstructed meadow lanes!
    const useUpperTrail = Boolean(world.midTrailY) && (
      opts.forceLane === 'upper'
        ? true
        : opts.forceLane === 'ground'
          ? false
          : Math.random() < (world.isMobile ? 0.36 : 0.44)
    );
    const floorY = useUpperTrail ? world.midTrailY : world.groundY;
    const quarryRight = world.isMobile ? width : world.splitX;
    const moundCount = Math.max(1, world.builderMounds.length);
    const targetMoundIdx = Math.floor(Math.random() * moundCount);
    const mound = world.builderMounds[targetMoundIdx];

    const minVisibleX = 24;
    const maxVisibleX = Math.max(minVisibleX + 80, quarryRight - 24);
    const dropX = mound
      ? clamp(mound.x + (Math.random() - 0.5) * 62, minVisibleX + 18, maxVisibleX - 18)
      : minVisibleX + (maxVisibleX - minVisibleX) * (0.2 + Math.random() * 0.6);

    let spawnX;
    let facing = 1;
    if (opts.midStride) {
      spawnX = minVisibleX + Math.random() * (maxVisibleX - minVisibleX);
      facing = dropX >= spawnX ? 1 : -1;
    } else {
      const fromRight = Math.random() < 0.42;
      spawnX = fromRight ? quarryRight + 14 : -18 - Math.random() * 14;
      facing = fromRight ? -1 : 1;
    }

    const actor = new PenguinActor(spawnX, floorY, {
      role: 'tx',
      tx,
      txKind: kind,
      scale,
      lod: (kind === 'whale' || kind === 'blob' || scale >= 0.52) ? 'full' : 'compact',
      facing,
      vx: facing * speed * 0.8,
      cruiseSpeed: speed,
      targetX: dropX,
      targetMoundIdx,
      groundFloorY: floorY,
      startSliding: kind === 'mev',
      enableWashLag: true,
    });
    actor.lane = useUpperTrail ? 'upper' : 'ground';
    txPenguins.push(actor);

    if (!opts.silent) {
      if (kind === 'poison') {
        audio.poisonBlip();
      } else if (
        kind === 'whale' || kind === 'blob' || kind === 'mev' ||
        kind === 'swap' || kind === 'exchange' || kind === 'approval' ||
        kind === 'deploy' || Math.random() < 0.25
      ) {
        audio.txNote(kind, prio);
      }
      if (kind === 'mev') audio.slideWhoosh();
    }
  }

  // --- 5-BEAT SYNCHRONOUS CHOREOGRAPHY CLOCK (0.0s -> 12.0s) ---
  function buildCycleWinBlock(delivered, winningBuilder, winningBidEth) {
    const src = activeCycleBlock || queuedBlock;
    if (src) {
      return {
        ...src,
        slot: src.slot || activeAuction.slot,
        builder: src.builder || winningBuilder || 'Builder',
        valueEth: src.valueEth ?? winningBidEth,
        colorIdx: getBuilderColorIndex(src.builder || winningBuilder),
        shortfall: src.shortfall || activeAuction.shortfall || null,
        txTypeCounts: src.txTypeCounts || activeAuction.txTypeCounts || null,
        topTxs: src.topTxs || activeAuction.topTxs || null,
        curatedTxs: src.curatedTxs || activeAuction.blockTxs || null,
      };
    }
    if (delivered && delivered.blockNumber > 0) {
      return {
        ...delivered,
        slot: activeAuction.slot,
        builder: delivered.builder || winningBuilder || 'Builder',
        valueEth: delivered.valueEth ?? winningBidEth,
        colorIdx: getBuilderColorIndex(delivered.builder || winningBuilder),
        shortfall: activeAuction.shortfall,
      };
    }
    const latestNum = Number(world.sealedBlocks[0]?.blockNumber || 0);
    return {
      slot: activeAuction.slot,
      blockNumber: latestNum > 0 ? latestNum + 1 : 0,
      builder: winningBuilder || 'Builder',
      valueEth: winningBidEth || 0,
      colorIdx: getBuilderColorIndex(winningBuilder),
      gasUsed: 18_500_000,
      gasLimit: 36_000_000,
      blobCount: 3,
      shortfall: activeAuction.shortfall,
    };
  }

  function updateSynchronousBeats(dt) {
    const nowSec = Date.now() / 1000;
    const liveSlot = Math.floor((nowSec - genesisSec) / slotDurationSec);
    const wallElapsed = ((nowSec - genesisSec) % slotDurationSec + slotDurationSec) % slotDurationSec;

    if (!activeAuction) {
      const idleReplay = {
        slot: liveSlot,
        liveSlot,
        phase: 'BIDDING',
        stage: 'bidding',
        beatName: 'AWAITING_AUCTION',
        elapsedSec: wallElapsed,
        slotElapsedSec: wallElapsed,
        progress01: wallElapsed / slotDurationSec,
        slotProgress: wallElapsed / slotDurationSec,
        phaseMs: -4000 + (wallElapsed / slotDurationSec) * 8000,
        winnerRevealed: false,
        topBidEth: 0,
        leader: null,
        leaderColorIdx: 0,
        activeBids: [],
        winningBuilder: null,
        winningBidEth: 0,
        totalBids: 0,
        shortfall: null,
      };
      world.replay = idleReplay;
      if (callbacks.onReplayTick) callbacks.onReplayTick(idleReplay);
      return;
    }

    replayElapsedSec += dt;

    // Seamless 12.0s cycle wrap / transition to newly arrived live auction
    if (replayElapsedSec >= slotDurationSec) {
      if (queuedAuction) {
        activateAuction(queuedAuction, queuedBlock, false);
      } else {
        replayElapsedSec = replayElapsedSec % slotDurationSec;
        resetCycleFlags();
        loadCycleTxQueue(activeAuction, activeCycleBlock, 0);
      }
    }

    const t = clamp(replayElapsedSec, 0, slotDurationSec);
    const progress01 = t / slotDurationSec;

    const delivered = activeAuction.delivered;
    const winningBuilder = delivered?.builder || activeAuction.builders[0]?.name || 'Builder';
    const winningBidEth = delivered?.valueEth || activeAuction.builders[0]?.maxBidEth || 0;
    const revealMs = delivered?.revealMs ?? 1400;

    if (!cycleWinBlock) {
      cycleWinBlock = buildCycleWinBlock(delivered, winningBuilder, winningBidEth);
    }

    // Determine primary HUD phase + fine-grained synchronous beat name
    let phase = 'BIDDING';
    let stage = 'bidding';
    let phaseMs = 4000;
    let winnerRevealed = false;

    if (t < 7.0) {
      phase = 'BIDDING';
      stage = 'bidding';
      beatName = 'ORDERFLOW_BIDDING';
      phaseMs = -4000 + (t / 7.0) * 8000;
      if (phaseMs >= revealMs && t >= 6.4) winnerRevealed = true;
    } else if (t < 8.0) {
      phase = 'RELAY';
      stage = 'verdict';
      beatName = 'RELAY_DELIVERY';
      phaseMs = 4000;
      winnerRevealed = true;
    } else if (t < 9.7) {
      phase = 'SEAL';
      stage = 'sealing';
      beatName = t < 8.65 ? 'PROPOSER_LEAP' : t < 9.1 ? 'PROPOSER_STAMP' : 'PROPOSER_NUDGE';
      phaseMs = 4000;
      winnerRevealed = true;
    } else {
      phase = 'CHAIN';
      stage = 'settled';
      beatName = t < 10.2 ? 'CHUTE_DROP' : t < 11.2 ? 'CREW_HEAVE' : 'CREW_CELEBRATE';
      phaseMs = 4000;
      winnerRevealed = true;
    }

    // --- BEAT 2: EVALUATE MONOTONE BIDS & LAUNCH FLYING BID ENVELOPES (0.0s -> 7.0s) ---
    const frontierBids = [];
    let frontierTopEth = 0;
    let frontierLeader = null;
    let frontierLeaderColorIdx = 0;

    for (const b of activeAuction.builders) {
      const liveEth = t < 7.0 ? evalFrontierAt(b.points, phaseMs) : b.maxBidEth;
      frontierBids.push({
        name: b.name,
        liveEth,
        bidCount: b.bidCount,
        colorIdx: b.colorIdx,
      });
      if (liveEth > frontierTopEth) {
        frontierTopEth = liveEth;
        frontierLeader = b.name;
        frontierLeaderColorIdx = b.colorIdx;
      }
    }

    // Update Builder Quarry Mounds and launch flying Bid Envelopes when bids step up!
    for (let i = 0; i < world.builderMounds.length; i++) {
      const m = world.builderMounds[i];
      const match = frontierBids.find((fb) => fb.name === m.builderName);
      const bp = builderPenguins[i];
      if (!match) continue;

      const prevSent = sentBuilderBids.get(m.builderName) || 0;
      m.bidEth = match.liveEth;
      m.bidCount = match.bidCount;
      m.isLeader = Boolean(frontierLeader && m.builderName === frontierLeader && match.liveEth > 0);
      m.isWinner = stage !== 'bidding' && m.builderName === winningBuilder;

      if (t < 7.0 && match.liveEth > prevSent + 0.00001) {
        sentBuilderBids.set(m.builderName, match.liveEth);
        // Seed initial relay bar modestly on first bid so it isn't blank while first envelope flies
        if (!displayedRelayBids.has(m.builderName)) {
          displayedRelayBids.set(m.builderName, match.liveEth * 0.72);
        }
        world.triggerBuilderPop(i, 0.045);
        const isNewLead = Boolean(frontierLeader && m.builderName === frontierLeader && m.builderName !== lastLeaderName);
        if (bp) {
          bp.swingPickaxe(world);
          bp.flashBidPaddle(isNewLead ? 1.05 : 0.72);
        }
        world.spawnBidEnvelope(i, m.builderName, match.liveEth, getBuilderColor(m.colorIdx), isNewLead);
      }

      if (bp) {
        bp.opacityOverride = soloBuilder && bp.builderName !== soloBuilder ? 0.30 : 1;
      }
    }

    // Gentle bidding heartbeat while auction is open (keeps Bid Envelopes visibly flowing into 01 RELAY AUCTION)
    if (stage === 'bidding' && t > 0.35 && t < 6.6) {
      bidPulseTimer -= dt;
      if (bidPulseTimer <= 0 && world.builderMounds.length > 0) {
        bidPulseTimer = 0.95;
        const mIdx = bidPulseCursor % world.builderMounds.length;
        bidPulseCursor++;
        const m = world.builderMounds[mIdx];
        if (m && m.bidEth > 0) {
          const bp = builderPenguins[mIdx];
          if (bp) {
            bp.swingPickaxe(world);
            bp.flashBidPaddle(0.68);
          }
          world.spawnBidEnvelope(mIdx, m.builderName, m.bidEth, getBuilderColor(m.colorIdx), false);
        }
      }
    }

    // Lead-change celebration on winning Quarry Mound + Foreman Auctioneer rush!
    if (frontierLeader && frontierLeader !== lastLeaderName && frontierTopEth > 0 && stage === 'bidding') {
      lastLeaderName = frontierLeader;
      const moundIdx = world.builderMounds.findIndex((m) => m.builderName === frontierLeader);
      const leadCol = getBuilderColor(frontierLeaderColorIdx);
      if (moundIdx !== -1 && builderPenguins[moundIdx]) {
        const bp = builderPenguins[moundIdx];
        bp.triggerHop(0.50, world, null);
        bp.triggerChirp(world, null, leadCol);
        bp.flashBidPaddle(1.05);
      }
      if (manualControlTimer <= 0 && moundIdx !== -1 && world.builderMounds[moundIdx]) {
        const m = world.builderMounds[moundIdx];
        const qRight = world.isMobile ? width : world.splitX;
        hero.targetX = clamp(m.x, 38, qRight - 38);
        hero.triggerHop(0.48, null, null);
        hero.triggerForemanWave('LEAD ↑', leadCol, 1.35);
        foremanState = 'lead';
        foremanPatrolTimer = 2.0;
      }
      audio.builderLead(frontierLeader, frontierLeaderColorIdx);
    }

    // Compose Relay Auction displayed bids (updated physically upon Bid Envelope arrival during bidding, locked at verdict)
    const activeBids = frontierBids.map((fb) => {
      const shownEth = stage === 'bidding'
        ? (displayedRelayBids.get(fb.name) ?? fb.liveEth * 0.65)
        : fb.liveEth;
      return {
        name: fb.name,
        bidEth: shownEth,
        bidCount: fb.bidCount,
        colorIdx: fb.colorIdx,
        isLeader: false,
        isWinner: stage !== 'bidding' && fb.name === winningBuilder,
      };
    });
    activeBids.sort((a, b) => b.bidEth - a.bidEth);
    const displayLeader = activeBids[0]?.bidEth > 0 ? activeBids[0].name : frontierLeader;
    for (const ab of activeBids) {
      ab.isLeader = Boolean(displayLeader && ab.name === displayLeader && ab.bidEth > 0);
    }

    // --- BEAT 3: RELAY VERDICT & PHYSICAL WINNING BLOCK DELIVERY (7.0s -> 8.0s) ---
    if (t >= 7.0 && !verdictTriggered) {
      verdictTriggered = true;
      for (const fb of frontierBids) {
        displayedRelayBids.set(fb.name, fb.liveEth);
      }
      const winMoundIdx = world.builderMounds.findIndex((m) => m.builderName === winningBuilder);
      if (winMoundIdx !== -1) {
        const wm = world.builderMounds[winMoundIdx];
        world.spawnBloom(wm.x + 14, wm.y - 24, getActiveTheme().gold, 48);
        if (builderPenguins[winMoundIdx]) {
          // Rare celebratory victory backflip (~25% or big winning bid >= 0.025 ETH)
          const bigWinFlip = winningBidEth >= 0.025 || Math.random() < 0.25;
          builderPenguins[winMoundIdx].triggerHop(bigWinFlip ? 0.94 : 0.62, world, null, bigWinFlip ? -1 : null);
          builderPenguins[winMoundIdx].triggerChirp(world, null, getBuilderColor(wm.colorIdx));
        }
      }
      // Beat 3 Foreman: trot toward spine edge facing flying winning block & wave SOLD!
      if (manualControlTimer <= 0 && !foremanSoldTriggered) {
        foremanSoldTriggered = true;
        const qRight = world.isMobile ? width : world.splitX;
        hero.targetX = clamp(qRight - (world.isMobile ? 48 : 66), 44, qRight - 36);
        hero.facing = 1;
        hero.triggerForemanWave('SOLD!', getActiveTheme().gold, 1.35);
        foremanState = 'sold';
      }
    }

    if (t >= 7.1 && t < 8.0) {
      if (!deliveryStarted) {
        deliveryStarted = true;
        world.startWinningBlockDelivery(cycleWinBlock);
      }
      if (world.deliveringBlock) {
        world.deliveringBlock.t = clamp((t - 7.1) / 0.9, 0, 1);
      }
    }

    // --- BEAT 4: SYNCHRONOUS PROPOSER WALK, LEAP, WAX STAMP & NUDGE (7.4s -> 9.7s) ---
    const deckY = world.spine.deckY || 500;
    const readyX = world.spine.proposerReadyX || 200;
    const stampX = world.spine.proposerStampX || 280;
    const anvilX = world.spine.anvilAnchor?.x || 320;
    const chuteX = world.chainGeometry.dropChuteX || (anvilX + 42);
    const nudgeDist = clamp(chuteX - anvilX, 24, 90);

    if (t < 7.4) {
      // Alert & watching Relay Auction
      proposerState = 'watching';
      proposerPenguin.x = readyX;
      proposerPenguin.y = deckY;
      proposerPenguin.vx = 0;
      proposerPenguin.facing = 1;
      proposerPenguin.grounded = true;
      proposerPenguin.stampRaise = 0;
      proposerPenguin.heaveEffort = 0;
      proposerPenguin.clearFlip();
    } else if (t < 8.2) {
      // Physically waddles right up beside the Seal Anvil as the winning block arrives!
      proposerState = 'walking';
      const u = clamp((t - 7.4) / 0.8, 0, 1);
      const nextX = lerp(readyX, stampX, easeInOutCubic(u));
      proposerPenguin.vx = (nextX - proposerPenguin.x) / Math.max(0.008, dt);
      proposerPenguin.x = nextX;
      proposerPenguin.y = deckY;
      proposerPenguin.facing = 1;
      proposerPenguin.grounded = true;
      proposerPenguin.stampRaise = 0;
      proposerPenguin.heaveEffort = 0;
      proposerPenguin.clearFlip();
    } else if (t < 8.65) {
      // Leaps upward raising plum wax-stamp mallet overhead (rare 360° flip slam!)
      proposerState = 'leaping';
      const u = clamp((t - 8.2) / 0.45, 0, 1);
      const jumpH = proposerFlipThisCycle
        ? (world.isMobile ? 28 : 42)
        : (world.isMobile ? 19 : 25);
      proposerPenguin.x = stampX;
      proposerPenguin.y = deckY - Math.sin(u * Math.PI) * jumpH;
      proposerPenguin.vx = 0;
      proposerPenguin.facing = 1;
      proposerPenguin.grounded = false;
      proposerPenguin.stampRaise = Math.sin(u * Math.PI);
      proposerPenguin.heaveEffort = 0;
      if (proposerFlipThisCycle) {
        proposerPenguin.setKinematicFlip(clamp(u / 0.90, 0, 1), 1);
      } else {
        proposerPenguin.clearFlip();
      }
    } else if (t < 9.1) {
      // Exact stamp impact & follow-through!
      proposerState = 'stamping';
      proposerPenguin.x = stampX;
      proposerPenguin.y = deckY;
      proposerPenguin.vx = 0;
      proposerPenguin.facing = 1;
      proposerPenguin.grounded = true;
      proposerPenguin.stampRaise = 0;
      proposerPenguin.heaveEffort = 0;
      proposerPenguin.clearFlip();
    } else if (t < 9.7) {
      // Physically leans forward and nudges stamped block right onto the broadcast chute!
      proposerState = 'nudging';
      const u = clamp((t - 9.1) / 0.6, 0, 1);
      const easeU = easeInOutCubic(u);
      const nextX = lerp(stampX, stampX + Math.min(nudgeDist, 42), easeU);
      proposerPenguin.vx = (nextX - proposerPenguin.x) / Math.max(0.008, dt);
      proposerPenguin.x = nextX;
      proposerPenguin.y = deckY;
      proposerPenguin.facing = 1;
      proposerPenguin.grounded = true;
      proposerPenguin.heaveEffort = 0.85;
      if (world.anvilBlock) {
        world.anvilBlock.offsetX = nudgeDist * easeU;
      }
      if (Math.random() < dt * 8) {
        world.spawnDust(proposerPenguin.x - 6, deckY, -22, 1, getActiveTheme().umber);
      }
    } else {
      // Calmly waddles back to ready position for next slot
      proposerState = 'returning';
      const u = clamp((t - 9.7) / 1.5, 0, 1);
      const startBackX = stampX + Math.min(nudgeDist, 42);
      const nextX = lerp(startBackX, readyX, easeInOutCubic(u));
      proposerPenguin.vx = (nextX - proposerPenguin.x) / Math.max(0.008, dt);
      proposerPenguin.x = nextX;
      proposerPenguin.y = deckY;
      proposerPenguin.facing = u < 0.95 ? -1 : 1;
      proposerPenguin.grounded = true;
      proposerPenguin.heaveEffort = 0;
      if (u >= 0.98) {
        proposerPenguin.vx = 0;
        proposerPenguin.facing = 1;
      }
    }

    // Exact Beat 4 physical events: Anvil Landing (8.0s) & Wax Stamp Impact (8.65s)
    if (t >= 8.0 && !anvilLanded) {
      anvilLanded = true;
      world.landBlockOnAnvil(cycleWinBlock);
    }
    if (t >= 8.65 && !stampImpacted) {
      stampImpacted = true;
      proposerPenguin.finishFlipLanding(1.0, world);
      proposerPenguin.triggerStamp(world);
      world.stampAnvilBlock();
      const sealKey = cycleWinBlock?.blockNumber ?? cycleWinBlock?.slot ?? activeAuction?.slot ?? null;
      audio.blockSealed(winningBidEth || frontierTopEth, sealKey);
      // Beat 4 Foreman: exact frame-synced celebratory hop (rare backflip on big blocks / ~20%)!
      if (manualControlTimer <= 0) {
        const theme = getActiveTheme();
        const doSealFlip = (winningBidEth >= 0.025) || Math.random() < 0.20;
        hero.facing = 1;
        hero.triggerHop(doSealFlip ? 0.90 : 0.56, world, null, doSealFlip ? -1 : null);
        hero.triggerChirp(world, null, theme.plum);
        hero.triggerForemanWave('SEALED ✓', theme.plum, 1.4);
        foremanState = 'cheer';
      }
    }

    // --- BEAT 5: SYNCHRONOUS CHUTE DROP (9.7s -> 10.2s) & 1:1 PIXEL-LOCKED CREW HEAVE (10.2s -> 11.8s) ---
    if (t >= 9.7 && t < 10.2) {
      if (!chuteStarted) {
        chuteStarted = true;
        world.startChuteDrop(cycleWinBlock);
      }
      if (world.chuteBlock) {
        world.chuteBlock.t = clamp((t - 9.7) / 0.5, 0, 1);
      }
    }

    if (t >= 10.2 && !nextSlotLanded) {
      nextSlotLanded = true;
      world.landBlockInNextSlot(cycleWinBlock);
      // Beat 5 Foreman: cheer during Crew Heave (or celebratory belly-slide for big blocks >= 0.015 ETH!)
      if (manualControlTimer <= 0 && !foremanCheerTriggered) {
        foremanCheerTriggered = true;
        const winVal = Number(winningBidEth || frontierTopEth || 0);
        const theme = getActiveTheme();
        foremanState = 'cheer';
        if (winVal >= 0.015 && hero.grounded) {
          hero.targetX = null;
          hero.facing = -1;
          hero.vx = -235;
          foremanSlideTimer = 0.68;
          hero.triggerForemanWave('★ BIG BLOCK!', theme.gold, 1.4);
        } else {
          hero.facing = 1;
          hero.triggerHop(0.46, null, null);
          hero.triggerForemanWave('CHAIN ✓', theme.verdigris, 1.25);
        }
      }
    }

    const cg = world.chainGeometry;
    const hy = world.spine.haulerY || height - 20;
    const [readyX0, readyX1] = getCrewReadyXs();
    const braceX0 = (cg.nextSlotRightX || readyX0) + (world.isMobile ? 8 : 10);
    const braceX1 = braceX0 + (world.isMobile ? 12 : 16);
    const slotPitch = cg.slotPitch || 80;

    if (t < 9.4) {
      crewState = 'ready';
      chainShiftProgress = 0;
      world.chainShiftPx = 0;
      haulerPenguins[0].x = readyX0;
      haulerPenguins[1].x = readyX1;
      haulerPenguins[0].y = hy;
      haulerPenguins[1].y = hy;
      haulerPenguins[0].vx = 0;
      haulerPenguins[1].vx = 0;
      haulerPenguins[0].facing = -1;
      haulerPenguins[1].facing = -1;
      haulerPenguins[0].heaveEffort = 0;
      haulerPenguins[1].heaveEffort = 0;
      haulerPenguins[0].grounded = true;
      haulerPenguins[1].grounded = true;
    } else if (t < 10.2) {
      // Crew stages right up against the right edge of the NEXT slot, braced to push!
      crewState = 'staging';
      chainShiftProgress = 0;
      world.chainShiftPx = 0;
      const u = clamp((t - 9.4) / 0.8, 0, 1);
      const e = easeInOutCubic(u);
      const nx0 = lerp(readyX0, braceX0, e);
      const nx1 = lerp(readyX1, braceX1, e);
      haulerPenguins[0].vx = (nx0 - haulerPenguins[0].x) / Math.max(0.008, dt);
      haulerPenguins[1].vx = (nx1 - haulerPenguins[1].x) / Math.max(0.008, dt);
      haulerPenguins[0].x = nx0;
      haulerPenguins[1].x = nx1;
      haulerPenguins[0].y = hy;
      haulerPenguins[1].y = hy;
      haulerPenguins[0].facing = -1;
      haulerPenguins[1].facing = -1;
      haulerPenguins[0].heaveEffort = u > 0.7 ? 0.35 : 0;
      haulerPenguins[1].heaveEffort = u > 0.7 ? 0.35 : 0;
      haulerPenguins[0].grounded = true;
      haulerPenguins[1].grounded = true;
    } else if (t < 11.2) {
      // 1:1 PIXEL-LOCKED CHAIN HEAVE! Both Crew Penguins press directly against the block and push it left by exact shiftOffset!
      crewState = 'heaving';
      const pushT = clamp((t - 10.2) / 1.0, 0, 1);
      const easedPush = easeInOutCubic(pushT);
      chainShiftProgress = easedPush;
      const shiftPx = easedPush * slotPitch;
      world.chainShiftPx = shiftPx;

      const nx0 = braceX0 - shiftPx;
      const nx1 = braceX1 - shiftPx;
      haulerPenguins[0].vx = (nx0 - haulerPenguins[0].x) / Math.max(0.008, dt);
      haulerPenguins[1].vx = (nx1 - haulerPenguins[1].x) / Math.max(0.008, dt);
      haulerPenguins[0].x = nx0;
      haulerPenguins[1].x = nx1;
      haulerPenguins[0].y = hy;
      haulerPenguins[1].y = hy;
      haulerPenguins[0].facing = -1;
      haulerPenguins[1].facing = -1;
      haulerPenguins[0].heaveEffort = 1.0;
      haulerPenguins[1].heaveEffort = 1.0;
      haulerPenguins[0].grounded = true;
      haulerPenguins[1].grounded = true;

      // Rapid ochre footstep dust sparks kicking behind pushing crew!
      if (Math.random() < dt * 16) {
        const theme = getActiveTheme();
        world.spawnDust(haulerPenguins[0].x + 8, hy, 32, 1, theme.ochre);
        world.spawnDust(haulerPenguins[1].x + 8, hy, 28, 1, theme.umber);
      }
    } else {
      // Exact seamless commit at 11.2s (ZERO pixel jump!) + Celebration hop + Calm reset!
      if (!chainCommitted) {
        chainCommitted = true;
        upsertSealedBlock(cycleWinBlock);
        world.chainLandingBlock = null;
        world.chainShiftPx = 0;
        haulerPenguins[0].triggerChirp(world, null, getActiveTheme().gold);
        haulerPenguins[1].triggerChirp(world, null, getActiveTheme().ochre);
      }
      chainShiftProgress = 1;
      world.chainShiftPx = 0;

      const pushedEndX0 = braceX0 - slotPitch;
      const pushedEndX1 = braceX1 - slotPitch;
      const celebEndT = crewBackflipThisCycle ? 11.62 : 11.48;
      if (t < celebEndT) {
        crewState = 'celebrating';
        const hopU = clamp((t - 11.2) / (celebEndT - 11.2), 0, 1);
        const hopH = crewBackflipThisCycle ? (world.isMobile ? 22 : 32) : 14;
        const hopY = hy - Math.sin(hopU * Math.PI) * hopH;
        haulerPenguins[0].x = pushedEndX0;
        haulerPenguins[1].x = pushedEndX1;
        haulerPenguins[0].y = hopY;
        haulerPenguins[1].y = hopY;
        haulerPenguins[0].vx = 0;
        haulerPenguins[1].vx = 0;
        haulerPenguins[0].grounded = false;
        haulerPenguins[1].grounded = false;
        haulerPenguins[0].heaveEffort = 0;
        haulerPenguins[1].heaveEffort = 0;
        if (crewBackflipThisCycle) {
          const flipU = clamp(hopU / 0.92, 0, 1);
          haulerPenguins[0].setKinematicFlip(flipU, -1);
          haulerPenguins[1].setKinematicFlip(flipU, -1);
        } else {
          haulerPenguins[0].clearFlip();
          haulerPenguins[1].clearFlip();
        }
      } else {
        if (crewState === 'celebrating' && crewBackflipThisCycle) {
          haulerPenguins[0].finishFlipLanding(0.92, world);
          haulerPenguins[1].finishFlipLanding(0.92, world);
        }
        crewState = 'resetting';
        const resetU = clamp((t - celebEndT) / (12.0 - celebEndT), 0, 1);
        const e = easeInOutCubic(resetU);
        const nx0 = lerp(pushedEndX0, readyX0, e);
        const nx1 = lerp(pushedEndX1, readyX1, e);
        haulerPenguins[0].vx = (nx0 - haulerPenguins[0].x) / Math.max(0.008, dt);
        haulerPenguins[1].vx = (nx1 - haulerPenguins[1].x) / Math.max(0.008, dt);
        haulerPenguins[0].x = nx0;
        haulerPenguins[1].x = nx1;
        haulerPenguins[0].y = hy;
        haulerPenguins[1].y = hy;
        haulerPenguins[0].facing = resetU < 0.92 ? 1 : -1;
        haulerPenguins[1].facing = resetU < 0.92 ? 1 : -1;
        haulerPenguins[0].grounded = true;
        haulerPenguins[1].grounded = true;
        haulerPenguins[0].heaveEffort = 0;
        haulerPenguins[1].heaveEffort = 0;
      }
    }

    const replayState = {
      slot: activeAuction.slot || liveSlot,
      liveSlot,
      phase,
      stage,
      beatName,
      elapsedSec: t,
      slotElapsedSec: t,
      progress01,
      slotProgress: progress01,
      phaseMs,
      winnerRevealed,
      topBidEth: stage === 'bidding' ? frontierTopEth : Math.max(frontierTopEth, winningBidEth),
      leader: stage === 'bidding' ? frontierLeader : (winningBuilder || frontierLeader),
      leaderColorIdx: getBuilderColorIndex(stage === 'bidding' ? frontierLeader : (winningBuilder || frontierLeader)),
      activeBids,
      winningBuilder,
      winningBidEth,
      revealMs,
      totalBids: activeAuction.totalBids || 0,
      shortfall: activeAuction.shortfall || null,
      activeBlockTxCounts: activeCycleBlock?.txTypeCounts || activeAuction.txTypeCounts || null,
    };

    world.replay = replayState;
    if (callbacks.onReplayTick) {
      callbacks.onReplayTick(replayState);
    }
  }

  // --- MEMPOOL TX PENGUIN AUTONOMY & HERO BUMP ---
  function updateTxPenguins(dt, time) {
    if (cycleTxSourceActive) {
      // Pace the exact block's real curated transactions smoothly across Beats 1-2 (0.0s -> 6.8s)!
      if (replayElapsedSec < 6.8 && cycleTxQueue.length > 0) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTxPenguin(cycleTxQueue.shift());
          spawnTimer = cycleTxInterval;
        }
      }
    } else if (txSpawnQueue.length > 0) {
      // Fallback to raw pending tx stream ONLY when current block has no curatedTxs
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTxPenguin(txSpawnQueue.shift());
        spawnTimer = world.isMobile ? (0.34 + Math.random() * 0.18) : (0.26 + Math.random() * 0.14);
      }
    }

    const quarryRight = world.isMobile ? width : world.splitX;

    for (let i = txPenguins.length - 1; i >= 0; i--) {
      const p = txPenguins[i];
      p.enableWashLag = true;
      p.dimmed = Boolean(txTypeFilter && p.txKind !== txTypeFilter);
      p.spotlighted = Boolean(txTypeFilter && p.txKind === txTypeFilter);
      p.hovered = world.hoveredEntity?.kind === 'tx' && world.hoveredEntity.actor === p;
      p.updateAutonomous(dt, time, world, null);

      if (p.state === 'entering') {
        if (p.x > quarryRight - 22) {
          p.fadeAlpha = clamp((quarryRight + 12 - p.x) / 34, 0.08, 1);
        } else if (p.x < 18) {
          p.fadeAlpha = clamp((p.x + 20) / 36, 0.08, 1);
        } else {
          p.fadeAlpha = 1;
        }
      }

      // Playful bump when Hero Penguin runs into a passing Mempool Penguin (rare ~22% backflip!)
      if (
        Math.abs(hero.x - p.x) < 30 &&
        Math.abs(hero.y - p.y) < 38 &&
        Math.abs(hero.vx) > 65 &&
        p.grounded
      ) {
        const doFlip = Math.random() < 0.22;
        p.vx += Math.sign(hero.vx) * 65;
        p.triggerHop(doFlip ? 0.76 : 0.55, world, null, doFlip ? -1 : null);
      }

      // Beat 1: Enter -> pass beneath Builder Mound -> hop & toss physical colored ore arc (rare ~8% flip!)
      if (p.state === 'entering' && p.targetX !== null && Math.abs(p.x - p.targetX) < 20) {
        p.state = 'delivering';
        p.oreDelivered = true;
        p.carryingOre = false;
        const doFlip = Math.random() < 0.08;
        p.lingerTimer = (doFlip ? 0.54 : 0.46) + Math.random() * 0.42;
        p.triggerHop(doFlip ? 0.78 : 0.54, null, null, doFlip ? (Math.random() < 0.7 ? 1 : -1) : null);
        // Causal link: world.onOreImpact will swing the exact Builder Penguin's pickaxe on arrival!
        world.spawnOreArc(p.x + p.facing * 12, p.y - 34 * p.scale, p.targetMoundIdx, p.txKind);
      } else if (p.state === 'delivering') {
        p.lingerTimer -= dt;
        if (p.lingerTimer <= 0) {
          p.state = 'exiting';
          const exitRight = Math.random() < 0.62;
          p.targetX = exitRight ? quarryRight + 36 : -40;
          p.cruiseSpeed *= 1.1;
        }
      } else if (p.state === 'exiting') {
        if (p.x > quarryRight - 26) {
          p.fadeAlpha = clamp((quarryRight + 12 - p.x) / 38, 0, 1);
        } else if (p.x < 22) {
          p.fadeAlpha = clamp((p.x + 22) / 38, 0, 1);
        }
        if (p.x < -30 || p.x > quarryRight + 18 || p.fadeAlpha <= 0.02) {
          txPenguins.splice(i, 1);
        }
      }
    }
  }

  // --- AUTONOMOUS QUARRY FOREMAN / AUCTIONEER AI ---
  function updateForemanAI(dt) {
    if (manualControlTimer > 0) manualControlTimer = Math.max(0, manualControlTimer - dt);
    if (foremanAlertCooldown > 0) foremanAlertCooldown = Math.max(0, foremanAlertCooldown - dt);
    if (foremanSlideTimer > 0) foremanSlideTimer = Math.max(0, foremanSlideTimer - dt);

    if (manualControlTimer > 0) {
      foremanState = 'manual';
      return;
    }

    const qRight = world.isMobile ? width : world.splitX;
    const minX = 40;
    const maxX = Math.max(minX + 60, qRight - 40);
    const stage = world.replay?.stage || 'bidding';

    // Beats 1-2: Active traffic directing & leader-mound patrol!
    if (stage === 'bidding') {
      // 1. Live forensic traffic alerts for nearby Poison / Whale / Blob penguins (rate-limited ~4s)
      if (foremanAlertCooldown <= 0) {
        let poisonNear = null;
        let specialNear = null;
        for (const p of txPenguins) {
          if (p.fadeAlpha < 0.5) continue;
          const dist = Math.abs(p.x - hero.x);
          if (dist < 175) {
            if (p.txKind === 'poison' && (!poisonNear || dist < Math.abs(poisonNear.x - hero.x))) {
              poisonNear = p;
            } else if ((p.txKind === 'whale' || p.txKind === 'blob') && (!specialNear || dist < Math.abs(specialNear.x - hero.x))) {
              specialNear = p;
            }
          }
        }

        const alertTarget = poisonNear || specialNear;
        if (alertTarget) {
          const theme = getActiveTheme();
          hero.facing = alertTarget.x >= hero.x ? 1 : -1;
          hero.triggerHop(0.46, null, null);
          if (alertTarget.txKind === 'poison') {
            hero.triggerForemanWave('☠ SPOOF!', theme.vermilion, 1.4);
          } else if (alertTarget.txKind === 'whale') {
            hero.triggerForemanWave('★ WHALE!', getTxKindStyle('whale').color, 1.35);
          } else {
            hero.triggerForemanWave('◆ BLOB!', getTxKindStyle('blob').color, 1.35);
          }
          foremanState = 'alert';
          foremanAlertCooldown = 4.0;
          foremanPatrolTimer = 1.4;
          return;
        }
      }

      // 2. Purposeful patrol between notable mempool penguins & the currently leading Builder Mound!
      foremanPatrolTimer -= dt;
      if (foremanPatrolTimer <= 0 || hero.targetX === null) {
        foremanPatrolTimer = 1.8 + Math.random() * 0.9;
        foremanPatrolFlip++;

        let targetX = null;
        let nextState = 'patrol';

        // Alternate between directing notable traffic and inspecting beneath the leading Builder Mound
        if (foremanPatrolFlip % 2 === 0) {
          const notable = txPenguins
            .filter((p) => p.fadeAlpha > 0.6 && ['poison', 'whale', 'blob', 'mev', 'exchange', 'swap'].includes(p.txKind))
            .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))[0];
          if (notable) {
            targetX = clamp(notable.x + (notable.x < hero.x ? 34 : -34), minX, maxX);
            nextState = 'patrol';
          }
        }

        if (targetX === null) {
          const leaderMound =
            world.builderMounds.find((m) => m.isLeader) ||
            world.builderMounds[foremanPatrolFlip % Math.max(1, world.builderMounds.length)];
          if (leaderMound) {
            targetX = clamp(leaderMound.x, minX, maxX);
            nextState = leaderMound.isLeader ? 'lead' : 'patrol';
          }
        }

        if (targetX !== null) {
          hero.targetX = targetX;
          if (hero.foremanCalloutTimer <= 0) {
            foremanState = nextState;
          }
        }
      }
    } else if (stage === 'verdict' && foremanState !== 'sold') {
      foremanState = 'sold';
      hero.targetX = clamp(qRight - (world.isMobile ? 48 : 66), minX, maxX);
    }
  }

  // --- MAIN 60FPS ANIMATION LOOP ---
  let rafId = 0;
  let lastTs = 0;
  let elapsedTime = 0;
  let destroyed = false;
  let avgWorkMs = 0;
  let smoothedFps = 60;

  function processPendingPointerMove() {
    if (!pendingPointerMove) return;
    const ev = pendingPointerMove;
    pendingPointerMove = null;

    const pt = {
      x: ev.clientX - canvasRect.left,
      y: ev.clientY - canvasRect.top,
    };
    world.pointer = { x: pt.x, y: pt.y, inside: true };

    const hit = world.pickEntity(pt.x, pt.y, txPenguins, builderPenguins, 6);
    world.hoveredEntity = hit;
    const overHero = !hit && hero.hitTest(pt.x, pt.y, 10);
    const nextCursor = hit || overHero ? 'pointer' : 'default';
    if (canvas.style.cursor !== nextCursor) {
      canvas.style.cursor = nextCursor;
    }

    if (callbacks.onHoverEntity) {
      callbacks.onHoverEntity(hit, hit ? { x: ev.clientX, y: ev.clientY } : null);
    }
  }

  function frame(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);

    const workStart = performance.now();
    if (!lastTs) lastTs = ts;
    const rawDt = Math.max(0.001, (ts - lastTs) / 1000);
    const dt = Math.min(0.05, rawDt);
    lastTs = ts;
    elapsedTime += dt;
    if (rawDt > 0.002 && rawDt < 0.25) {
      const instFps = 1 / rawDt;
      smoothedFps = smoothedFps * 0.9 + instFps * 0.1;
    }

    // 0. Coalesced pointer hover hit-testing (at most once per rAF frame)
    processPendingPointerMove();

    // 1. Update 5-Beat Synchronous Foundry, Foreman AI, World Springs, and All Penguins
    updateSynchronousBeats(dt);
    updateForemanAI(dt);
    world.update(dt, elapsedTime);

    if (touchSlideTimer > 0) touchSlideTimer = Math.max(0, touchSlideTimer - dt);
    if (touchGlideTimer > 0) touchGlideTimer = Math.max(0, touchGlideTimer - dt);

    hero.enableWashLag = true;
    const isSlidingAuto = foremanSlideTimer > 0;
    const effectiveInput = (touchSlideTimer > 0 || touchGlideTimer > 0 || isSlidingAuto)
      ? {
          ...input,
          down: input.down || touchSlideTimer > 0 || isSlidingAuto,
          jumpHeld: input.jumpHeld || touchGlideTimer > 0,
        }
      : input;
    hero.updateHero(dt, elapsedTime, effectiveInput, world, audio);
    input.downJustPressed = false;

    for (const bp of builderPenguins) {
      bp.enableWashLag = true;
      bp.updateAutonomous(dt, elapsedTime, world, null);
    }

    proposerPenguin.enableWashLag = true;
    proposerPenguin.updateAutonomous(dt, elapsedTime, world, null);
    for (const hp of haulerPenguins) {
      hp.enableWashLag = true;
      hp.updateAutonomous(dt, elapsedTime, world, null);
    }

    updateTxPenguins(dt, elapsedTime);

    // 2. Render Frame at DPR
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Back mural, reeds, builder mounds, candidate blocks, 3-stage synchronous PBS foundry
    world.drawBack(ctx, paperPattern, elapsedTime, dpr);

    // Builder penguins perched on their quarry mounds
    for (const bp of builderPenguins) {
      bp.draw(ctx, elapsedTime);
    }

    // Crew penguins on 02 PROPOSER SEAL & 03 ETHEREUM CHAIN
    proposerPenguin.draw(ctx, elapsedTime);
    for (const hp of haulerPenguins) {
      hp.draw(ctx, elapsedTime);
    }

    // Mempool tx penguins + Hero Penguin + Floating Taxonomy Labels clipped cleanly to Quarry Zone
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, world.isMobile ? width : world.splitX, world.isMobile ? world.splitY : height);
    ctx.clip();
    for (const p of txPenguins) {
      p.draw(ctx, elapsedTime);
    }
    hero.draw(ctx, elapsedTime);

    // Always-on collision-guarded floating archival taxonomy micro-tags
    const usedLabelRects = [];
    const isSparse = txPenguins.length <= 7;
    const priorityOf = (p) => {
      if (p.hovered) return 100;
      if (p.spotlighted) return 90;
      if (p.txKind === 'poison') return 80;
      if (p.txKind === 'whale' || p.txKind === 'blob') return 70;
      if (p.txKind === 'approval' || p.txKind === 'exchange' || p.txKind === 'mev') return 60;
      if (p.txKind === 'swap' || p.txKind === 'token' || p.txKind === 'deploy') return 50;
      return 10;
    };
    const labelOrder = [...txPenguins].sort((a, b) => priorityOf(b) - priorityOf(a));
    for (const p of labelOrder) {
      p.drawTxLabel(ctx, elapsedTime, usedLabelRects, {
        showLabels: true,
        isSparse,
        maxX: world.isMobile ? world.width : world.splitX,
      });
    }
    // Transient clamped Foreman / Auctioneer callout pill cleanly on top
    hero.drawForemanCallout(ctx, world.isMobile ? world.width : world.splitX);
    ctx.restore();

    // Foreground FX: flying ore arcs, bid envelopes, delivering block, chute block, bursts, dust
    world.drawFront(ctx, elapsedTime);

    ctx.restore();

    const workMs = performance.now() - workStart;
    avgWorkMs = avgWorkMs ? avgWorkMs * 0.9 + workMs * 0.1 : workMs;
  }

  rafId = requestAnimationFrame(frame);

  // --- KEYBOARD & POINTER/TOUCH INPUT HANDLERS ---
  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function onKeyDown(e) {
    if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') {
      input.left = true;
      manualControlTimer = 4.5;
      foremanState = 'manual';
      foremanSlideTimer = 0;
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      input.right = true;
      manualControlTimer = 4.5;
      foremanState = 'manual';
      foremanSlideTimer = 0;
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      if (!input.down) input.downJustPressed = true;
      input.down = true;
      manualControlTimer = 4.5;
      foremanState = 'manual';
    } else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      e.preventDefault();
      if (!input.jumpHeld) hero.requestJump();
      input.jumpHeld = true;
      manualControlTimer = 4.5;
      foremanState = 'manual';
      foremanSlideTimer = 0;
    } else if (code === 'KeyE') {
      manualControlTimer = 4.5;
      foremanState = 'manual';
      triggerHeroChirp();
    }
  }

  function onKeyUp(e) {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') input.left = false;
    else if (code === 'ArrowRight' || code === 'KeyD') input.right = false;
    else if (code === 'ArrowDown' || code === 'KeyS') input.down = false;
    else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') input.jumpHeld = false;
  }

  function getCanvasCoords(e) {
    return { x: e.clientX - canvasRect.left, y: e.clientY - canvasRect.top };
  }

  function onPointerMove(e) {
    if (e.pointerType === 'touch') {
      pendingPointerMove = null;
      if (world.hoveredEntity) {
        world.hoveredEntity = null;
        if (callbacks.onHoverEntity) callbacks.onHoverEntity(null, null);
      }
      return;
    }
    // Coalesce high-frequency mouse/trackpad pointermove events to 1 hit-test per rAF frame
    pendingPointerMove = {
      clientX: e.clientX,
      clientY: e.clientY,
      pointerType: e.pointerType,
    };
  }

  function onPointerLeave() {
    pendingPointerMove = null;
    world.pointer.inside = false;
    world.hoveredEntity = null;
    canvas.style.cursor = 'default';
    if (callbacks.onHoverEntity) callbacks.onHoverEntity(null, null);
  }

  function handleQuarryTapOrClick(pt, isTouch) {
    const hitPad = isTouch ? 14 : 6;
    const quarryRight = world.isMobile ? width : world.splitX;
    const quarryBottom = world.isMobile ? world.splitY : world.groundY;

    if (placeMoundMode && pt.x < quarryRight - 20 && pt.y > world.topSafe && pt.y < quarryBottom - 20) {
      world.addPlatform(nextPlaceKind, pt.x, pt.y);
      nextPlaceKind = nextPlaceKind === 'mound' ? 'bowl' : 'mound';
      audio.placeObject();
      return;
    }

    // 1. Entity inspection (Sealed Block, Relay Auction Row, Mempool Tx Penguin, Builder Mound)
    const hit = world.pickEntity(pt.x, pt.y, txPenguins, builderPenguins, hitPad);
    if (hit) {
      world.selectedEntity = hit;
      if (hit.kind === 'builder' && Number.isFinite(hit.moundIndex) && hit.moundIndex >= 0) {
        const bp = builderPenguins[hit.moundIndex];
        if (bp) bp.triggerChirp(world, audio, getBuilderColor(hit.colorIdx));
      } else if (hit.kind === 'tx' && hit.actor) {
        hit.actor.triggerChirp(world, audio);
      }
      if (callbacks.onSelectEntity) callbacks.onSelectEntity(hit);
      return;
    }

    // 2. Petting / tapping Foreman Penguin chirps + waves paddle (+ rare ~30% happy backflip!)
    if (hero.hitTest(pt.x, pt.y, isTouch ? 18 : 14)) {
      triggerHeroChirp();
      if (hero.grounded && Math.random() < 0.30) hero.triggerHop(0.86, world, audio, -1);
      hero.triggerForemanWave('PEEP!', getActiveTheme().ochre, 1.15);
      const nearby = [];
      for (const p of txPenguins) {
        const dist = Math.hypot(p.x - hero.x, p.y - hero.y);
        if (dist < 160) {
          const doFlip = Math.random() < 0.12;
          p.triggerHop(doFlip ? 0.78 : 0.45, null, null, doFlip ? -1 : null);
          nearby.push({ p, dist });
        }
      }
      nearby.sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < Math.min(2, nearby.length); i++) {
        nearby[i].p.triggerChirp(world, null);
      }
      return;
    }

    // 3. Tap/click open quarry floor/sky -> immediately yield to manual walk (and hop if high tap)!
    if (pt.x < quarryRight - 12 && pt.y > world.topSafe && pt.y <= quarryBottom + 12) {
      manualControlTimer = 4.5;
      foremanState = 'manual';
      foremanSlideTimer = 0;
      hero.targetX = clamp(pt.x, 30, quarryRight - 30);
      if (pt.y < hero.y - (world.isMobile ? 64 : 95)) {
        hero.requestJump();
      }
    }
  }

  function onPointerDown(e) {
    if (e.pointerType === 'touch') {
      const pt = getCanvasCoords(e);
      if (callbacks.onHoverEntity) callbacks.onHoverEntity(null, null);
      touchGesture = {
        pointerId: e.pointerId,
        downX: pt.x,
        downY: pt.y,
        downTime: performance.now(),
      };
      return;
    }
    if (e.button !== 0) return;
    handleQuarryTapOrClick(getCanvasCoords(e), false);
  }

  function onPointerUp(e) {
    if (e.pointerType !== 'touch' || !touchGesture || e.pointerId !== touchGesture.pointerId) return;
    const pt = getCanvasCoords(e);
    const dx = pt.x - touchGesture.downX;
    const dy = pt.y - touchGesture.downY;
    const dist = Math.hypot(dx, dy);
    const elapsed = performance.now() - touchGesture.downTime;
    touchGesture = null;

    if (dy < -36 && Math.abs(dy) > Math.abs(dx) * 1.15) {
      manualControlTimer = 4.5;
      foremanState = 'manual';
      foremanSlideTimer = 0;
      hero.requestJump();
      touchGlideTimer = 0.48;
      return;
    }
    if (dy > 36 && Math.abs(dy) > Math.abs(dx) * 1.15) {
      manualControlTimer = 4.5;
      foremanState = 'manual';
      input.downJustPressed = true;
      touchSlideTimer = 0.58;
      if (Math.abs(hero.vx) < 90) hero.vx = hero.facing * 235;
      return;
    }
    if (elapsed < 260 && dist < 14) {
      handleQuarryTapOrClick(pt, true);
    }
  }

  function onPointerCancel(e) {
    if (touchGesture && e.pointerId === touchGesture.pointerId) {
      touchGesture = null;
    }
  }

  function onOrientationChange() {
    setTimeout(resize, 120);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('scroll', refreshCanvasRect, { passive: true });
  window.addEventListener('orientationchange', onOrientationChange);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);

  // --- PUBLIC API ---
  function triggerHeroChirp() {
    hero.triggerChirp(world, audio);
    if (callbacks.onChirp) callbacks.onChirp();
  }

  const api = {
    setBootstrap(data) {
      if (!data || typeof data !== 'object') return;
      if (Number.isFinite(Number(data.genesisSec))) genesisSec = Number(data.genesisSec);
      if (Number.isFinite(Number(data.slotDurationSec))) slotDurationSec = Number(data.slotDurationSec);
      if (Number.isFinite(Number(data.ethUsd))) world.stats.ethUsd = Number(data.ethUsd);
      if (data.stats) {
        if (Number.isFinite(Number(data.stats.tps))) world.stats.tps = Number(data.stats.tps);
        if (Number.isFinite(Number(data.stats.baseFeeGwei))) world.stats.baseFeeGwei = Number(data.stats.baseFeeGwei);
      }
      if (Array.isArray(data.recentBlocks)) {
        const sorted = [...data.recentBlocks].sort(
          (a, b) => Number(a.blockNumber || a.slot || 0) - Number(b.blockNumber || b.slot || 0)
        );
        for (const blk of sorted) upsertSealedBlock(blk);
      }
      if (data.currentAuction) {
        const curNum = Number(data.currentAuction?.delivered?.blockNumber || 0);
        const matchedBlock = curNum > 0 && Array.isArray(data.recentBlocks)
          ? data.recentBlocks.find((b) => Number(b.blockNumber) === curNum) || null
          : null;
        activateAuction(data.currentAuction, matchedBlock, true);
      }
      // Fallback seed from recentTxs ONLY if active auction didn't provide curated blockTxs
      if (!cycleTxSourceActive && Array.isArray(data.recentTxs) && data.recentTxs.length > 0) {
        const initial = data.recentTxs.slice(0, world.isMobile ? 7 : 10);
        initial.forEach((tx, idx) => {
          spawnTxPenguin(tx, {
            midStride: true,
            silent: true,
            forceLane: idx % 2 === 0 ? 'upper' : 'ground',
          });
        });
      }
    },

    pushTxBatch(txs) {
      if (!Array.isArray(txs) || txs.length === 0) return;
      const nowMs = Date.now();
      for (const tx of txs) {
        recentTxArrivalMs.push(nowMs);
        // Only feed raw pending txs into meadow when no curated full-block stream is active!
        if (!cycleTxSourceActive) {
          txSpawnQueue.push(tx);
          if (txSpawnQueue.length > 18) txSpawnQueue.shift();
        }
      }
      const cutoff = nowMs - 10000;
      while (recentTxArrivalMs.length > 0 && recentTxArrivalMs[0] < cutoff) {
        recentTxArrivalMs.shift();
      }
      if (world.stats.tps <= 0.1 || recentTxArrivalMs.length > 0) {
        const streamRate = recentTxArrivalMs.length / 10;
        if (streamRate > world.stats.tps * 0.25) {
          world.stats.tps = Math.max(streamRate, world.stats.tps * 0.85 + streamRate * 0.15);
        }
      }
    },

    pushNewBlock(block) {
      if (!block) return;
      if (Number.isFinite(Number(block.baseFeeGwei))) {
        world.stats.baseFeeGwei = Number(block.baseFeeGwei);
      }
      if (block.statsOnly) return;

      const blkNum = Number(block.blockNumber ?? block.number ?? 0);
      if (blkNum <= 0) return;

      // Never pop an unsettled block onto 03 ETHEREUM CHAIN out-of-order!
      // Only enrich metadata if this block is ALREADY on the chain or in the active/queued cycle.
      if (world.chainLandingBlock?.block?.blockNumber === blkNum) {
        Object.assign(world.chainLandingBlock.block, block);
      }
      if (activeCycleBlock && Number(activeCycleBlock.blockNumber) === blkNum) {
        Object.assign(activeCycleBlock, block);
      }
      if (queuedBlock && Number(queuedBlock.blockNumber) === blkNum) {
        Object.assign(queuedBlock, block);
      }
      const existingSealed = world.sealedBlocks.find((b) => Number(b.blockNumber) === blkNum);
      if (existingSealed) {
        upsertSealedBlock(block);
      }
    },

    pushAuction(auction, block = null) {
      if (!auction) return;
      const norm = normalizeAuction(auction);
      if (!norm) return;

      // If tab is backgrounded (rAF paused), still emit the settled block chime cleanly
      if (typeof document !== 'undefined' && document.hidden && block) {
        audio.blockSealed(Number(block.valueEth ?? norm.delivered?.valueEth) || 0.01, block.blockNumber ?? norm.slot ?? null);
      }

      // Never upsert the new block ahead of Beat 5 Crew Heave — it enters 03 ETHEREUM CHAIN strictly via Beat 4 Stamp -> Beat 5 Chute & Heave!
      if (!activeAuction) {
        activateAuction(norm, block, false);
      } else if (norm.slot !== activeAuction.slot) {
        // Queue new live slot while current 12s foundry cycle is underway so every slot finishes unbroken
        if (replayElapsedSec >= 0.8 && replayElapsedSec < 11.8) {
          queuedAuction = norm;
          queuedBlock = block;
        } else {
          activateAuction(norm, block, false);
        }
      } else {
        activeAuction = norm;
        world.auctionSeries = norm.builders;
        world.auctionDelivered = norm.delivered;
        world.auctionShortfall = norm.shortfall;
        if (block) {
          activeCycleBlock = { ...(activeCycleBlock || {}), ...block };
          if (!cycleTxSourceActive && Array.isArray(block.curatedTxs) && block.curatedTxs.length > 0) {
            loadCycleTxQueue(norm, activeCycleBlock, replayElapsedSec);
          }
        }
      }
    },

    setTheme(name) {
      setActiveTheme(name);
      paperPattern = createPaperPattern(ctx, getActiveThemeName());
      world.invalidateBackdrop();
      syncBuilderPenguinsToMounds();
    },

    setWashLag() {
      return true; // Always authentic wash lag enabled
    },

    setShowTxLabels() {
      return true; // Always crisp floating taxonomy labels enabled
    },

    setSoloBuilder(name) {
      soloBuilder = name || null;
      world.soloBuilder = soloBuilder;
    },

    setTxTypeFilter(kind) {
      txTypeFilter = kind ? normalizeTxKind(kind) : null;
      for (const p of txPenguins) {
        p.dimmed = Boolean(txTypeFilter && p.txKind !== txTypeFilter);
        p.spotlighted = Boolean(txTypeFilter && p.txKind === txTypeFilter);
      }
      return txTypeFilter;
    },

    togglePlaceMoundMode(forceBool) {
      placeMoundMode = typeof forceBool === 'boolean' ? forceBool : !placeMoundMode;
      world.placeMoundMode = placeMoundMode;
      if (!placeMoundMode) canvas.style.cursor = 'default';
      return placeMoundMode;
    },

    triggerHeroChirp,

    getAudio() {
      return audio;
    },

    getDebugState() {
      return {
        theme: getActiveThemeName(),
        isMobile: world.isMobile,
        width,
        height,
        topSafe: world.topSafe,
        bottomSafe: world.bottomSafe,
        splitX: world.splitX,
        splitY: world.splitY,
        groundY: world.groundY,
        midTrailY: world.midTrailY,
        spine: world.spine,
        chainGeometry: world.chainGeometry,
        // Synchronous 5-beat & Foreman AI telemetry for QA verification
        beatName,
        proposerState,
        crewState,
        foremanState,
        foremanCallout: hero.foremanCallout || null,
        foremanX: Math.round(hero.x),
        heroFlipActive: hero.flipActive,
        heroFlipAngleDeg: Math.round((hero.flipAngle * 180) / Math.PI),
        flippingTxCount: txPenguins.filter((p) => p.flipActive).length,
        chainShiftProgress: Number(chainShiftProgress.toFixed(3)),
        hasDeliveringBlock: Boolean(world.deliveringBlock),
        hasAnvilBlock: Boolean(world.anvilBlock),
        hasChuteBlock: Boolean(world.chuteBlock),
        hasChainLandingBlock: Boolean(world.chainLandingBlock),
        txPenguinCount: txPenguins.length,
        cycleTxSourceActive,
        cycleTxRemaining: cycleTxQueue.length,
        activeBlockTxCounts: activeCycleBlock?.txTypeCounts || activeAuction?.txTypeCounts || null,
        txPenguins: txPenguins.slice(0, 8).map((p) => ({
          x: Math.round(p.x),
          y: Math.round(p.y),
          lane: p.lane,
          kind: p.txKind,
          state: p.state,
        })),
        builderMounds: world.builderMounds.map((m) => ({
          builder: m.builderName,
          x: Math.round(m.x),
          y: Math.round(m.y),
          bidEth: m.bidEth,
          isLeader: m.isLeader,
        })),
        relayRowHitBoxes: world.relayRowHitBoxes.map((r) => ({
          x: Math.round(r.x),
          y: Math.round(r.y),
          w: Math.round(r.w),
          h: Math.round(r.h),
          builder: r.builder,
          bidEth: r.bidEth,
        })),
        blockHitBoxes: world.blockHitBoxes.map((b) => ({
          x: Math.round(b.x),
          y: Math.round(b.y),
          w: Math.round(b.w),
          h: Math.round(b.h),
          blockNumber: b.block?.blockNumber,
          builder: b.block?.builder,
          valueEth: b.block?.valueEth,
        })),
        sealedBlockCount: world.sealedBlocks.length,
        replay: world.replay,
        soloBuilder,
        txTypeFilter,
        bidEnvelopeCount: world.bidEnvelopes.length,
        audioEnabled: audio.isEnabled(),
        blockSoundEnabled: audio.isBlockSoundEnabled(),
        avgWorkMs: Number(avgWorkMs.toFixed(2)),
        fps: Math.round(smoothedFps),
      };
    },

    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', refreshCanvasRect);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
    },
  };

  window.__MEMPOOL_STAGE__ = api;
  return api;
}
