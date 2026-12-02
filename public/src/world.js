// Unified 3-Stage Synchronous Penguin Foundry & Ethereum PBS World for mempool.fm.
// - Desktop (>= 860px): Left 58% Quarry Meadow (3 Builder Mounds + Mempool Penguins + Hero) | Right 42% 3-Stage Synchronous PBS Foundry
// - Mobile  (<  860px): Top 43% Quarry Meadow | Horizontal Diamond Divider | Bottom 57% 3-Stage Synchronous PBS Foundry
// Stages:
//   01 RELAY AUCTION (Integrated Live Tufte x Bayer-Dithered Bid Race Curve + 3 Competing Builder Bars)
//   02 PROPOSER SEAL (Proposer Stamp Penguin + Seal Anvil + Physical Block Delivery & Nudge)
//   03 ETHEREUM CHAIN (Chute Drop + 1:1 Pixel-Locked Crew Penguin Heave + Sealed Block Stack)

import {
  getActiveTheme,
  getActiveThemeName,
  getBuilderColor,
  getTxKindStyle,
  formatBuilderLabel,
  formatBuilderMonogram,
} from './themes.js';
import {
  hash1D,
  drawInkPath,
  drawWashShape,
  drawStippledSunburst,
  drawDitherRect,
  drawCircuitRail,
  drawStenciledTag,
} from './ink.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function formatEthShort(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n) || n <= 0) return '0.000 Ξ';
  if (n >= 10) return `${n.toFixed(2)} Ξ`;
  if (n >= 1) return `${n.toFixed(3)} Ξ`;
  if (n >= 0.01) return `${n.toFixed(4)} Ξ`;
  return `${n.toFixed(5)} Ξ`;
}

function evalStepValue(points, ms) {
  if (!points || points.length === 0) return 0;
  if (ms < points[0].ms) return 0;
  let val = 0;
  for (let i = 0; i < points.length; i++) {
    if (points[i].ms <= ms) val = points[i].eth;
    else break;
  }
  return val;
}

function drawFivePointStar(ctx, cx, cy, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export class MempoolWorld {
  constructor(width, height) {
    this.width = width;
    this.height = height;

    this.isMobile = width < 860;
    this.topSafe = 84;
    this.bottomSafe = 10;
    this.splitX = Math.round(width * 0.58);
    this.splitY = height;
    this.groundY = Math.round(height - 28);
    this.midTrailY = Math.round(height * 0.68);

    // Ambient mural layers
    this.reeds = [];
    this.sunbursts = [];
    this.botanicals = [];
    this.motes = [];

    // Interactive Quarry entities (3 Builder Quarry Mounds matched 1:1 with 3 Relay Rows)
    this.platforms = [];
    this.builderMounds = [];
    this.oreArcs = [];
    this.bidEnvelopes = [];
    this.leadBursts = [];
    this.blooms = [];
    this.dust = [];

    // Causal arrival callbacks wired by pbs-stage.js
    this.onOreImpact = null;
    this.onBidEnvelopeArrive = null;

    // 3-Stage Synchronous PBS Foundry geometry & state
    this.spine = {};
    this.chainGeometry = {};
    this.relayRowAnchors = new Map();
    this.relayRowFlash = new Map();
    this.relayRowHitBoxes = [];
    this.blockHitBoxes = [];
    this.sealedBlocks = [];

    // Synchronous physical block objects across Beats 3, 4, 5 (ZERO teleports!)
    this.deliveringBlock = null;   // Beat 3: { fromX, fromY, cx, cy, toX, toY, t, builder, valueEth, colorIdx, gasRatio, blobs }
    this.anvilBlock = null;        // Beat 4: { builder, valueEth, colorIdx, sealed, offsetX, squashX, squashY, squashVelX, squashVelY, blockNumber, gasRatio, blobs }
    this.chuteBlock = null;        // Beat 5a: { t, builder, valueEth, colorIdx, blockNumber, gasRatio, blobs }
    this.chainLandingBlock = null; // Beat 5b: { block, squashX, squashY, squashVelX, squashVelY }
    this.chainShiftPx = 0;         // Exact 1:1 pixel shift during Crew Penguin Heave!
    this.sealPulse = 0;            // 3-ring concentric shockwave at exact stamp impact

    // Live auction series for the embedded Tufte x Bayer Bid Race Curve in 01 RELAY AUCTION
    this.auctionSeries = [];
    this.auctionDelivered = null;
    this.auctionShortfall = null;

    // Cached replay & stats synced from stage
    this.replay = {
      slot: 0,
      liveSlot: 0,
      phase: 'BIDDING',
      stage: 'bidding',
      beatName: 'ORDERFLOW_BIDDING',
      elapsedSec: 0,
      slotElapsedSec: 0,
      progress01: 0,
      slotProgress: 0,
      phaseMs: -4000,
      winnerRevealed: false,
      leader: null,
      leaderColorIdx: 0,
      activeBids: [],
      winningBuilder: null,
      winningBidEth: 0,
      totalBids: 0,
      shortfall: null,
    };
    this.stats = {
      tps: 0,
      baseFeeGwei: 0,
      ethUsd: 0,
    };
    this.soloBuilder = null;
    this.hoveredEntity = null;
    this.selectedEntity = null;
    this.placeMoundMode = false;
    this.pointer = { x: -1000, y: -1000, inside: false };

    // Offscreen static backdrop cache (rebuilt ONLY on resize, DPR, mobile switch, or theme change)
    this.dpr = 1;
    this._backdropCanvas = null;
    this._backdropKey = '';

    this.rebuildLayout(width, height, true);
  }

  invalidateBackdrop() {
    this._backdropKey = '';
  }

  #measureInsets() {
    let topPad = this.isMobile ? 100 : 86;
    const bottomPad = 10;
    if (typeof document !== 'undefined') {
      const filterEl = document.getElementById('tx-filter-bar');
      if (filterEl) {
        const r = filterEl.getBoundingClientRect();
        if (r.bottom > 40) {
          topPad = clamp(Math.ceil(r.bottom) + 8, this.isMobile ? 92 : 78, 152);
        }
      } else {
        const hdr = document.querySelector('.hud-top');
        if (hdr) {
          const r = hdr.getBoundingClientRect();
          if (r.bottom > 30) topPad = clamp(Math.ceil(r.bottom) + 8, 52, 110);
        }
      }
    }
    return { topPad, bottomPad };
  }

  rebuildLayout(width, height, resetPlatforms = false) {
    const oldGround = this.groundY || Math.round(height - 28);
    const wasMobile = this.isMobile;
    this.width = Math.max(320, width);
    this.height = Math.max(420, height);
    this.isMobile = this.width < 860;

    const { topPad, bottomPad } = this.#measureInsets();
    this.topSafe = topPad;
    this.bottomSafe = bottomPad;

    if (this.isMobile) {
      this.#rebuildMobileLayout(oldGround, resetPlatforms || !wasMobile);
    } else {
      this.#rebuildDesktopLayout(oldGround, resetPlatforms || wasMobile);
    }
    this.#computeChainGeometry();
    this.invalidateBackdrop();
  }

  #rebuildDesktopLayout(oldGround, resetPlatforms) {
    this.splitY = this.height;
    // Left ~58% Quarry Meadow | Right ~42% 3-Stage Synchronous PBS Foundry
    const foundryW = clamp(Math.round(this.width * 0.42), 360, 620);
    this.splitX = Math.max(360, this.width - foundryW);
    this.groundY = Math.round(this.height - this.bottomSafe - 20);
    const dyGround = this.groundY - oldGround;

    // 1. Swaying vertical ochre reeds across full width of Left Quarry Meadow
    this.reeds = [];
    let rx = 20;
    let idx = 0;
    while (rx < this.splitX - 18) {
      this.reeds.push({
        id: idx,
        x: rx,
        bend: 0,
        bendVel: 0,
        bendY: this.groundY - 56,
        alpha: 0.30 + hash1D(idx * 4.3 + 1) * 0.28,
        lineWidth: 0.95 + hash1D(idx * 7.1 + 2) * 0.68,
        seed: idx * 13.7 + 2,
        cooldown: 0,
      });
      rx += 28 + hash1D(idx * 9.3 + 4) * 18;
      idx++;
    }

    // 2. Stippled concentric sunbursts along meadow left margin & upper right sky
    const burstX = Math.max(66, Math.round(this.splitX * 0.10));
    this.sunbursts = [];
    const rows = Math.max(3, Math.floor((this.height - 140) / 185));
    for (let i = 0; i < rows; i++) {
      this.sunbursts.push({
        x: burstX + (hash1D(i * 11.1) - 0.5) * 16,
        y: this.topSafe + 60 + i * 178,
        r: 42 + hash1D(i * 5.3) * 16,
        isTangerine: i % 3 === 1,
        alpha: i % 3 === 1 ? 0.40 : 0.36,
        seed: i * 17 + 3,
        speed: (i % 2 === 0 ? 1 : -1) * (0.032 + hash1D(i * 3.7) * 0.032),
      });
    }
    this.sunbursts.push({
      x: Math.round(this.splitX * 0.84),
      y: Math.round(this.topSafe + 64),
      r: 36,
      isTangerine: false,
      alpha: 0.32,
      seed: 91,
      speed: 0.026,
    });

    // 3. Ghostly botanical stems
    this.botanicals = [
      { x: Math.round(this.splitX * 0.28), baseY: this.groundY + 60, topY: Math.round(this.height * 0.24), seed: 12 },
      { x: Math.round(this.splitX * 0.88), baseY: this.groundY + 60, topY: Math.round(this.height * 0.28), seed: 37 },
    ];

    // 4. Drifting sunlit cotton motes
    if (this.motes.length === 0) {
      for (let i = 0; i < 22; i++) {
        this.motes.push({
          x: hash1D(i * 5.1 + 3) * this.splitX,
          y: this.topSafe + hash1D(i * 9.7 + 7) * (this.groundY - this.topSafe),
          r: 1.1 + hash1D(i * 3.3) * 1.4,
          vx: 4 + hash1D(i * 11.9) * 8,
          phase: hash1D(i * 17.3) * Math.PI * 2,
        });
      }
    }

    // 5. 3 Competing Builder Quarry Mounds matched 1:1 with the 3 Relay Auction rows!
    const oldMounds = this.builderMounds;
    this.builderMounds = [];
    const usableH = Math.max(300, this.groundY - this.topSafe);
    const xFracs = [0.20, 0.50, 0.80];
    const upperY = clamp(this.topSafe + Math.round(usableH * 0.33), this.topSafe + 120, this.groundY - 260);
    const lowerY = clamp(upperY + 54, upperY + 30, this.groundY - 205);
    const yPattern = [upperY, lowerY, upperY + 14];
    const moundW = clamp(Math.round(this.splitX * 0.21), 124, 162);

    this.midTrailY = clamp(
      Math.round(lowerY + (this.groundY - lowerY) * 0.46),
      lowerY + 95,
      this.groundY - 108
    );

    for (let i = 0; i < 3; i++) {
      const mx = Math.round(this.splitX * xFracs[i]);
      const my = yPattern[i];
      const prev = oldMounds[i];
      this.builderMounds.push({
        index: i,
        id: `builder-mound-${i}`,
        kind: i % 2 === 1 ? 'bowl' : 'mound',
        x: mx,
        y: my,
        width: moundW,
        height: 40,
        seed: 120 + i * 31,
        bounce: prev ? prev.bounce : 0,
        bounceVel: prev ? prev.bounceVel : 0,
        boilTimer: prev ? prev.boilTimer : 0,
        popScale: prev ? prev.popScale : 1,
        popVel: prev ? prev.popVel : 0,
        builderName: prev ? prev.builderName : ['Titan', 'BuilderNet', 'Quasar'][i],
        colorIdx: prev ? prev.colorIdx : i,
        bidEth: prev ? prev.bidEth : 0,
        bidCount: prev ? prev.bidCount : 0,
        gasFill: prev ? prev.gasFill : 0.42,
        targetGasFill: prev ? prev.targetGasFill : 0.42,
        isLeader: prev ? prev.isLeader : (i === 0),
        isWinner: prev ? prev.isWinner : false,
      });
    }

    // 6. Keep meadow floor clean by default (zero stray unused mounds)
    if (resetPlatforms) {
      this.platforms = [];
    } else {
      for (const p of this.platforms) {
        p.y = clamp(p.y + dyGround, this.topSafe + 70, this.groundY - 46);
        p.x = clamp(p.x, 56, this.splitX - 56);
      }
    }

    // 7. Right 42% — 3-Stage Synchronous PBS Foundry
    // 01 RELAY AUCTION (~44%), 02 PROPOSER SEAL (~24%), 03 ETHEREUM CHAIN (~32%)
    const padX = 16;
    const sx = this.splitX + padX;
    const sw = Math.max(300, this.width - this.splitX - padX * 2);
    let foundryTop = 58; // Aligns sleekly right below the 46px top hairline header!
    if (typeof document !== 'undefined') {
      const filterEl = document.getElementById('tx-filter-bar');
      if (filterEl) {
        const fr = filterEl.getBoundingClientRect();
        if (fr.right > this.splitX - 6 && fr.bottom > 54) {
          foundryTop = Math.ceil(fr.bottom) + 8;
        }
      }
    }
    const availH = Math.max(340, this.height - foundryTop - this.bottomSafe - 6);
    const gap = clamp(Math.round(availH * 0.026), 16, 24);
    const contentH = availH - gap * 2;

    const t1H = Math.round(contentH * 0.44);
    const t2H = Math.round(contentH * 0.24);
    const t3H = Math.max(124, contentH - t1H - t2H);

    const t1Y = foundryTop;
    const t2Y = t1Y + t1H + gap;
    const t3Y = t2Y + t2H + gap;

    const deckY = t2Y + t2H - 14;
    const anvilX = Math.round(sx + sw * 0.62);

    this.spine = {
      x: sx,
      w: sw,
      cx: sx + sw * 0.5,
      tier1: { x: sx, y: t1Y, w: sw, h: t1H }, // 01 RELAY AUCTION (Bid Curve + 3 Bars)
      tier2: { x: sx, y: t2Y, w: sw, h: t2H }, // 02 PROPOSER SEAL
      tier3: { x: sx, y: t3Y, w: sw, h: t3H }, // 03 ETHEREUM CHAIN
      deckY,
      proposerReadyX: Math.round(sx + sw * 0.22),
      proposerStampX: Math.round(anvilX - 48),
      proposerAnchor: { x: Math.round(sx + sw * 0.22), y: deckY },
      anvilAnchor: { x: anvilX, y: deckY },
      haulerY: Math.round(t3Y + t3H - 10),
    };
  }

  #rebuildMobileLayout(oldGround, resetPlatforms) {
    this.splitX = this.width;
    const usableH = Math.max(320, this.height - this.topSafe - this.bottomSafe);
    // Top ~43% Quarry Meadow | Bottom ~57% 3-Stage Synchronous PBS Foundry (with live Bid Race Curve!)
    const topZoneH = Math.round(usableH * 0.43);
    this.splitY = this.topSafe + topZoneH;
    this.groundY = this.splitY - 10;
    const dyGround = this.groundY - oldGround;

    // 1. Airy vertical reeds across Top Quarry
    this.reeds = [];
    let rx = 18;
    let idx = 0;
    const reedStep = this.width < 460 ? 40 : 34;
    while (rx < this.width - 14) {
      this.reeds.push({
        id: idx,
        x: rx,
        bend: 0,
        bendVel: 0,
        bendY: this.groundY - 34,
        alpha: 0.26 + hash1D(idx * 4.3 + 1) * 0.22,
        lineWidth: 0.85 + hash1D(idx * 7.1 + 2) * 0.5,
        seed: idx * 13.7 + 2,
        cooldown: 0,
      });
      rx += reedStep + hash1D(idx * 9.3 + 4) * 18;
      idx++;
    }

    // 2. Subtle sunbursts in upper quarry corners
    this.sunbursts = [
      { x: Math.round(this.width * 0.11), y: this.topSafe + 38, r: 28, isTangerine: false, alpha: 0.30, seed: 17, speed: 0.03 },
      { x: Math.round(this.width * 0.89), y: this.topSafe + 44, r: 24, isTangerine: true, alpha: 0.28, seed: 91, speed: -0.025 },
    ];

    this.botanicals = [
      { x: Math.round(this.width * 0.93), baseY: this.groundY + 20, topY: this.topSafe + 16, seed: 37 },
    ];

    if (this.motes.length === 0) {
      for (let i = 0; i < 14; i++) {
        this.motes.push({
          x: hash1D(i * 5.1 + 3) * this.width,
          y: this.topSafe + hash1D(i * 9.7 + 7) * (this.groundY - this.topSafe),
          r: 1.0 + hash1D(i * 3.3) * 1.1,
          vx: 4 + hash1D(i * 11.9) * 7,
          phase: hash1D(i * 17.3) * Math.PI * 2,
        });
      }
    }

    // 3. 3 Competing Builder Quarry Mounds evenly spaced at 0.18w / 0.50w / 0.82w
    const oldMounds = this.builderMounds;
    this.builderMounds = [];
    const xFracs = [0.18, 0.50, 0.82];
    const baseMoundY = clamp(
      this.topSafe + Math.round(topZoneH * 0.37),
      this.topSafe + 70,
      this.groundY - 108
    );
    const yPattern = [baseMoundY, baseMoundY + 14, baseMoundY + 2];
    const moundW = clamp(Math.round(this.width * 0.25), 86, 126);
    this.midTrailY = clamp(Math.round(this.groundY - 40), baseMoundY + 54, this.groundY - 24);

    for (let i = 0; i < 3; i++) {
      const mx = Math.round(this.width * xFracs[i]);
      const my = yPattern[i];
      const prev = oldMounds[i];
      this.builderMounds.push({
        index: i,
        id: `builder-mound-${i}`,
        kind: i % 2 === 1 ? 'bowl' : 'mound',
        x: mx,
        y: my,
        width: moundW,
        height: 28,
        seed: 120 + i * 31,
        bounce: prev ? prev.bounce : 0,
        bounceVel: prev ? prev.bounceVel : 0,
        boilTimer: prev ? prev.boilTimer : 0,
        popScale: prev ? prev.popScale : 1,
        popVel: prev ? prev.popVel : 0,
        builderName: prev ? prev.builderName : ['Titan', 'BuilderNet', 'Quasar'][i],
        colorIdx: prev ? prev.colorIdx : i,
        bidEth: prev ? prev.bidEth : 0,
        bidCount: prev ? prev.bidCount : 0,
        gasFill: prev ? prev.gasFill : 0.42,
        targetGasFill: prev ? prev.targetGasFill : 0.42,
        isLeader: prev ? prev.isLeader : (i === 0),
        isWinner: prev ? prev.isWinner : false,
      });
    }

    if (resetPlatforms) {
      this.platforms = [];
    } else {
      for (const p of this.platforms) {
        p.y = clamp(p.y + dyGround, this.topSafe + 48, this.groundY - 34);
        p.x = clamp(p.x, 44, this.width - 44);
      }
    }

    // 4. Bottom ~57% — 3-Stage Synchronous PBS Foundry
    // 01 RELAY AUCTION (~42%), 02 PROPOSER SEAL (~24%), 03 ETHEREUM CHAIN (~34%)
    const padX = 10;
    const sx = padX;
    const sw = Math.max(280, this.width - padX * 2);
    const bottomTop = this.splitY + 12;
    const availBottomH = Math.max(260, this.height - this.bottomSafe - bottomTop);
    const gap = clamp(Math.round(availBottomH * 0.036), 12, 16);
    const contentH = availBottomH - gap * 2;

    const t1H = Math.round(contentH * 0.42);
    const t2H = Math.round(contentH * 0.24);
    const t3H = Math.max(92, contentH - t1H - t2H);

    const t1Y = bottomTop;
    const t2Y = t1Y + t1H + gap;
    const t3Y = t2Y + t2H + gap;

    const deckY = t2Y + t2H - 10;
    const anvilX = Math.round(sx + sw * 0.61);

    this.spine = {
      x: sx,
      w: sw,
      cx: sx + sw * 0.5,
      tier1: { x: sx, y: t1Y, w: sw, h: t1H }, // 01 RELAY AUCTION (Bid Curve + 3 Bars)
      tier2: { x: sx, y: t2Y, w: sw, h: t2H }, // 02 PROPOSER SEAL
      tier3: { x: sx, y: t3Y, w: sw, h: t3H }, // 03 ETHEREUM CHAIN
      deckY,
      proposerReadyX: Math.round(sx + sw * 0.21),
      proposerStampX: Math.round(anvilX - 42),
      proposerAnchor: { x: Math.round(sx + sw * 0.21), y: deckY },
      anvilAnchor: { x: anvilX, y: deckY },
      haulerY: Math.round(t3Y + t3H - 7),
    };
  }

  #computeChainGeometry() {
    const r = this.spine.tier3;
    if (!r) return;
    const pad = this.isMobile ? 10 : 14;
    // Reserve modest right shoulder room inside Tier 3 so the two Crew Hauler Penguins can brace directly against the NEXT slot's right edge!
    const crewReserve = this.isMobile ? 28 : 38;
    const innerW = Math.max(180, r.w - pad * 2 - crewReserve);
    const blockCount = innerW < 360 ? 3 : 4;
    const gap = this.isMobile ? 6 : 8;
    const totalSlots = blockCount + 1; // sealed blocks + 1 dashed NEXT slot on right
    const blockW = Math.floor((innerW - gap * (totalSlots - 1)) / totalSlots);
    const blockH = Math.min(82, Math.max(52, r.h - (this.isMobile ? 26 : 36)));
    const blockY = r.y + Math.round((r.h - blockH) * 0.50) + 3;
    const slotPitch = blockW + gap;
    const nextSlotX = r.x + pad + blockCount * slotPitch;
    const nextSlotRightX = nextSlotX + blockW;

    this.chainGeometry = {
      pad,
      crewReserve,
      innerW,
      blockCount,
      gap,
      blockW,
      blockH,
      blockY,
      slotPitch,
      nextSlotX,
      nextSlotRightX,
      dropChuteX: Math.round(nextSlotX + blockW * 0.5),
      floorY: Math.round(blockY + blockH),
    };
    this.spine.haulerY = Math.round(blockY + blockH + 1);
  }

  getWalkablePlatforms() {
    return [...this.platforms, ...this.builderMounds];
  }

  makePlatform(kind, x, y, width = 96, seed = Math.floor(Math.random() * 999)) {
    return {
      id: Math.random().toString(36).slice(2, 9),
      kind,
      x,
      y,
      width,
      height: kind === 'mound' ? 34 : 32,
      seed,
      bounce: 0,
      bounceVel: 0,
      boilTimer: 0,
    };
  }

  addPlatform(kind, x, y) {
    const clampedY = clamp(y, this.topSafe + 60, this.groundY - 40);
    const clampedX = clamp(x, 52, (this.isMobile ? this.width : this.splitX) - 52);
    const w = kind === 'mound' ? 96 : 88;
    const p = this.makePlatform(kind, clampedX, clampedY, w);
    p.bounce = -9;
    p.boilTimer = 0.35;
    this.platforms.push(p);
    if (this.platforms.length > 6) this.platforms.shift();
    const theme = getActiveTheme();
    this.spawnBloom(clampedX, clampedY, kind === 'bowl' ? theme.ochre : theme.tangerine, 32);
    return p;
  }

  spawnBloom(x, y, color = null, maxR = 42) {
    const theme = getActiveTheme();
    this.blooms.push({
      x,
      y,
      color: color || theme.tangerine,
      maxR,
      age: 0,
      life: 0.90,
      seed: Math.floor(Math.random() * 999),
    });
    while (this.blooms.length > 6) this.blooms.shift();
  }

  spawnDust(x, y, vx = 0, count = 4, color = null) {
    const theme = getActiveTheme();
    const c = color || theme.umber;
    for (let i = 0; i < count; i++) {
      this.dust.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y - Math.random() * 4,
        vx: vx * 0.18 + (Math.random() - 0.5) * 48,
        vy: -18 - Math.random() * 42,
        r: 1.4 + Math.random() * 2.1,
        age: 0,
        life: 0.32 + Math.random() * 0.28,
        color: c,
      });
    }
    if (this.dust.length > 40) {
      this.dust.splice(0, this.dust.length - 40);
    }
  }

  spawnOreArc(startX, startY, moundIdx, txKind = 'transfer') {
    const m = this.builderMounds[moundIdx % Math.max(1, this.builderMounds.length)];
    if (!m) return;
    const style = getTxKindStyle(txKind);
    this.oreArcs.push({
      sx: startX,
      sy: startY,
      tx: m.x + (this.isMobile ? 18 : 26),
      ty: m.y - (this.isMobile ? 16 : 22),
      cx: (startX + m.x) * 0.5,
      cy: Math.min(startY, m.y) - (this.isMobile ? 42 : 60) - Math.random() * 24,
      age: 0,
      life: 0.48,
      color: style.color,
      moundIdx: m.index,
      txKind: style.kind,
    });
    if (this.oreArcs.length > 24) this.oreArcs.shift();
  }

  spawnBidEnvelope(moundIdx, builderName, bidEth, color, isLeadChange = false) {
    const m = this.builderMounds[moundIdx];
    const t1 = this.spine.tier1;
    if (!m || !t1) return;

    const recentSame = this.bidEnvelopes.find(
      (e) => e.builderName === builderName && e.age < (isLeadChange ? 0.22 : 0.48)
    );
    if (recentSame) return;

    const fromX = m.x + (this.isMobile ? 22 : 34);
    const fromY = m.y - (this.isMobile ? 16 : 26);
    const rowAnchor = this.relayRowAnchors.get(builderName);
    const toX = rowAnchor
      ? (this.isMobile ? rowAnchor.x + 28 : rowAnchor.x)
      : (this.isMobile ? t1.x + t1.w * 0.36 : t1.x + 18);
    const toY = rowAnchor ? rowAnchor.y : t1.y + t1.h * 0.64 + (moundIdx % 3) * 24;

    const midX = this.isMobile
      ? (fromX + toX) * 0.5 + (moundIdx - 1) * 24
      : (fromX + toX) * 0.5;
    const midY = this.isMobile
      ? (fromY + toY) * 0.5
      : Math.min(fromY, toY) - 42 - (moundIdx % 3) * 16;

    this.bidEnvelopes.push({
      moundIdx,
      builderName,
      bidEth,
      color,
      fromX,
      fromY,
      cx: midX,
      cy: midY,
      toX,
      toY,
      age: 0,
      life: 0.72,
      isLeadChange,
    });
    if (this.bidEnvelopes.length > 14) this.bidEnvelopes.shift();
  }

  spawnLeadBurst(x, y, color, label = 'LEAD ↑') {
    this.leadBursts.push({
      x,
      y,
      color,
      label,
      age: 0,
      life: 0.95,
      seed: Math.floor(Math.random() * 999),
    });
    if (this.leadBursts.length > 8) this.leadBursts.shift();
  }

  flashRelayRow(builderName) {
    if (!builderName) return;
    this.relayRowFlash.set(builderName, 1.0);
  }

  triggerBuilderPop(moundIdx, boostGas = 0.05) {
    const m = this.builderMounds[moundIdx];
    if (!m) return;
    m.popScale = 1.22;
    m.popVel = 0;
    m.bounceVel += 68;
    m.boilTimer = 0.32;
    m.targetGasFill = clamp((m.targetGasFill || 0.3) + boostGas, 0.22, 0.96);
  }

  // Beat 3: Detach physical Winning Candidate Block from winning Quarry Mound (or Relay row) -> Seal Anvil
  startWinningBlockDelivery(blockInfo) {
    const t2 = this.spine.tier2;
    if (!t2 || !this.spine.anvilAnchor) return;

    const winMound = this.builderMounds.find((m) => m.builderName === blockInfo.builder);
    const rowAnchor = this.relayRowAnchors.get(blockInfo.builder);
    const fromX = winMound
      ? winMound.x + (this.isMobile ? 24 : 34)
      : (rowAnchor ? rowAnchor.x + 80 : this.spine.tier1.x + this.spine.tier1.w * 0.5);
    const fromY = winMound
      ? winMound.y - (this.isMobile ? 16 : 22)
      : (rowAnchor ? rowAnchor.y : this.spine.tier1.y + this.spine.tier1.h - 20);

    const anvilH = Math.min(40, Math.max(28, t2.h - 28));
    const toX = this.spine.anvilAnchor.x;
    const toY = this.spine.deckY - anvilH * 0.5 - 2;

    const cx = this.isMobile ? (fromX + toX) * 0.5 + 32 : (fromX + toX) * 0.5;
    const cy = Math.min(fromY, toY) - (this.isMobile ? 24 : 58);

    this.deliveringBlock = {
      ...blockInfo,
      fromX,
      fromY,
      cx,
      cy,
      toX,
      toY,
      t: 0,
    };
    this.anvilBlock = null;
    this.chuteBlock = null;
  }

  // Beat 4a: Winning block physically lands on Seal Anvil with elastic squash + dust
  landBlockOnAnvil(blockInfo) {
    const theme = getActiveTheme();
    this.deliveringBlock = null;
    this.anvilBlock = {
      ...blockInfo,
      sealed: false,
      offsetX: 0,
      squashX: 1.16,
      squashY: 0.84,
      squashVelX: 0,
      squashVelY: 0,
    };
    if (this.spine.anvilAnchor) {
      this.spawnDust(this.spine.anvilAnchor.x, this.spine.deckY, 0, 6, theme.umber);
    }
  }

  // Beat 4b: Exact Proposer wax stamp impact!
  stampAnvilBlock() {
    const theme = getActiveTheme();
    if (this.anvilBlock) {
      this.anvilBlock.sealed = true;
      this.anvilBlock.squashX = 1.20;
      this.anvilBlock.squashY = 0.78;
      this.anvilBlock.squashVelX = 0;
      this.anvilBlock.squashVelY = 0;
    }
    this.sealPulse = 1.0;
    if (this.spine.anvilAnchor) {
      const ay = this.spine.deckY - 18;
      this.spawnBloom(this.spine.anvilAnchor.x, ay, theme.plum, 50);
      this.spawnBloom(this.spine.anvilAnchor.x, ay, theme.gold, 34);
      this.spawnDust(this.spine.anvilAnchor.x, this.spine.deckY, 0, 10, theme.gold);
    }
  }

  // Beat 5a: Start physical chute drop from 02 PROPOSER SEAL -> dashed NEXT slot in 03 ETHEREUM CHAIN
  startChuteDrop(blockInfo) {
    this.anvilBlock = null;
    this.chuteBlock = {
      ...blockInfo,
      sealed: true,
      t: 0,
    };
  }

  // Beat 5b: Stamped block lands inside the dashed NEXT slot with squash + dust, ready for 1:1 Crew Heave!
  landBlockInNextSlot(block) {
    const theme = getActiveTheme();
    this.chuteBlock = null;
    this.chainLandingBlock = {
      block,
      squashX: 1.14,
      squashY: 0.86,
      squashVelX: 0,
      squashVelY: 0,
    };
    if (this.chainGeometry.dropChuteX) {
      this.spawnDust(this.chainGeometry.dropChuteX, this.chainGeometry.floorY, 0, 6, theme.gold);
    }
  }

  disturbReeds(px, py, vx, vy, audio) {
    const speed = Math.hypot(vx, vy);
    if (speed < 18) return;
    for (const r of this.reeds) {
      if (r.cooldown > 0) continue;
      if (Math.abs(r.x - px) < 22) {
        const push = (vx * 0.095) + (px < r.x ? 1 : -1) * Math.min(18, speed * 0.04);
        r.bendVel += clamp(push * 9, -420, 420);
        r.bendY = py;
        r.cooldown = 0.24;
        if (audio && speed > 75 && Math.random() < 0.38) {
          audio.pluckReed(r.id, speed);
        }
      }
    }
  }

  nudgePlatform(platform, impact = 1) {
    if (!platform) return;
    platform.bounceVel += 105 * Math.min(1.6, impact);
    platform.boilTimer = 0.28;
  }

  update(dt, time) {
    // 1. Swaying vertical reeds (k=34, d=4.6)
    for (const r of this.reeds) {
      if (r.cooldown > 0) r.cooldown = Math.max(0, r.cooldown - dt);
      const ambient = Math.sin(time * 0.85 + r.seed) * 1.4;
      r.bendVel += (-34 * (r.bend - ambient) - 4.6 * r.bendVel) * dt;
      r.bend = clamp(r.bend + r.bendVel * dt, -28, 28);
    }

    // 2. Drifting cotton motes
    const moteRight = this.isMobile ? this.width - 12 : this.splitX - 12;
    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += Math.sin(time * 0.9 + m.phase) * 4 * dt;
      if (m.x > moteRight) m.x = 10;
    }

    // 3. Spring settle for user platforms & builder mounds
    for (const p of this.platforms) {
      p.bounceVel += (-160 * p.bounce - 14 * p.bounceVel) * dt;
      p.bounce += p.bounceVel * dt;
      if (p.boilTimer > 0) p.boilTimer = Math.max(0, p.boilTimer - dt);
    }
    for (const m of this.builderMounds) {
      m.bounceVel += (-155 * m.bounce - 13 * m.bounceVel) * dt;
      m.bounce += m.bounceVel * dt;
      if (m.boilTimer > 0) m.boilTimer = Math.max(0, m.boilTimer - dt);
      m.popVel += (-210 * (m.popScale - 1) - 15 * m.popVel) * dt;
      m.popScale += m.popVel * dt;
      m.gasFill = lerp(m.gasFill, m.targetGasFill, Math.min(1, dt * 4));
    }

    // 4. Flying tx ore arcs -> exact physical impact triggers Builder Penguin pickaxe & gas tick!
    for (let i = this.oreArcs.length - 1; i >= 0; i--) {
      const a = this.oreArcs[i];
      a.age += dt;
      if (a.age >= a.life) {
        const m = this.builderMounds[a.moundIdx];
        if (m) {
          m.bounceVel += 26;
          m.targetGasFill = clamp(m.targetGasFill + 0.032, 0.2, 0.96);
          this.spawnDust(a.tx, a.ty, 0, 3, a.color);
        }
        if (this.onOreImpact) {
          this.onOreImpact(a.moundIdx, a.txKind, a.color);
        }
        this.oreArcs.splice(i, 1);
      }
    }

    // 5. Flying Bid Envelopes -> exact physical arrival surges Relay row & fires Lead Change sunburst!
    for (let i = this.bidEnvelopes.length - 1; i >= 0; i--) {
      const env = this.bidEnvelopes[i];
      env.age += dt;
      const liveAnchor = this.relayRowAnchors.get(env.builderName);
      if (liveAnchor) {
        env.toX = this.isMobile ? liveAnchor.x + 28 : liveAnchor.x;
        env.toY = liveAnchor.y;
      }
      if (env.age >= env.life) {
        this.flashRelayRow(env.builderName);
        this.spawnDust(env.toX + 10, env.toY, 18, 3, env.color);
        if (env.isLeadChange) {
          const burstX = env.toX + (this.isMobile ? 96 : 122);
          this.spawnLeadBurst(burstX, env.toY, env.color, 'LEAD ↑');
          this.spawnBloom(burstX, env.toY, getActiveTheme().gold, 30);
        }
        if (this.onBidEnvelopeArrive) {
          this.onBidEnvelopeArrive(env);
        }
        this.bidEnvelopes.splice(i, 1);
      }
    }

    // 6. Relay row arrival flash decay
    for (const [key, val] of this.relayRowFlash.entries()) {
      const next = val - dt * 2.4;
      if (next <= 0) this.relayRowFlash.delete(key);
      else this.relayRowFlash.set(key, next);
    }

    // 7. Elastic squash recovery on Anvil Block & Chain Landing Block
    for (const blk of [this.anvilBlock, this.chainLandingBlock]) {
      if (!blk) continue;
      blk.squashVelX += (-220 * (blk.squashX - 1) - 16 * blk.squashVelX) * dt;
      blk.squashVelY += (-220 * (blk.squashY - 1) - 16 * blk.squashVelY) * dt;
      blk.squashX += blk.squashVelX * dt;
      blk.squashY += blk.squashVelY * dt;
    }

    // 8. Lead bursts, blooms, dust, seal pulse
    for (let i = this.leadBursts.length - 1; i >= 0; i--) {
      const lb = this.leadBursts[i];
      lb.age += dt;
      if (lb.age >= lb.life) this.leadBursts.splice(i, 1);
    }
    for (let i = this.blooms.length - 1; i >= 0; i--) {
      const b = this.blooms[i];
      b.age += dt;
      if (b.age >= b.life) this.blooms.splice(i, 1);
    }
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.age += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 120 * dt;
      if (d.age >= d.life) this.dust.splice(i, 1);
    }
    if (this.sealPulse > 0) {
      this.sealPulse = Math.max(0, this.sealPulse - dt * 0.92);
    }
  }

  // Hit testing across sealed blocks, Relay Auction builder rows, mempool tx penguins, and builder mounds
  pickEntity(x, y, txPenguins = [], builderPenguins = [], hitPad = 8) {
    const pad = Math.max(0, hitPad);

    // 1. Sealed Ethereum blocks in 03 ETHEREUM CHAIN
    for (const box of this.blockHitBoxes) {
      if (
        x >= box.x - pad * 0.45 &&
        x <= box.x + box.w + pad * 0.45 &&
        y >= box.y - pad * 0.45 &&
        y <= box.y + box.h + pad * 0.45
      ) {
        return { kind: 'block', block: box.block, rect: box };
      }
    }

    // 2. Competing Builder Rows inside 01 RELAY AUCTION
    for (const row of this.relayRowHitBoxes) {
      if (x >= row.x && x <= row.x + row.w && y >= row.y - 2 && y <= row.y + row.h + 2) {
        const moundIdx = this.builderMounds.findIndex((m) => m.builderName === row.builder);
        return {
          kind: 'builder',
          builder: row.builder,
          currentBidEth: row.bidEth,
          bidCount: row.bidCount,
          isLeader: row.isLeader,
          colorIdx: row.colorIdx,
          moundIndex: moundIdx,
        };
      }
    }

    // 3. Mempool tx penguins (front-most first)
    for (let i = txPenguins.length - 1; i >= 0; i--) {
      const p = txPenguins[i];
      if (p.tx && p.hitTest(x, y, pad)) {
        return { kind: 'tx', tx: p.tx, actor: p };
      }
    }

    // 4. Competing Builder Quarry Mounds
    for (let i = 0; i < this.builderMounds.length; i++) {
      const m = this.builderMounds[i];
      const hw = m.width * 0.56 + pad * 0.35;
      const top = m.y - (this.isMobile ? 60 : 80) - pad * 0.35;
      const bot = m.y + m.height + 10 + pad * 0.35;
      if (x >= m.x - hw && x <= m.x + hw && y >= top && y <= bot) {
        return {
          kind: 'builder',
          builder: m.builderName,
          currentBidEth: m.bidEth,
          bidCount: m.bidCount,
          isLeader: m.isLeader,
          colorIdx: m.colorIdx,
          moundIndex: i,
        };
      }
    }

    // 5. Builder Penguins explicitly
    for (let i = 0; i < builderPenguins.length; i++) {
      const bp = builderPenguins[i];
      if (bp.hitTest(x, y, pad)) {
        const m = this.builderMounds[i];
        return {
          kind: 'builder',
          builder: bp.builderName || m?.builderName || 'Builder',
          currentBidEth: m?.bidEth || 0,
          bidCount: m?.bidCount || 0,
          isLeader: Boolean(m?.isLeader),
          colorIdx: m?.colorIdx ?? i,
          moundIndex: i,
        };
      }
    }

    return null;
  }

  // Pre-render all static mural artwork (paper/grid, vignette, ambient sunbursts, botanicals,
  // quarry floor horizon, diamond-and-bowl divider, static chamber frames & proposer bridge floor)
  // onto an offscreen Retina canvas once per layout/DPR/theme change!
  #drawStaticBackdropLayers(bctx, paperPattern, theme) {
    // 1. Cotton rag / archival cyanotype ground
    bctx.fillStyle = paperPattern || theme.bg;
    bctx.fillRect(0, 0, this.width, this.height);

    // 2. Subtle archival gallery warmth vignette
    const glow = bctx.createRadialGradient(
      (this.isMobile ? this.width : this.splitX) * 0.45,
      this.height * 0.18,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.82
    );
    glow.addColorStop(0, theme.glowTop);
    glow.addColorStop(1, theme.glowEdge);
    bctx.fillStyle = glow;
    bctx.fillRect(0, 0, this.width, this.height);

    // 3. Static Quarry Meadow artwork clipped to Quarry Zone
    bctx.save();
    bctx.beginPath();
    bctx.rect(0, 0, this.isMobile ? this.width : this.splitX, this.isMobile ? this.splitY : this.height);
    bctx.clip();

    for (const sb of this.sunbursts) {
      drawStippledSunburst(bctx, sb.x, sb.y, sb.r, {
        color: sb.isTangerine ? theme.tangerine : theme.ochre,
        rings: 6,
        alpha: theme.isDark ? sb.alpha * 0.72 : sb.alpha,
        seed: sb.seed,
        phase: 0,
      });
    }

    for (const bot of this.botanicals) {
      this.#drawBotanical(bctx, bot, theme);
    }

    this.#drawGround(bctx, theme);
    bctx.restore();

    // 4. Golden Diamond-and-Bowl Architectural Divider (vertical desktop / horizontal mobile)
    this.#drawDivider(bctx, theme);

    // 5. Static outer chamber backing, default borders, corner registration ticks & Proposer bridge floor
    const { tier1, tier2, tier3, deckY } = this.spine;
    if (tier1) this.#drawStaticChamberBase(bctx, tier1, theme);
    if (tier2) {
      this.#drawStaticChamberBase(bctx, tier2, theme);
      if (Number.isFinite(deckY)) {
        drawInkPath(bctx, [
          { x: tier2.x + 14, y: deckY },
          { x: tier2.x + tier2.w - 14, y: deckY },
        ], { color: theme.inkSoft, lineWidth: 1.3, alpha: 0.65, wobble: 0.45, seed: 612 });
      }
    }
    if (tier3) this.#drawStaticChamberBase(bctx, tier3, theme);
  }

  #ensureBackdrop(paperPattern, dpr) {
    if (typeof document === 'undefined') return null;
    const scale = Math.max(1, Number(dpr) || this.dpr || 1);
    const key = `${this.width}|${this.height}|${scale}|${this.isMobile ? 1 : 0}|${getActiveThemeName()}`;
    if (this._backdropCanvas && this._backdropKey === key) {
      return this._backdropCanvas;
    }

    if (!this._backdropCanvas) {
      this._backdropCanvas = document.createElement('canvas');
    }
    const targetW = Math.max(1, Math.round(this.width * scale));
    const targetH = Math.max(1, Math.round(this.height * scale));
    if (this._backdropCanvas.width !== targetW) this._backdropCanvas.width = targetW;
    if (this._backdropCanvas.height !== targetH) this._backdropCanvas.height = targetH;

    const bctx = this._backdropCanvas.getContext('2d');
    if (!bctx) return null;

    bctx.setTransform(scale, 0, 0, scale, 0, 0);
    bctx.clearRect(0, 0, this.width, this.height);
    this.#drawStaticBackdropLayers(bctx, paperPattern, getActiveTheme());
    this._backdropKey = key;
    return this._backdropCanvas;
  }

  // Draw background layers, Quarry Mounds, Divider, and 3-Stage Synchronous PBS Foundry backdrop
  drawBack(ctx, paperPattern, time, dpr = this.dpr) {
    const theme = getActiveTheme();
    const backdrop = this.#ensureBackdrop(paperPattern, dpr);

    // 1. Single fast GPU blit for all static mural, ground, divider & chamber frames!
    if (backdrop) {
      ctx.drawImage(backdrop, 0, 0, this.width, this.height);
    } else {
      this.#drawStaticBackdropLayers(ctx, paperPattern, theme);
    }

    // 2. Dynamic Quarry Meadow elements (swaying reeds, drifting motes, user platforms, 3 builder mounds)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.isMobile ? this.width : this.splitX, this.isMobile ? this.splitY : this.height);
    ctx.clip();

    this.#drawReeds(ctx, theme);

    ctx.save();
    ctx.fillStyle = theme.ochre;
    for (const m of this.motes) {
      ctx.globalAlpha = 0.16 + Math.sin(time * 1.4 + m.phase) * 0.08;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    for (const p of this.platforms) {
      this.#drawPlatform(ctx, p, time, theme);
    }

    for (const m of this.builderMounds) {
      this.#drawBuilderMoundAndBlock(ctx, m, time, theme);
    }

    ctx.restore(); // end Quarry Zone clip

    // 3. Dynamic 3-Stage Synchronous PBS Foundry (animated rails, header pills, bid curve, anvil, chain)
    this.#drawFoundryBack(ctx, time, theme, Boolean(backdrop));
  }

  // Draw foreground FX & physical flying blocks (ore arcs, bid envelopes, delivering block, chute block, blooms, dust)
  drawFront(ctx, time) {
    const theme = getActiveTheme();

    // 1. Flying Transaction Ore Arcs into Builder Candidate Blocks
    for (const a of this.oreArcs) {
      const t = clamp(a.age / a.life, 0, 1);
      const inv = 1 - t;
      const px = inv * inv * a.sx + 2 * inv * t * a.cx + t * t * a.tx;
      const py = inv * inv * a.sy + 2 * inv * t * a.cy + t * t * a.ty;

      ctx.save();
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = (1 - t) * 0.42;
      ctx.setLineDash([2.5, 4]);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(a.cx, a.cy, px, py);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = a.color;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      if (a.txKind === 'blob') {
        ctx.moveTo(px, py - 5);
        ctx.lineTo(px + 4.5, py);
        ctx.lineTo(px, py + 5);
        ctx.lineTo(px - 4.5, py);
        ctx.closePath();
      } else {
        ctx.arc(px, py, a.txKind === 'whale' ? 4.8 : 3.4, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 2. Flying Hand-Inked Bid Envelopes (Quarry Mound -> 01 RELAY AUCTION row)
    for (const env of this.bidEnvelopes) {
      const t = clamp(env.age / env.life, 0, 1);
      const ease = 1 - Math.pow(1 - t, 2.1);
      const inv = 1 - ease;
      const px = inv * inv * env.fromX + 2 * inv * ease * env.cx + ease * ease * env.toX;
      const py = inv * inv * env.fromY + 2 * inv * ease * env.cy + ease * ease * env.toY;
      const dtx = 2 * inv * (env.cx - env.fromX) + 2 * ease * (env.toX - env.cx);
      const dty = 2 * inv * (env.cy - env.fromY) + 2 * ease * (env.toY - env.cy);
      const ang = clamp(Math.atan2(dty, dtx), -0.55, 0.55);

      ctx.save();
      ctx.strokeStyle = env.color;
      ctx.lineWidth = env.isLeadChange ? 1.55 : 1.15;
      ctx.globalAlpha = (1 - t * 0.65) * (env.isLeadChange ? 0.68 : 0.45);
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(env.fromX, env.fromY);
      ctx.quadraticCurveTo(env.cx, env.cy, px, py);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.translate(px, py);
      ctx.rotate(ang * 0.5);
      ctx.globalAlpha = clamp((1 - t) * 4, 0, 0.98);

      const ew = 20;
      const eh = 13;
      ctx.fillStyle = theme.surface;
      ctx.strokeStyle = env.color;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.roundRect(-ew * 0.5, -eh * 0.5, ew, eh, 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(-ew * 0.5 + 1, -eh * 0.5 + 1);
      ctx.lineTo(0, 1.5);
      ctx.lineTo(ew * 0.5 - 1, -eh * 0.5 + 1);
      ctx.stroke();

      ctx.fillStyle = env.isLeadChange ? theme.gold : env.color;
      ctx.beginPath();
      ctx.arc(0, 1.5, 2.4, 0, Math.PI * 2);
      ctx.fill();

      if (env.bidEth > 0 && t < 0.85) {
        ctx.rotate(-ang * 0.5);
        drawStenciledTag(ctx, 0, -13, `${env.bidEth.toFixed(3)}Ξ`, {
          align: 'center',
          fontSize: 7.4,
          bg: env.isLeadChange ? env.color : theme.surface,
          fg: env.isLeadChange ? '#FAF6EC' : theme.ink,
          borderColor: env.color,
          chamfer: 1.5,
          paddingX: 3.5,
          paddingY: 1,
          alpha: clamp((1 - t) * 2.6, 0, 0.95),
        });
      }
      ctx.restore();
    }

    // 3. Beat 3 Physical Winning Candidate Block flying from Mound -> Seal Anvil!
    if (this.deliveringBlock) {
      this.#drawDeliveringBlock(ctx, this.deliveringBlock, theme);
    }

    // 4. Beat 5a Physical Stamped Block sliding down the Chute -> dashed NEXT slot!
    if (this.chuteBlock) {
      this.#drawChuteBlock(ctx, this.chuteBlock, theme);
    }

    // 5. Lead Change gold-star bursts at Relay Auction rows
    for (const lb of this.leadBursts) {
      const t = clamp(lb.age / lb.life, 0, 1);
      const easeOut = 1 - Math.pow(1 - t, 3);
      ctx.save();
      ctx.translate(lb.x, lb.y);
      ctx.strokeStyle = theme.gold;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, 6 + easeOut * 22, 0, Math.PI * 2);
      ctx.stroke();

      const sr = (1 - t * 0.4) * 7.2;
      ctx.fillStyle = theme.gold;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 0.9;
      drawFivePointStar(ctx, 0, 0, sr, sr * 0.45);
      ctx.fill();
      ctx.stroke();

      drawStenciledTag(ctx, 13, -9 - easeOut * 8, lb.label, {
        align: 'left',
        fontSize: 7.4,
        bg: lb.color,
        fg: '#FAF6EC',
        borderColor: theme.ink,
        chamfer: 1.5,
        paddingX: 4,
        paddingY: 1.2,
        alpha: (1 - t) * 0.96,
      });
      ctx.restore();
    }

    // 6. Ephemeral stippled blooms
    for (const b of this.blooms) {
      const t = b.age / b.life;
      const easeOut = 1 - Math.pow(1 - t, 3);
      drawStippledSunburst(ctx, b.x, b.y, b.maxR, {
        color: b.color,
        rings: 4,
        alpha: (1 - t) * 0.78,
        seed: b.seed,
        phase: t * 0.65,
        ringScale: 0.24 + easeOut * 0.88,
      });
    }

    // 7. Beat 4 Proposer 3-ring concentric wax seal shockwave
    if (this.sealPulse > 0.01 && this.spine.anvilAnchor) {
      const p = 1 - this.sealPulse;
      const ax = this.spine.anvilAnchor.x;
      const ay = this.spine.deckY - 18;
      ctx.save();
      for (let ring = 0; ring < 3; ring++) {
        const rp = clamp(p * 1.35 - ring * 0.16, 0, 1);
        if (rp <= 0 || rp >= 1) continue;
        ctx.strokeStyle = ring === 0 ? theme.plum : theme.gold;
        ctx.lineWidth = 1.8 - ring * 0.4;
        ctx.globalAlpha = (1 - rp) * 0.84;
        ctx.setLineDash(ring === 1 ? [4, 4] : []);
        ctx.beginPath();
        ctx.arc(ax, ay, 14 + rp * 46, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 8. Foreground footstep / mining / stamp / heave dust
    ctx.save();
    for (const d of this.dust) {
      const alpha = (1 - d.age / d.life) * 0.70;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // --- PHYSICAL TRANSIT BLOCKS (BEATS 3 & 5a) ---

  #drawDeliveringBlock(ctx, db, theme) {
    const t = clamp(db.t, 0, 1);
    // Smooth ease-in-out cubic along arched ink rail
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const inv = 1 - ease;
    const px = inv * inv * db.fromX + 2 * inv * ease * db.cx + ease * ease * db.toX;
    const py = inv * inv * db.fromY + 2 * inv * ease * db.cy + ease * ease * db.toY;
    const pigment = getBuilderColor(db.colorIdx ?? db.builder);

    ctx.save();
    // Crisp arched delivery rail trail
    ctx.strokeStyle = theme.gold;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.65;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(db.fromX, db.fromY);
    ctx.quadraticCurveTo(db.cx, db.cy, px, py);
    ctx.stroke();
    ctx.setLineDash([]);

    // Motion glow halo
    const bw = this.isMobile ? 48 : 56;
    const bh = this.isMobile ? 32 : 36;
    ctx.translate(px, py);
    const tilt = Math.sin(ease * Math.PI) * 0.14;
    ctx.rotate(tilt);

    ctx.fillStyle = theme.surface;
    ctx.beginPath();
    ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 3.5);
    ctx.fill();

    drawDitherRect(ctx, -bw * 0.5 + 3, -bh * 0.5 + 3, bw - 6, bh - 6, 0.42, pigment, 3, { alpha: 0.62 });

    ctx.strokeStyle = theme.gold;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 3.5);
    ctx.stroke();

    ctx.fillStyle = theme.ink;
    ctx.font = '700 8.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`★ ${formatBuilderMonogram(db.builder)}`, 0, -5);
    ctx.fillText(formatEthShort(db.valueEth), 0, 7);
    ctx.restore();
  }

  #drawChuteBlock(ctx, cb, theme) {
    const t2 = this.spine.tier2;
    const cg = this.chainGeometry;
    if (!t2 || !cg.blockW) return;

    const t = clamp(cb.t, 0, 1);
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    const startX = cg.dropChuteX;
    const startY = t2.y + t2.h - 14;
    const endX = cg.nextSlotX + cg.blockW * 0.5;
    const endY = cg.blockY + cg.blockH * 0.5;

    const px = lerp(startX, endX, ease);
    const py = lerp(startY, endY, ease);
    const w = lerp(this.isMobile ? 56 : 64, cg.blockW, ease);
    const h = lerp(this.isMobile ? 30 : 36, cg.blockH, ease);
    const pigment = getBuilderColor(cb.colorIdx ?? cb.builder);

    ctx.save();
    // Stamped archival dark sealed block sliding down the chute!
    ctx.fillStyle = theme.blockFill;
    ctx.beginPath();
    ctx.roundRect(px - w * 0.5, py - h * 0.5, w, h, 4);
    ctx.fill();

    drawDitherRect(ctx, px - w * 0.5 + 3, py - h * 0.5 + 3, w - 6, h - 6, 0.36, pigment, 3, { alpha: 0.45 });

    ctx.fillStyle = pigment;
    ctx.fillRect(px - w * 0.5 + 1, py - h * 0.5 + 1, w - 2, 4);

    ctx.strokeStyle = theme.gold;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.roundRect(px - w * 0.5, py - h * 0.5, w, h, 4);
    ctx.stroke();

    // Plum/Gold wax seal checkmark riding on the block!
    ctx.fillStyle = theme.plum;
    ctx.beginPath();
    ctx.arc(px + w * 0.5 - 10, py - h * 0.5 + 12, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.gold;
    ctx.font = '700 8px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓', px + w * 0.5 - 10, py - h * 0.5 + 12.5);

    ctx.fillStyle = theme.blockInk;
    ctx.font = '700 8.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(formatBuilderMonogram(cb.builder), px - 8, py - 2);
    ctx.fillStyle = theme.gold;
    ctx.font = '700 8px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(formatEthShort(cb.valueEth), px, py + 11);
    ctx.restore();
  }

  // --- QUARRY MEADOW RENDERERS ---

  #drawReeds(ctx, theme) {
    ctx.save();
    ctx.lineCap = 'round';
    const maxY = this.isMobile ? this.splitY : this.height;
    for (const r of this.reeds) {
      ctx.strokeStyle = theme.ochre;
      ctx.lineWidth = r.lineWidth;
      ctx.globalAlpha = theme.isDark ? r.alpha * 0.44 : r.alpha;
      const segs = 12;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const frac = i / segs;
        const y = frac * maxY;
        const handWave = Math.sin(frac * 11 + r.seed) * 2.0 + Math.cos(frac * 5.2 + r.seed * 1.7) * 1.4;
        const distFromTouch = Math.abs(y - r.bendY) / (maxY * 0.42);
        const bendInfluence = Math.max(0, 1 - distFromTouch) * Math.sin(frac * Math.PI);
        const x = r.x + handWave + r.bend * bendInfluence;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  #drawBotanical(ctx, bot, theme) {
    const pts = [];
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pts.push({
        x: bot.x + Math.sin(t * 3.4 + bot.seed) * 14,
        y: bot.baseY + (bot.topY - bot.baseY) * t,
      });
    }
    const alphaScale = theme.isDark ? 0.34 : 0.58;
    drawInkPath(ctx, pts, { color: theme.peach, lineWidth: 1.35, alpha: alphaScale, wobble: 1.0, seed: bot.seed });
    for (let i = 2; i <= steps - 1; i++) {
      const p = pts[i];
      const side = i % 2 === 0 ? 1 : -1;
      const len = 40 + hash1D(bot.seed + i * 7) * 22;
      const tilt = -0.35 - hash1D(bot.seed + i * 3) * 0.35;
      const tipX = p.x + Math.cos(tilt) * len * side;
      const tipY = p.y + Math.sin(tilt) * len;
      const midX = (p.x + tipX) * 0.5;
      const midY = (p.y + tipY) * 0.5;
      drawInkPath(ctx, [
        { x: p.x, y: p.y },
        { x: midX - side * 4, y: midY - 10 },
        { x: tipX, y: tipY },
        { x: midX + side * 4, y: midY + 10 },
      ], { closed: true, color: theme.peach, lineWidth: 1.05, alpha: alphaScale * 0.85, wobble: 0.75, seed: bot.seed + i * 19 });
    }
  }

  #drawGround(ctx, theme) {
    const floorBottom = this.isMobile ? this.splitY + 4 : this.height + 24;
    const rightX = this.isMobile ? this.width : this.splitX;
    drawWashShape(ctx, [
      { x: -16, y: this.groundY + 2 },
      { x: rightX * 0.33, y: this.groundY - 1 },
      { x: rightX * 0.66, y: this.groundY + 2 },
      { x: rightX + 12, y: this.groundY },
      { x: rightX + 12, y: floorBottom },
      { x: -16, y: floorBottom },
    ], {
      color: theme.groundWash,
      deepColor: theme.umber,
      alpha: theme.isDark ? 0.42 : 0.28,
      wobble: 1.3,
      step: 22,
      seed: 404,
      edgeBleed: false,
      fast: true,
    });

    drawDitherRect(ctx, 0, this.groundY + 2, rightX, 12, 0.22, theme.umber, 3, {
      alpha: theme.isDark ? 0.36 : 0.24,
      gradient: 'vertical-inv',
    });

    // Subtle mid-trail dotted contour
    if (this.midTrailY && this.midTrailY < this.groundY - 22) {
      ctx.save();
      ctx.strokeStyle = theme.ruleStrong;
      ctx.lineWidth = 1;
      ctx.globalAlpha = theme.isDark ? 0.30 : 0.38;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(12, this.midTrailY + 1);
      ctx.lineTo(rightX - 16, this.midTrailY + 1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    drawInkPath(ctx, [
      { x: -10, y: this.groundY },
      { x: rightX * 0.35, y: this.groundY - 0.7 },
      { x: rightX * 0.7, y: this.groundY + 0.6 },
      { x: rightX, y: this.groundY },
    ], { color: theme.inkSoft, lineWidth: 1.35, alpha: 0.78, wobble: 0.7, step: 16, seed: 405 });
  }

  #drawPlatform(ctx, p, time, theme) {
    const hw = p.width * 0.5;
    const py = p.y + p.bounce;
    const boilFrame = p.boilTimer > 0 ? Math.floor(time * 8) % 3 : 0;

    if (p.kind === 'mound') {
      const pts = [
        { x: p.x - hw, y: py + 4 },
        { x: p.x - hw * 0.45, y: py - 2 },
        { x: p.x, y: py - 3 },
        { x: p.x + hw * 0.45, y: py - 2 },
        { x: p.x + hw, y: py + 4 },
        { x: p.x + hw * 0.55, y: py + p.height * 0.62 },
        { x: p.x, y: py + p.height },
        { x: p.x - hw * 0.55, y: py + p.height * 0.62 },
      ];
      drawWashShape(ctx, pts, {
        color: theme.umber,
        deepColor: theme.umberDark,
        alpha: theme.isDark ? 0.88 : 0.82,
        offsetX: 1.5,
        offsetY: 1.3,
        wobble: 1.4,
        seed: p.seed,
        boilFrame,
      });
      drawInkPath(ctx, [
        { x: p.x - hw + 3, y: py + 3 },
        { x: p.x - hw * 0.3, y: py - 1.5 },
        { x: p.x + hw * 0.3, y: py - 1.5 },
        { x: p.x + hw - 3, y: py + 3 },
      ], { color: theme.ink, lineWidth: 1.25, alpha: 0.72, wobble: 0.7, seed: p.seed + 7, boilFrame });
    } else {
      const pts = [
        { x: p.x - hw, y: py },
        { x: p.x + hw, y: py },
        { x: p.x + hw * 0.85, y: py + p.height * 0.52 },
        { x: p.x + hw * 0.45, y: py + p.height * 0.86 },
        { x: p.x, y: py + p.height },
        { x: p.x - hw * 0.45, y: py + p.height * 0.86 },
        { x: p.x - hw * 0.85, y: py + p.height * 0.52 },
      ];
      drawWashShape(ctx, pts, {
        color: theme.gold,
        deepColor: theme.tangerine,
        alpha: theme.isDark ? 0.72 : 0.78,
        offsetX: 1.6,
        offsetY: 1.4,
        wobble: 1.25,
        seed: p.seed,
        boilFrame,
      });
      drawInkPath(ctx, pts, { closed: true, color: theme.ink, lineWidth: 1.25, alpha: 0.80, wobble: 0.75, seed: p.seed + 13, boilFrame });
    }
  }

  #drawBuilderMoundAndBlock(ctx, m, time, theme) {
    const isSoloed = this.soloBuilder && m.builderName === this.soloBuilder;
    const isDimmed = this.soloBuilder && m.builderName !== this.soloBuilder;
    const isHovered = this.hoveredEntity?.kind === 'builder' && this.hoveredEntity.builder === m.builderName;
    const pigment = getBuilderColor(m.colorIdx);
    const py = m.y + m.bounce;
    const mob = this.isMobile;
    const blockDetached = Boolean(this.deliveringBlock && this.deliveringBlock.builder === m.builderName);

    ctx.save();
    if (isDimmed) ctx.globalAlpha = 0.30;

    if ((m.isLeader && m.bidEth > 0) || isSoloed) {
      drawStippledSunburst(ctx, m.x + 12, py - 24, isSoloed ? 50 : 40, {
        color: isSoloed ? pigment : theme.gold,
        rings: 4,
        alpha: isSoloed ? 0.65 : 0.42,
        seed: m.seed + 5,
        phase: time * 0.25,
      });
    }

    this.#drawPlatform(ctx, m, time, theme);

    const bx = m.x + (mob ? 7 : 12);
    const bw = mob ? 38 : 48;
    const bh = mob ? 35 : 44;
    const by = py - bh + 2;
    const headerH = mob ? 12 : 14;

    if (blockDetached) {
      // Show dashed ghost outline on winning mound while its physical block flies to the Seal Anvil!
      ctx.save();
      ctx.strokeStyle = theme.gold;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 3);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else {
      const maxBid = Math.max(0.0001, ...this.builderMounds.map((bm) => bm.bidEth || 0));
      const bidRatio = m.bidEth > 0 ? clamp(m.bidEth / maxBid, 0.18, 1) : 0.16;
      const bodyH = bh - headerH - 3;
      const fillH = Math.round(bodyH * bidRatio);

      ctx.save();
      ctx.fillStyle = theme.surface;
      ctx.globalAlpha = isDimmed ? 0.30 : 0.96;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 3);
      ctx.fill();

      drawDitherRect(ctx, bx + 3, by + bh - 3 - fillH, bw - 6, fillH, clamp(m.gasFill, 0.22, 0.92), pigment, 3, {
        alpha: isDimmed ? 0.28 : 0.78,
        gradient: 'vertical',
      });

      ctx.fillStyle = pigment;
      ctx.globalAlpha = isDimmed ? 0.25 : 0.92;
      ctx.fillRect(bx + 3, by + bh - 3 - fillH, bw - 6, 2.5);

      ctx.fillStyle = theme.surface;
      ctx.globalAlpha = isDimmed ? 0.30 : 0.96;
      ctx.fillRect(bx + 1, by + 1, bw - 2, headerH - 1);
      ctx.strokeStyle = theme.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx + 1, by + headerH + 0.5);
      ctx.lineTo(bx + bw - 1, by + headerH + 0.5);
      ctx.stroke();

      drawInkPath(ctx, [
        { x: bx, y: by },
        { x: bx + bw, y: by },
        { x: bx + bw, y: by + bh },
        { x: bx, y: by + bh },
      ], {
        closed: true,
        color: (m.isLeader || isHovered || isSoloed) ? pigment : theme.ink,
        lineWidth: (m.isLeader || isHovered || isSoloed) ? 1.8 : 1.35,
        alpha: isDimmed ? 0.35 : 0.95,
        wobble: 0.5,
        seed: m.seed + 17,
        boilFrame: m.boilTimer > 0 ? Math.floor(time * 8) % 3 : 0,
      });

      ctx.fillStyle = pigment;
      ctx.globalAlpha = isDimmed ? 0.35 : 0.96;
      ctx.font = `700 ${mob ? 7.8 : 8.5}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatBuilderMonogram(m.builderName), bx + 4, by + headerH * 0.5 + 0.5);

      ctx.textAlign = 'right';
      ctx.fillStyle = theme.inkMuted;
      ctx.font = `600 ${mob ? 7.4 : 8}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.fillText(`${Math.round(m.gasFill * 100)}%`, bx + bw - 4, by + headerH * 0.5 + 0.5);
      ctx.restore();
    }

    // Live Bid Placard above Candidate Block
    ctx.save();
    ctx.translate(bx + bw * 0.5, by - (mob ? 13 : 16));
    ctx.scale(m.popScale, 2 - m.popScale);
    const bidStr = m.bidEth > 0 ? formatEthShort(m.bidEth) : 'WAITING';
    drawStenciledTag(ctx, 0, 0, m.isLeader && m.bidEth > 0 ? `★ ${bidStr}` : bidStr, {
      align: 'center',
      fontSize: mob ? 8.2 : 9.4,
      bg: m.isLeader && m.bidEth > 0 ? pigment : theme.surface,
      fg: m.isLeader && m.bidEth > 0 ? '#FAF6EC' : theme.ink,
      borderColor: m.isLeader && m.bidEth > 0 ? theme.ink : pigment,
      chamfer: 2.5,
      paddingX: mob ? 4.5 : 6,
      paddingY: mob ? 1.8 : 2.4,
      alpha: isDimmed ? 0.35 : 0.98,
    });
    ctx.restore();

    // Builder Name Stencil Plate under Mound
    drawStenciledTag(ctx, m.x, py + m.height + (mob ? 8 : 10), formatBuilderLabel(m.builderName, mob ? 9 : 11), {
      align: 'center',
      fontSize: mob ? 8 : 9,
      bg: theme.surface,
      fg: theme.ink,
      borderColor: isHovered || isSoloed ? pigment : theme.ruleStrong,
      dotColor: pigment,
      chamfer: 2,
      paddingX: mob ? 4.5 : 6,
      paddingY: mob ? 1.5 : 2,
      alpha: isDimmed ? 0.35 : 0.95,
    });

    ctx.restore();
  }

  // --- ARCHITECTURAL DIVIDER (VERTICAL DESKTOP / HORIZONTAL MOBILE) ---

  #drawDivider(ctx, theme) {
    if (this.isMobile) {
      const dy = this.splitY;
      let x = 28;
      let idx = 0;
      while (x < this.width - 20) {
        const w = 22;
        const h = 7;
        drawWashShape(ctx, [
          { x: x - w, y: dy },
          { x, y: dy - h },
          { x: x + w, y: dy },
          { x, y: dy + h },
        ], {
          color: theme.gold,
          deepColor: theme.ochre,
          alpha: theme.isDark ? 0.16 : 0.28,
          wobble: 0.9,
          seed: 55 + idx * 11,
          edgeBleed: false,
          fast: true,
        });
        if (idx % 2 === 1) {
          const bx = x + w + 10;
          drawWashShape(ctx, [
            { x: bx - 10, y: dy - 3 },
            { x: bx + 10, y: dy - 3 },
            { x: bx + 7, y: dy + 5 },
            { x: bx, y: dy + 8 },
            { x: bx - 7, y: dy + 5 },
          ], {
            color: theme.gold,
            deepColor: theme.ochre,
            alpha: theme.isDark ? 0.14 : 0.24,
            wobble: 0.8,
            seed: 55 + idx * 23,
            edgeBleed: false,
            fast: true,
          });
          x += 22;
        }
        x += w * 2 + 8;
        idx++;
      }

      ctx.save();
      ctx.strokeStyle = theme.ruleStrong;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(10, dy + 0.5);
      ctx.lineTo(this.width - 10, dy + 0.5);
      ctx.stroke();
      ctx.strokeStyle = theme.rule;
      ctx.beginPath();
      ctx.moveTo(10, dy + 3.5);
      ctx.lineTo(this.width - 10, dy + 3.5);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const dx = this.splitX - 2;
    let y = 84;
    let idx = 0;
    while (y < this.height - 24) {
      const h = 34;
      const w = 15;
      drawWashShape(ctx, [
        { x: dx, y: y - h },
        { x: dx + w, y },
        { x: dx, y: y + h },
        { x: dx - w, y },
      ], {
        color: theme.gold,
        deepColor: theme.ochre,
        alpha: theme.isDark ? 0.14 : 0.26,
        wobble: 1.1,
        seed: 55 + idx * 11,
        edgeBleed: false,
        fast: true,
      });
      if (idx % 2 === 1) {
        const by = y + h + 4;
        drawWashShape(ctx, [
          { x: dx - 18, y: by },
          { x: dx + 18, y: by },
          { x: dx + 13, y: by + 13 },
          { x: dx, y: by + 18 },
          { x: dx - 13, y: by + 13 },
        ], {
          color: theme.gold,
          deepColor: theme.ochre,
          alpha: theme.isDark ? 0.12 : 0.22,
          wobble: 1.0,
          seed: 55 + idx * 23,
          edgeBleed: false,
          fast: true,
        });
        y += 22;
      }
      y += h * 2 + 6;
      idx++;
    }

    ctx.save();
    ctx.strokeStyle = theme.ruleStrong;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(this.splitX + 0.5, 52);
    ctx.lineTo(this.splitX + 0.5, this.height - 8);
    ctx.stroke();
    ctx.strokeStyle = theme.rule;
    ctx.beginPath();
    ctx.moveTo(this.splitX + 4.5, 52);
    ctx.lineTo(this.splitX + 4.5, this.height - 8);
    ctx.stroke();
    ctx.restore();
  }

  // --- 3-STAGE SYNCHRONOUS PBS FOUNDRY RENDERERS ---

  #drawStaticChamberBase(ctx, rect, theme) {
    ctx.save();
    ctx.fillStyle = theme.chamberBg;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 5);
    ctx.fill();

    ctx.strokeStyle = theme.ruleStrong;
    ctx.lineWidth = 1;
    ctx.stroke();

    const tick = 5;
    ctx.strokeStyle = theme.ink;
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of [
      [rect.x, rect.y, 1, 1],
      [rect.x + rect.w, rect.y, -1, 1],
      [rect.x, rect.y + rect.h, 1, -1],
      [rect.x + rect.w, rect.y + rect.h, -1, -1],
    ]) {
      ctx.moveTo(cx + dx * tick, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * tick);
    }
    ctx.stroke();
    ctx.restore();
  }

  #drawChamberFrame(ctx, rect, indexTag, title, rightMeta, theme, accentColor = null, skipStaticBase = false) {
    if (!skipStaticBase) {
      this.#drawStaticChamberBase(ctx, rect, theme);
    }
    if (accentColor) {
      ctx.save();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 5);
      ctx.stroke();
      ctx.restore();
    }

    drawStenciledTag(ctx, rect.x + 10, rect.y, `${indexTag} ${title}`, {
      fontSize: this.isMobile ? 8.2 : 9,
      bg: theme.ink,
      fg: theme.bg,
      borderColor: theme.ink,
      chamfer: 2,
      paddingX: this.isMobile ? 5 : 6,
      paddingY: 2.2,
    });

    if (rightMeta) {
      drawStenciledTag(ctx, rect.x + rect.w - 10, rect.y, rightMeta, {
        align: 'right',
        fontSize: this.isMobile ? 7.8 : 8.5,
        bg: theme.surface,
        fg: accentColor || theme.inkMuted,
        borderColor: accentColor || theme.ruleStrong,
        chamfer: 2,
        paddingX: 5,
        paddingY: 1.8,
      });
    }
  }

  #drawFoundryBack(ctx, time, theme, hasBackdrop = false) {
    const { tier1, tier2, tier3 } = this.spine;
    const cg = this.chainGeometry;
    if (!tier1 || !tier2 || !tier3) return;

    const stage = this.replay.stage || 'bidding';
    const winnerColor = this.replay.winningBuilder
      ? getBuilderColor(this.replay.winningBuilder)
      : theme.gold;

    // --- CONNECTING ORTHOGONAL RAILS BETWEEN THE 3 SYNCHRONOUS STAGES ---
    // 01 RELAY AUCTION -> 02 PROPOSER SEAL ("WINNING HEADER ↘")
    const rail12X = this.spine.anvilAnchor.x;
    const gap12Y = (tier1.y + tier1.h + tier2.y) * 0.5;
    drawCircuitRail(ctx, [
      { x: rail12X, y: tier1.y + tier1.h },
      { x: rail12X, y: tier2.y },
    ], {
      time,
      active: stage === 'verdict' || stage === 'sealing',
      activeColor: stage === 'sealing' ? theme.verdigris : winnerColor,
      pulseCount: stage === 'verdict' || stage === 'sealing' ? 2 : 0,
      pulseSpeed: 1.15,
    });
    drawStenciledTag(ctx, this.isMobile ? tier1.x + tier1.w * 0.44 : tier1.x + tier1.w * 0.36, gap12Y, 'WINNING HEADER ↘', {
      align: 'center',
      fontSize: 7.2,
      bg: theme.bg,
      fg: stage === 'verdict' || stage === 'sealing' ? theme.verdigris : theme.inkMuted,
      borderColor: stage === 'verdict' || stage === 'sealing' ? theme.verdigris : theme.rule,
      chamfer: 1.5,
      paddingX: 4.5,
      paddingY: 1,
      alpha: 0.96,
    });

    // 02 PROPOSER SEAL -> 03 ETHEREUM CHAIN ("CHUTE DROP ↘")
    const chuteX = cg.dropChuteX || (tier3.x + tier3.w - 60);
    const gap23Y = (tier2.y + tier2.h + tier3.y) * 0.5;
    drawCircuitRail(ctx, [
      { x: this.spine.anvilAnchor.x, y: tier2.y + tier2.h },
      { x: this.spine.anvilAnchor.x, y: gap23Y },
      { x: chuteX, y: gap23Y },
      { x: chuteX, y: tier3.y },
    ], {
      time,
      active: stage === 'sealing' || stage === 'settled',
      activeColor: theme.plum,
      pulseCount: stage === 'sealing' || stage === 'settled' ? 2 : 0,
      pulseSpeed: 1.25,
    });
    drawStenciledTag(ctx, this.isMobile ? tier2.x + tier2.w * 0.44 : tier2.x + tier2.w * 0.36, gap23Y, 'BROADCAST CHUTE ↘', {
      align: 'center',
      fontSize: 7.2,
      bg: theme.bg,
      fg: stage === 'sealing' || stage === 'settled' ? theme.plum : theme.inkMuted,
      borderColor: stage === 'sealing' || stage === 'settled' ? theme.plum : theme.rule,
      chamfer: 1.5,
      paddingX: 4.5,
      paddingY: 1,
      alpha: 0.96,
    });

    // === STAGE 01: RELAY AUCTION (Integrated Bid Race Curve + 3 Competing Builder Bars) ===
    const phaseLabel =
      stage === 'bidding' ? `AUCTION · T${this.replay.phaseMs >= 0 ? '+' : ''}${(this.replay.phaseMs / 1000).toFixed(1)}S` :
      stage === 'verdict' ? 'CUTOFF · WINNER LOCKED' :
      stage === 'sealing' ? 'DELIVERING TO PROPOSER' : 'SETTLED ✓';
    this.#drawChamberFrame(
      ctx,
      tier1,
      '01',
      'RELAY AUCTION',
      phaseLabel,
      theme,
      stage === 'verdict' ? theme.verdigris : null,
      hasBackdrop
    );
    this.#drawTier1RelayAuction(ctx, tier1, time, theme);

    // === STAGE 02: PROPOSER SEAL ===
    const proposerStatus =
      this.anvilBlock?.sealed || stage === 'settled'
        ? `SIGNED ✓ · #${this.replay.slot || '—'}`
        : this.deliveringBlock
          ? 'RECEIVING BLOCK'
          : this.anvilBlock
            ? 'STAMPING…'
            : this.replay.slot
              ? `SLOT #${this.replay.slot}`
              : 'PROPOSER';
    this.#drawChamberFrame(
      ctx,
      tier2,
      '02',
      'PROPOSER SEAL',
      proposerStatus,
      theme,
      stage === 'sealing' ? theme.plum : null,
      hasBackdrop
    );
    this.#drawTier2Proposer(ctx, tier2, time, theme, hasBackdrop);

    // === STAGE 03: ETHEREUM CHAIN ===
    const headBlock = this.sealedBlocks[0];
    const headTag = headBlock?.blockNumber ? `HEAD #${headBlock.blockNumber}` : 'MAINNET CHAIN';
    this.#drawChamberFrame(ctx, tier3, '03', 'ETHEREUM CHAIN', headTag, theme, null, hasBackdrop);
    this.#drawTier3Chain(ctx, tier3, time, theme);
  }

  // --- STAGE 01: INTEGRATED TUFTE × BAYER BID RACE CURVE + 3 COMPETING BUILDER BARS ---

  #drawTier1RelayAuction(ctx, r, time, theme) {
    const mob = this.isMobile;
    const padX = mob ? 10 : 14;
    const topInner = r.y + (mob ? 13 : 15);
    const availH = Math.max(84, r.h - (mob ? 18 : 22));

    // Top ~47% = Live Tufte x Bayer-Dithered Bid Race Step-Curve; Bottom ~53% = 3 Competing Builder Bars
    const chartH = Math.max(46, Math.round(availH * 0.46));
    const chartRect = { x: r.x + padX, y: topInner, w: r.w - padX * 2, h: chartH };
    this.#drawEmbeddedBidCurve(ctx, chartRect, theme);

    // Thin divider rule between curve and 3 competing builder bars
    const divY = Math.round(topInner + chartH + (mob ? 4 : 6)) + 0.5;
    ctx.save();
    ctx.strokeStyle = theme.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r.x + padX, divY);
    ctx.lineTo(r.x + r.w - padX, divY);
    ctx.stroke();
    ctx.restore();

    // Bottom ~53%: 3 Competing Builder Bid Bars synced 1:1 with the 3 Quarry Mounds!
    const stage = this.replay.stage || 'bidding';
    const bids = this.replay.activeBids && this.replay.activeBids.length > 0
      ? this.replay.activeBids.slice(0, 3)
      : this.builderMounds.slice(0, 3).map((m) => ({
          name: m.builderName,
          bidEth: m.bidEth,
          bidCount: m.bidCount,
          colorIdx: m.colorIdx,
          isLeader: m.isLeader,
          isWinner: m.isWinner,
        }));

    const maxBid = Math.max(0.0001, ...bids.map((b) => b.bidEth || 0));
    const listTop = divY + (mob ? 4 : 6);
    const listH = Math.max(46, r.y + r.h - listTop - (mob ? 6 : 9));
    const rowGap = mob ? 4 : 6;
    const rowH = Math.max(17, Math.floor((listH - rowGap * (bids.length - 1)) / Math.max(1, bids.length)));

    this.relayRowAnchors.clear();
    this.relayRowHitBoxes = [];

    for (let i = 0; i < bids.length; i++) {
      const b = bids[i];
      const ry = listTop + i * (rowH + rowGap);
      const rx = r.x + padX;
      const rw = r.w - padX * 2;
      this.relayRowAnchors.set(b.name, { x: rx + 2, y: ry + rowH * 0.5, rowIdx: i });
      this.relayRowHitBoxes.push({
        x: rx,
        y: ry,
        w: rw,
        h: rowH,
        builder: b.name,
        bidEth: b.bidEth,
        bidCount: b.bidCount,
        isLeader: b.isLeader,
        colorIdx: b.colorIdx,
      });

      const pigment = getBuilderColor(b.colorIdx ?? b.name);
      const isWinner = Boolean(b.isWinner || (stage !== 'bidding' && b.isLeader));
      const isLoserVerdict = (stage === 'verdict' || stage === 'sealing' || stage === 'settled') && !isWinner;
      const isSoloDim = this.soloBuilder && b.name !== this.soloBuilder;
      const flash = this.relayRowFlash.get(b.name) || 0;

      ctx.save();
      ctx.globalAlpha = isSoloDim ? 0.28 : (isLoserVerdict ? 0.55 : 0.98);

      // Card base
      ctx.fillStyle = theme.surface;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rowH, 3);
      ctx.fill();

      // Arrival flash highlight wash when a flying Bid Envelope physically lands!
      if (flash > 0.02) {
        ctx.fillStyle = pigment;
        ctx.globalAlpha = flash * 0.22;
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rowH, 3);
        ctx.fill();
        ctx.globalAlpha = isSoloDim ? 0.28 : (isLoserVerdict ? 0.55 : 0.98);
      }

      // Clean Swiss center meter track so Bayer dither NEVER collides with left name or right bid readout
      const labelColW = Math.min(mob ? 84 : 106, Math.round(rw * 0.27));
      const valueColW = Math.min(mob ? 88 : 108, Math.round(rw * 0.28));
      const trackX = rx + labelColW;
      const trackW = Math.max(44, rw - labelColW - valueColW);
      const trackY = ry + 3;
      const trackH = Math.max(8, rowH - 6);

      ctx.fillStyle = theme.isDark ? 'rgba(6, 17, 36, 0.36)' : 'rgba(28, 27, 26, 0.045)';
      ctx.fillRect(trackX, trackY, trackW, trackH);

      const barFrac = b.bidEth > 0 ? clamp(b.bidEth / maxBid, 0.08, 1) : 0.05;
      const fillW = Math.max(4, Math.round(trackW * barFrac));
      drawDitherRect(
        ctx,
        trackX,
        trackY,
        fillW,
        trackH,
        isWinner ? 0.58 : 0.42,
        isWinner ? theme.verdigris : pigment,
        3,
        { alpha: theme.isDark ? 0.72 : 0.62, gradient: 'horizontal' }
      );
      ctx.fillStyle = isWinner ? theme.verdigris : pigment;
      ctx.fillRect(trackX + fillW - 2, trackY, 2, trackH);

      // Left builder pigment strip
      ctx.fillStyle = pigment;
      ctx.fillRect(rx, ry + 1, 4, rowH - 2);

      // Border
      ctx.strokeStyle = isWinner
        ? theme.verdigris
        : flash > 0.2
          ? theme.gold
          : (b.isLeader && b.bidEth > 0 ? pigment : theme.ruleStrong);
      ctx.lineWidth = isWinner || b.isLeader || flash > 0.2 ? 1.45 : 1;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rowH, 3);
      ctx.stroke();

      // Builder name
      ctx.fillStyle = theme.ink;
      ctx.font = `700 ${mob ? 8.4 : 9.4}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatBuilderLabel(b.name, mob ? 9 : 11), rx + 9, ry + rowH * 0.5 + 0.5);

      // Right-aligned tabular bid value + verdict glyph
      const bidText = b.bidEth > 0 ? formatEthShort(b.bidEth) : '—';
      const verdictGlyph = isWinner
        ? ' ✓'
        : isLoserVerdict
          ? ' ×'
          : (b.isLeader && b.bidEth > 0 ? ' ★' : '');

      ctx.textAlign = 'right';
      ctx.fillStyle = isWinner
        ? theme.verdigris
        : isLoserVerdict
          ? (theme.isDark ? '#FF8B7B' : theme.vermilion)
          : theme.ink;
      ctx.font = `700 ${mob ? 8.4 : 9.4}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.fillText(`${bidText}${verdictGlyph}`, rx + rw - 7, ry + rowH * 0.5 + 0.5);
      ctx.restore();
    }
  }

  #drawEmbeddedBidCurve(ctx, rect, theme) {
    const mob = this.isMobile;
    const minMs = -4000;
    const maxMs = 4000;
    const axisLeft = mob ? 38 : 44;
    const axisBot = mob ? 12 : 14;
    const plotX = rect.x + axisLeft;
    const plotY = rect.y + 4;
    const plotW = Math.max(40, rect.w - axisLeft - 6);
    const plotH = Math.max(24, rect.h - axisBot - 5);

    // Compute Y domain from active auction series
    const series = this.auctionSeries || [];
    let peakEth = 0.001;
    for (const b of series) {
      if (b.maxBidEth > peakEth) peakEth = b.maxBidEth;
    }
    if (this.auctionDelivered?.valueEth > peakEth) peakEth = this.auctionDelivered.valueEth;
    const maxEth = peakEth * 1.15;

    const xOf = (ms) => plotX + clamp((ms - minMs) / (maxMs - minMs), 0, 1) * plotW;
    const yOf = (eth) => plotY + plotH - clamp(eth / maxEth, 0, 1) * plotH;

    ctx.save();
    // Subtle baseline & top hairline grid
    ctx.strokeStyle = theme.ruleStrong;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotX, Math.round(plotY + plotH) + 0.5);
    ctx.lineTo(plotX + plotW, Math.round(plotY + plotH) + 0.5);
    ctx.stroke();

    ctx.strokeStyle = theme.rule;
    ctx.beginPath();
    ctx.moveTo(plotX, Math.round(plotY) + 0.5);
    ctx.lineTo(plotX + plotW, Math.round(plotY) + 0.5);
    ctx.stroke();

    // Compact Y-axis max ETH label + 0 label
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `600 ${mob ? 7.4 : 8}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const maxLabel = maxEth >= 1 ? `${maxEth.toFixed(2)}Ξ` : `${maxEth.toFixed(3)}Ξ`;
    ctx.fillText(maxLabel, plotX - 4, plotY + 3);
    ctx.fillText('0Ξ', plotX - 4, plotY + plotH);

    // X-axis ticks (-4s, 0s dashed cutoff, +4s)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const ms of [-4000, 0, 4000]) {
      const tx = Math.round(xOf(ms)) + 0.5;
      if (ms === 0) {
        ctx.save();
        ctx.strokeStyle = theme.tangerine;
        ctx.globalAlpha = 0.65;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(tx, plotY);
        ctx.lineTo(tx, plotY + plotH);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = ms === 0 ? theme.tangerine : theme.inkMuted;
      ctx.fillText(ms === 0 ? '0s' : `${ms > 0 ? '+' : ''}${ms / 1000}s`, tx, plotY + plotH + 2);
    }

    if (series.length === 0) {
      ctx.fillStyle = theme.inkMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AWAITING LIVE PBS BIDS…', plotX + plotW * 0.5, plotY + plotH * 0.5);
      ctx.restore();
      return;
    }

    const sweepMs = clamp(this.replay.phaseMs ?? maxMs, minMs, maxMs);
    const sweepX = xOf(sweepMs);

    // 1. 4x4 Ordered Bayer Dither fill beneath the leading frontier up to sweepX!
    const activeSeries = this.soloBuilder
      ? series.filter((b) => b.name === this.soloBuilder)
      : series;
    const ditherSeries = activeSeries.length ? activeSeries : series;

    // Sample leading envelope in crisp vertical strips to keep Bayer dither super fast at 60fps
    const stripW = 8;
    const leaderPigment = this.replay.leader ? getBuilderColor(this.replay.leaderColorIdx ?? this.replay.leader) : theme.ochre;
    for (let sx = plotX; sx < sweepX; sx += stripW) {
      const ms = minMs + ((sx - plotX) / plotW) * (maxMs - minMs);
      let topEth = 0;
      for (const b of ditherSeries) {
        const v = evalStepValue(b.points, ms);
        if (v > topEth) topEth = v;
      }
      if (topEth <= 0) continue;
      const cy = yOf(topEth);
      const sh = plotY + plotH - cy;
      if (sh > 2) {
        drawDitherRect(ctx, sx, cy, Math.min(stripW, sweepX - sx), sh, 0.42, leaderPigment, 3, {
          alpha: theme.isDark ? 0.34 : 0.28,
          gradient: 'vertical-inv',
        });
      }
    }

    // 2. Monotone step-line curves per builder up to sweepMs
    const topFive = series.slice(0, 5);
    for (let i = topFive.length - 1; i >= 0; i--) {
      const b = topFive[i];
      if (!b.points || b.points.length === 0) continue;
      const isSoloDim = this.soloBuilder && b.name !== this.soloBuilder;
      const isLeader = this.replay.leader === b.name;
      const col = getBuilderColor(b.colorIdx ?? b.name);

      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = isLeader ? 1.85 : 1.25;
      ctx.globalAlpha = isSoloDim ? 0.22 : (isLeader ? 0.98 : 0.72);
      ctx.beginPath();

      let started = false;
      let lastX = plotX;
      let lastY = plotY + plotH;

      for (const pt of b.points) {
        if (pt.ms > sweepMs) break;
        const px = xOf(pt.ms);
        const py = yOf(pt.eth);
        if (!started) {
          ctx.moveTo(px, plotY + plotH);
          ctx.lineTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, lastY);
          ctx.lineTo(px, py);
        }
        lastX = px;
        lastY = py;
      }
      if (started) {
        ctx.lineTo(sweepX, lastY);
        ctx.stroke();

        // Crisp live tip dot on leading curve
        if (isLeader) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(sweepX, lastY, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 3. Live vertical vernier sweep line
    ctx.save();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(Math.round(sweepX) + 0.5, plotY);
    ctx.lineTo(Math.round(sweepX) + 0.5, plotY + plotH);
    ctx.stroke();
    ctx.restore();

    // 4. Golden 5-point star ★ at delivered winning bid once revealed
    if (this.replay.winnerRevealed && this.auctionDelivered && this.auctionDelivered.valueEth > 0) {
      const wx = xOf(this.auctionDelivered.revealMs ?? 1200);
      const wy = yOf(this.auctionDelivered.valueEth);
      ctx.save();
      ctx.fillStyle = theme.gold;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1;
      drawFivePointStar(ctx, wx, wy, 5.5, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 5. Inline SHORTFALL micro-tag in top-right of chart when present!
    const sf = this.auctionShortfall;
    if (sf && Number(sf.deltaEth) > 0.00005 && this.replay.stage !== 'bidding') {
      drawStenciledTag(
        ctx,
        plotX + plotW - 2,
        plotY + 8,
        `⚡ +${Number(sf.deltaEth).toFixed(4)}Ξ ${String(sf.reason || 'LATE').toUpperCase()}`,
        {
          align: 'right',
          fontSize: 7.0,
          bg: theme.surface,
          fg: theme.tangerine,
          borderColor: theme.tangerine,
          chamfer: 1.5,
          paddingX: 4,
          paddingY: 1,
        }
      );
    }

    ctx.restore();
  }

  // --- STAGE 02: PROPOSER SEAL BRIDGE & ANVIL ---

  #drawTier2Proposer(ctx, r, time, theme, hasBackdrop = false) {
    const deckY = this.spine.deckY;
    if (!hasBackdrop) {
      drawInkPath(ctx, [
        { x: r.x + 14, y: deckY },
        { x: r.x + r.w - 14, y: deckY },
      ], { color: theme.inkSoft, lineWidth: 1.3, alpha: 0.65, wobble: 0.45, seed: 612 });
    }

    const ax = this.spine.anvilAnchor.x;
    const bw = this.isMobile ? 60 : 68;
    const bh = Math.min(40, Math.max(28, r.h - 28));
    const bx = ax - bw * 0.5;
    const by = deckY - bh - 2;

    if (!this.anvilBlock) {
      ctx.save();
      ctx.strokeStyle = this.deliveringBlock ? theme.gold : theme.ruleStrong;
      ctx.lineWidth = this.deliveringBlock ? 1.5 : 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 3);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = this.deliveringBlock ? theme.gold : theme.inkMuted;
      ctx.font = `600 ${this.isMobile ? 7.8 : 8.4}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.deliveringBlock ? 'INCOMING…' : 'SEAL ANVIL', ax, by + bh * 0.5);
      ctx.restore();
    } else {
      // Physical Winning Block sitting on Seal Anvil (squashes on landing & stamp, then nudged right onto chute!)
      const ab = this.anvilBlock;
      const pigment = getBuilderColor(ab.colorIdx ?? ab.builder);
      const cx = ax + (ab.offsetX || 0);
      const bottomY = deckY - 2;

      ctx.save();
      ctx.translate(cx, bottomY);
      ctx.scale(ab.squashX || 1, ab.squashY || 1);

      ctx.fillStyle = ab.sealed ? theme.blockFill : theme.surface;
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh, bw, bh, 3.5);
      ctx.fill();

      drawDitherRect(ctx, -bw * 0.5 + 3, -bh + 3, bw - 6, bh - 6, 0.36, ab.sealed ? theme.gold : pigment, 3, { alpha: 0.46 });

      ctx.strokeStyle = ab.sealed ? theme.gold : pigment;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh, bw, bh, 3.5);
      ctx.stroke();

      ctx.fillStyle = ab.sealed ? theme.blockInk : theme.ink;
      ctx.font = '700 8.8px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatBuilderMonogram(ab.builder), -12, -bh + 12);
      ctx.fillText(formatEthShort(ab.valueEth), 0, -10);

      // Risograph Plum Wax Seal ✓ stamped directly onto the block corner!
      if (ab.sealed) {
        const sx = bw * 0.5 - 12;
        const sy = -bh + 12;
        ctx.fillStyle = theme.plum;
        ctx.beginPath();
        ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = theme.gold;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#FAF6EC';
        ctx.font = '700 9.5px "IBM Plex Mono", ui-monospace, monospace';
        ctx.fillText('✓', sx, sy + 0.5);
      }
      ctx.restore();
    }

    // Subtle 12s slot progress hairline along bottom of Tier 2
    const barX = r.x + 12;
    const barW = r.w - 24;
    const barY = r.y + r.h - 4;
    ctx.save();
    ctx.fillStyle = theme.rule;
    ctx.fillRect(barX, barY, barW, 2);
    ctx.fillStyle = this.replay.stage === 'sealing' ? theme.plum : theme.ochre;
    ctx.fillRect(barX, barY, Math.round(barW * clamp(this.replay.slotProgress || 0, 0, 1)), 2);
    ctx.restore();
  }

  // --- STAGE 03: ETHEREUM CHAIN (EXACT 1:1 PIXEL-LOCKED CREW HEAVE!) ---

  #drawTier3Chain(ctx, r, time, theme) {
    this.blockHitBoxes = [];
    const cg = this.chainGeometry;
    if (!cg.blockW) return;

    const { pad, blockCount, blockW, blockH, blockY, slotPitch, nextSlotX } = cg;
    const shiftPx = this.chainShiftPx || 0;

    // Horizontal chain track
    const trackY = blockY + blockH * 0.5;
    drawCircuitRail(ctx, [
      { x: r.x + 8, y: trackY },
      { x: r.x + r.w - 8, y: trackY },
    ], {
      color: theme.ruleStrong,
      active: shiftPx > 1,
      activeColor: theme.gold,
      pulseCount: shiftPx > 1 ? 2 : 0,
      pulseSpeed: 1.5,
      showEndpoints: false,
    });

    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x + 6, r.y + 10, r.w - 12, r.h - 14);
    ctx.clip();

    // 1. Existing sealed blocks shifting LEFT by exact `-shiftPx` during Beat 5 Crew Heave!
    const visible = this.sealedBlocks.slice(0, blockCount).reverse();
    const startIdx = blockCount - visible.length;
    for (let i = 0; i < visible.length; i++) {
      const blk = visible[i];
      const slotPos = startIdx + i;
      const bx = r.x + pad + slotPos * slotPitch - shiftPx;
      const isHovered = this.hoveredEntity?.kind === 'block' && this.hoveredEntity.block?.blockNumber === blk.blockNumber;
      const isSelected = this.selectedEntity?.kind === 'block' && this.selectedEntity.block?.blockNumber === blk.blockNumber;

      this.#drawSealedBlockCard(ctx, bx, blockY, blockW, blockH, blk, isHovered, isSelected, theme);
      this.blockHitBoxes.push({ x: bx, y: blockY, w: blockW, h: blockH, block: blk });
    }

    // 2. Dashed NEXT slot placeholder on right
    ctx.save();
    ctx.strokeStyle = theme.ochre;
    ctx.lineWidth = 1.35;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.roundRect(nextSlotX, blockY, blockW, blockH, 4);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!this.chainLandingBlock) {
      const fillFrac = clamp(this.replay.slotProgress || 0, 0.08, 0.92);
      const ditherH = Math.round((blockH - 12) * fillFrac);
      drawDitherRect(ctx, nextSlotX + 4, blockY + blockH - 6 - ditherH, blockW - 8, ditherH, 0.28, theme.ochre, 3, {
        alpha: 0.40,
        gradient: 'vertical',
      });

      ctx.fillStyle = theme.inkMuted;
      ctx.font = '700 8px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NEXT', nextSlotX + blockW * 0.5, blockY + blockH * 0.38);
      ctx.fillStyle = theme.ink;
      ctx.font = '600 8.5px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(`${(this.replay.slotElapsedSec || 0).toFixed(1)}s`, nextSlotX + blockW * 0.5, blockY + blockH * 0.62);
    }
    ctx.restore();

    // 3. Beat 5b Newly Landed Block inside NEXT slot, pushed LEFT by exact `-shiftPx` by the two Crew Penguins!
    if (this.chainLandingBlock) {
      const lb = this.chainLandingBlock;
      const bx = nextSlotX - shiftPx;
      ctx.save();
      ctx.translate(bx + blockW * 0.5, blockY + blockH);
      ctx.scale(lb.squashX || 1, lb.squashY || 1);
      this.#drawSealedBlockCard(ctx, -blockW * 0.5, -blockH, blockW, blockH, lb.block, false, true, theme);
      ctx.restore();
      this.blockHitBoxes.push({ x: bx, y: blockY, w: blockW, h: blockH, block: lb.block });
    }

    ctx.restore();
  }

  #drawSealedBlockCard(ctx, x, y, w, h, blk, isHovered, isSelected, theme) {
    const builderName = blk.builder || blk.builderKey || blk.extraDataBuilder || 'Vanilla';
    const pigment = getBuilderColor(builderName);
    const gasLimit = Number(blk.gasLimit || 30_000_000);
    const gasUsed = Number(blk.gasUsed || gasLimit * 0.52);
    const gasRatio = clamp(gasUsed / Math.max(1, gasLimit), 0.08, 1);
    const blobs = Math.min(5, Math.max(0, Number(blk.blobCount ?? blk.blobs ?? 0)));
    const valEth = Number(blk.valueEth ?? blk.bidEth ?? 0);
    const numStr = blk.blockNumber ? `#${String(blk.blockNumber).slice(-5)}` : '#-----';

    ctx.save();
    ctx.fillStyle = theme.blockFill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();

    const gasBarH = Math.round((h - 24) * gasRatio);
    drawDitherRect(ctx, x + 3, y + h - 3 - gasBarH, w - 6, gasBarH, 0.30 + gasRatio * 0.40, pigment, 3, {
      alpha: 0.44,
      gradient: 'vertical',
    });

    ctx.fillStyle = pigment;
    ctx.fillRect(x + 1, y + 1, w - 2, 4);

    ctx.strokeStyle = isSelected ? theme.gold : isHovered ? theme.ochre : theme.ink;
    ctx.lineWidth = isSelected || isHovered ? 1.8 : 1.15;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.stroke();

    ctx.fillStyle = theme.blockInk;
    ctx.font = '700 8.8px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(numStr, x + 5, y + 7);

    // Mini Plum/Gold Wax Seal Checkmark ✓
    ctx.fillStyle = theme.plum;
    ctx.beginPath();
    ctx.arc(x + w - 9, y + 11.5, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.gold;
    ctx.font = '700 7.2px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓', x + w - 9, y + 12);

    ctx.fillStyle = theme.blockMuted;
    ctx.font = '600 7.8px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(formatBuilderLabel(builderName, 7), x + 5, y + 20);

    ctx.fillStyle = valEth > 0 ? theme.gold : theme.blockMuted;
    ctx.font = '700 8.2px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(valEth > 0 ? `${valEth.toFixed(3)}Ξ` : 'VANILLA', x + 5, y + 31);

    if (blobs > 0) {
      for (let b = 0; b < blobs; b++) {
        ctx.fillStyle = theme.cobalt;
        ctx.beginPath();
        ctx.arc(x + 8 + b * 6.5, y + h - 7.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = theme.blockMuted;
      ctx.globalAlpha = 0.85;
      ctx.font = '600 6.8px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(`${Math.round(gasRatio * 100)}%`, x + w - 4, y + h - 4.5);
    } else {
      ctx.fillStyle = theme.blockMuted;
      ctx.globalAlpha = 0.78;
      ctx.font = '600 6.8px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(`${Math.round(gasRatio * 100)}% GAS`, x + 5, y + h - 4.5);
    }

    ctx.restore();
  }
}
