// Tufte × dither-kit high-DPI live PBS bid race step-line chart.
// Draws monotone "new-highs" builder curves over msIntoSlot (-4000ms -> +4000ms),
// 4x4 ordered Bayer dither fill beneath the leading frontier, live vernier sweep,
// 0ms slot-start cutoff, shortfall marker, and 5-point golden star at winning reveal.

import { THEMES, BUILDER_COLORS, getBuilderColor } from './themes.js';

// 4x4 ordered Bayer threshold matrix (normalized 0..15 / 16)
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const DEFAULT_MIN_MS = -4000;
const DEFAULT_MAX_MS = 4000;

function hexToRgb(hex) {
  const clean = String(hex || '#1C1B1A').replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 28,
    parseInt(clean.slice(2, 4), 16) || 27,
    parseInt(clean.slice(4, 6), 16) || 26,
  ];
}

function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function normalizeBuilderSeries(auction) {
  if (!auction || !Array.isArray(auction.builders)) return [];
  return auction.builders
    .map((b, idx) => {
      const name = b.name || b.builder || `Builder ${idx + 1}`;
      const rawPoints = Array.isArray(b.points)
        ? b.points
        : Array.isArray(b.bids)
          ? b.bids
          : [];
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
        colorIdx: Number.isFinite(b.colorIdx) ? b.colorIdx : undefined,
        maxBidEth,
        bidCount: b.bidCount ?? points.length,
        points,
      };
    })
    .filter((b) => b.points.length > 0 || b.maxBidEth > 0);
}

function getDeliveredInfo(auction) {
  if (!auction) return null;
  const d = auction.delivered || auction.winner || null;
  if (!d) return null;
  const eth = Number(d.valueEth ?? d.eth ?? d.bidEth ?? 0);
  const revealMs = Number(d.revealMs ?? d.ms ?? d.msIntoSlot ?? 1200);
  const builder = d.builder || d.name || '';
  if (!Number.isFinite(eth) || eth <= 0) return null;
  return {
    eth,
    revealMs: Number.isFinite(revealMs) ? revealMs : 1200,
    builder,
  };
}

function evalStepValue(points, ms) {
  if (!points || points.length === 0) return 0;
  if (ms < points[0].ms) return 0;
  let val = 0;
  for (let i = 0; i < points.length; i++) {
    if (points[i].ms <= ms) {
      val = points[i].eth;
    } else {
      break;
    }
  }
  return val;
}

function drawFivePointStar(ctx, cx, cy, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function createBidChart(canvas, { onSoloBuilder } = {}) {
  const ctx = canvas.getContext('2d');
  let width = 350;
  let height = 112;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let themeName = 'paper';
  let unit = 'eth';
  let ethUsd = 0;
  let soloBuilder = null;
  let auction = null;
  let series = [];
  let delivered = null;
  let replayState = { phaseMs: DEFAULT_MAX_MS, phase: 'BIDDING', progress01: 1 };
  let hoverPos = null; // { x, y } in CSS pixels

  function getPad() {
    const compact = width < 340;
    return {
      top: 13,
      right: compact ? 8 : 10,
      bottom: compact ? 16 : 18,
      left: compact ? 38 : 46,
    };
  }

  function builderColor(b) {
    if (typeof b.colorIdx === 'number') {
      const palette = BUILDER_COLORS[themeName] || BUILDER_COLORS.paper;
      return palette[((b.colorIdx % palette.length) + palette.length) % palette.length];
    }
    return getBuilderColor(b.name, themeName);
  }

  function formatYVal(ethVal, compact = false) {
    if (unit === 'usd' && ethUsd > 0) {
      const usd = ethVal * ethUsd;
      if (usd >= 1000) return `$${(usd / 1000).toFixed(1)}k`;
      if (usd >= 100) return `$${Math.round(usd)}`;
      if (usd >= 10) return `$${usd.toFixed(compact ? 0 : 1)}`;
      return `$${usd.toFixed(compact ? 1 : 2)}`;
    }
    if (ethVal >= 1) return `${ethVal.toFixed(compact ? 1 : 2)}Ξ`;
    if (ethVal >= 0.01) return `${ethVal.toFixed(compact ? 2 : 3)}Ξ`;
    if (ethVal >= 0.0001) return `${ethVal.toFixed(compact ? 3 : 4)}Ξ`;
    return '0Ξ';
  }

  function getDomain() {
    let minMs = DEFAULT_MIN_MS;
    let maxMs = DEFAULT_MAX_MS;

    for (const b of series) {
      for (const pt of b.points) {
        if (pt.ms < minMs) minMs = Math.max(-6000, Math.floor(pt.ms / 1000) * 1000);
        if (pt.ms > maxMs) maxMs = Math.min(6000, Math.ceil(pt.ms / 1000) * 1000);
      }
    }
    if (delivered && delivered.revealMs > maxMs) {
      maxMs = Math.min(6000, Math.ceil(delivered.revealMs / 1000) * 1000);
    }

    let peakEth = 0;
    for (const b of series) {
      if (b.maxBidEth > peakEth) peakEth = b.maxBidEth;
      for (const pt of b.points) {
        if (pt.eth > peakEth) peakEth = pt.eth;
      }
    }
    if (delivered && delivered.eth > peakEth) peakEth = delivered.eth;
    if (auction?.shortfall?.peakEth > peakEth) peakEth = auction.shortfall.peakEth;

    const maxEth = Math.max(peakEth * 1.16, 0.001);
    return { minMs, maxMs, maxEth };
  }

  function resize() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    draw();
  }

  function draw() {
    if (!ctx || width <= 0 || height <= 0) return;
    const theme = THEMES[themeName] || THEMES.paper;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pad = getPad();
    const compact = width < 340;
    const plotX = pad.left;
    const plotY = pad.top;
    const plotW = Math.max(20, width - pad.left - pad.right);
    const plotH = Math.max(20, height - pad.top - pad.bottom);

    const { minMs, maxMs, maxEth } = getDomain();
    const xOf = (ms) => plotX + ((ms - minMs) / (maxMs - minMs)) * plotW;
    const yOf = (eth) => plotY + plotH - (Math.max(0, eth) / maxEth) * plotH;

    // 1. Subtle architectural horizontal grid lines + Y-axis Tufte labels
    ctx.font = compact
      ? "600 8px 'JetBrains Mono', 'SF Mono', ui-monospace, monospace"
      : "600 8.5px 'JetBrains Mono', 'SF Mono', ui-monospace, monospace";
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';

    const yTicks = [0, 0.5, 1];
    for (const frac of yTicks) {
      const y = Math.round(plotY + plotH * (1 - frac)) + 0.5;
      ctx.strokeStyle = frac === 0 ? theme.ruleStrong : theme.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotX, y);
      ctx.lineTo(plotX + plotW, y);
      ctx.stroke();

      ctx.fillStyle = theme.inkMuted;
      ctx.fillText(formatYVal(maxEth * frac, compact), plotX - 4, y);
    }

    // 2. X-axis ticks (-4s, -2s, 0s, +2s, +4s; compact -4s, 0s, +4s on <300px) + dashed 0ms cutoff
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const baseTicks = width < 300 ? [-4000, 0, 4000] : [-4000, -2000, 0, 2000, 4000];
    const xTickMs = baseTicks.filter((t) => t >= minMs && t <= maxMs);
    for (const t of xTickMs) {
      const x = Math.round(xOf(t)) + 0.5;
      const isZero = t === 0;
      ctx.save();
      ctx.strokeStyle = isZero ? rgba(theme.tangerine, 0.72) : theme.rule;
      ctx.lineWidth = 1;
      if (isZero) ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(x, plotY);
      ctx.lineTo(x, plotY + plotH);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = isZero ? theme.tangerine : theme.inkMuted;
      const label = t === 0 ? '0s' : `${t > 0 ? '+' : ''}${t / 1000}s`;
      ctx.fillText(label, x, plotY + plotH + 4);
    }

    // Empty state
    if (series.length === 0) {
      ctx.fillStyle = theme.inkMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LISTENING FOR PBS RELAY BIDS…', plotX + plotW / 2, plotY + plotH / 2);
      ctx.restore();
      return;
    }

    // Current live replay sweep cutoff in ms
    const rawPhaseMs = Number.isFinite(replayState?.phaseMs) ? replayState.phaseMs : maxMs;
    const sweepMs = Math.max(minMs, Math.min(maxMs, rawPhaseMs));
    const sweepX = xOf(sweepMs);

    // 3. 4x4 Ordered Bayer Dither fill beneath the leading frontier (or soloed builder)
    const activeSeries = soloBuilder
      ? series.filter((b) => b.name === soloBuilder)
      : series;
    const ditherSeries = activeSeries.length ? activeSeries : series;

    // Determine color of current leader at sweepMs
    let currentLeader = null;
    let currentLeaderVal = -1;
    for (const b of ditherSeries) {
      const v = evalStepValue(b.points, sweepMs);
      if (v > currentLeaderVal) {
        currentLeaderVal = v;
        currentLeader = b;
      }
    }
    const ditherHex = currentLeader ? builderColor(currentLeader) : theme.ochre;

    const cell = 3;
    const startCol = Math.floor(plotX / cell);
    const endCol = Math.ceil(Math.min(plotX + plotW, sweepX) / cell);
    const startRow = Math.floor(plotY / cell);
    const endRow = Math.ceil((plotY + plotH) / cell);

    ctx.fillStyle = rgba(ditherHex, theme.isDark ? 0.34 : 0.28);
    for (let cxIdx = startCol; cxIdx < endCol; cxIdx++) {
      const px = cxIdx * cell;
      if (px < plotX || px > sweepX) continue;
      const msAtCol = minMs + ((px - plotX) / plotW) * (maxMs - minMs);
      let topEth = 0;
      for (const b of ditherSeries) {
        const v = evalStepValue(b.points, msAtCol);
        if (v > topEth) topEth = v;
      }
      if (topEth <= 0) continue;

      const curveY = yOf(topEth);
      const spanH = Math.max(1, plotY + plotH - curveY);

      for (let ryIdx = startRow; ryIdx < endRow; ryIdx++) {
        const py = ryIdx * cell;
        if (py < curveY || py >= plotY + plotH - 1) continue;
        // Denser near top frontier curve, fading toward baseline
        const depth01 = (py - curveY) / spanH;
        const density = 0.56 * (1 - depth01 * 0.72);
        const threshold = (BAYER_4X4[ryIdx & 3][cxIdx & 3] + 0.5) / 16;
        if (density > threshold) {
          ctx.fillRect(px, py, cell - 1, cell - 1);
        }
      }
    }

    // 4. Step-line curves per builder
    // Draw dimmed/non-soloed first, then soloed/leading on top
    const ordered = [...series].sort((a, b) => {
      const aSolo = soloBuilder && a.name === soloBuilder ? 1 : 0;
      const bSolo = soloBuilder && b.name === soloBuilder ? 1 : 0;
      if (aSolo !== bSolo) return aSolo - bSolo;
      return a.maxBidEth - b.maxBidEth;
    });

    for (const b of ordered) {
      const col = builderColor(b);
      const isSoloed = !soloBuilder || b.name === soloBuilder;
      const isFocused = soloBuilder && b.name === soloBuilder;

      // Collect points up to sweepMs
      const pts = b.points.filter((pt) => pt.ms <= sweepMs);
      if (pts.length === 0) continue;

      ctx.save();
      ctx.strokeStyle = isSoloed ? col : rgba(col, 0.2);
      ctx.lineWidth = isFocused ? 2.2 : isSoloed ? 1.5 : 1.0;
      ctx.lineJoin = 'miter';
      ctx.beginPath();

      const firstX = Math.max(plotX, xOf(pts[0].ms));
      const firstY = yOf(pts[0].eth);
      ctx.moveTo(firstX, plotY + plotH);
      ctx.lineTo(firstX, firstY);

      let prevY = firstY;
      for (let i = 1; i < pts.length; i++) {
        const px = Math.min(plotX + plotW, xOf(pts[i].ms));
        const py = yOf(pts[i].eth);
        ctx.lineTo(px, prevY);
        ctx.lineTo(px, py);
        prevY = py;
      }

      // Extend step horizontally to sweepX
      const tailX = Math.min(plotX + plotW, Math.max(firstX, sweepX));
      ctx.lineTo(tailX, prevY);
      ctx.stroke();

      // Subtle terminal pip for focused or leading curve
      if (isSoloed && (isFocused || b === currentLeader)) {
        ctx.fillStyle = col;
        ctx.fillRect(tailX - 2, prevY - 2, 4, 4);
      }
      ctx.restore();
    }

    // 5. Shortfall marker (if a higher bid arrived late or was withdrawn)
    if (auction?.shortfall && Number.isFinite(auction.shortfall.peakEth)) {
      const sfMs = Number.isFinite(auction.shortfall.peakMs)
        ? auction.shortfall.peakMs
        : delivered
          ? delivered.revealMs + 400
          : 1500;
      if (sweepMs >= sfMs && sfMs >= minMs && sfMs <= maxMs) {
        const sx = xOf(sfMs);
        const sy = yOf(auction.shortfall.peakEth);
        ctx.save();
        ctx.strokeStyle = theme.vermilion;
        ctx.fillStyle = theme.bg;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4);
        ctx.lineTo(sx + 4, sy);
        ctx.lineTo(sx, sy + 4);
        ctx.lineTo(sx - 4, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Live vertical vernier sweep line
    if (rawPhaseMs >= minMs && rawPhaseMs <= maxMs) {
      const vx = Math.round(sweepX) + 0.5;
      ctx.save();
      ctx.strokeStyle = rgba(theme.ink, 0.72);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(vx, plotY - 3);
      ctx.lineTo(vx, plotY + plotH);
      ctx.stroke();

      // Top drafting vernier triangle
      ctx.fillStyle = theme.ink;
      ctx.beginPath();
      ctx.moveTo(vx, plotY + 1);
      ctx.lineTo(vx - 3.5, plotY - 5);
      ctx.lineTo(vx + 3.5, plotY - 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 7. 5-point golden star at delivered winning bid once revealed
    const isRevealed =
      delivered &&
      (rawPhaseMs >= delivered.revealMs ||
        replayState?.phase === 'SEAL' ||
        replayState?.phase === 'CHAIN');

    if (isRevealed) {
      const wx = Math.max(plotX + 4, Math.min(plotX + plotW - 4, xOf(delivered.revealMs)));
      const wy = Math.max(plotY + 4, Math.min(plotY + plotH - 4, yOf(delivered.eth)));

      ctx.save();
      // Outer crisp ring
      ctx.strokeStyle = rgba(theme.gold, 0.65);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(wx, wy, 7.5, 0, Math.PI * 2);
      ctx.stroke();

      // 5-point golden star
      drawFivePointStar(ctx, wx, wy, 5.5, 2.4);
      ctx.fillStyle = theme.gold;
      ctx.fill();
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();
    }

    // 8. Interactive hover crosshair readout
    if (
      hoverPos &&
      hoverPos.x >= plotX &&
      hoverPos.x <= plotX + plotW &&
      hoverPos.y >= plotY &&
      hoverPos.y <= plotY + plotH
    ) {
      const hx = Math.round(hoverPos.x) + 0.5;
      const hoverMs = minMs + ((hoverPos.x - plotX) / plotW) * (maxMs - minMs);

      ctx.save();
      ctx.strokeStyle = rgba(theme.ink, 0.35);
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(hx, plotY);
      ctx.lineTo(hx, plotY + plotH);
      ctx.stroke();
      ctx.restore();

      // Find top active builder at hoverMs
      let bestName = null;
      let bestEth = 0;
      for (const b of ditherSeries) {
        const v = evalStepValue(b.points, Math.min(hoverMs, sweepMs));
        if (v > bestEth) {
          bestEth = v;
          bestName = b.name;
        }
      }
      if (bestName) {
        const secStr = `${hoverMs >= 0 ? '+' : ''}${(hoverMs / 1000).toFixed(1)}s`;
        const readout = `${secStr} · ${bestName} ${formatYVal(bestEth)}`;
        ctx.save();
        ctx.font = "700 8.5px 'JetBrains Mono', 'SF Mono', ui-monospace, monospace";
        const tw = ctx.measureText(readout).width + 8;
        const bx = Math.min(plotX + plotW - tw, Math.max(plotX, hx - tw / 2));
        const by = plotY + 1;
        ctx.fillStyle = theme.isDark ? '#081426' : '#F3EEE0';
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 1;
        ctx.fillRect(bx, by, tw, 13);
        ctx.strokeRect(bx, by, tw, 13);
        ctx.fillStyle = theme.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(readout, bx + 4, by + 6.5);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function handlePointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    hoverPos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    draw();
  }

  function handlePointerLeave() {
    hoverPos = null;
    draw();
  }

  function handleClick(e) {
    if (!onSoloBuilder || series.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const pad = getPad();
    const plotX = pad.left;
    const plotY = pad.top;
    const plotW = Math.max(20, width - pad.left - pad.right);
    const plotH = Math.max(20, height - pad.top - pad.bottom);
    if (px < plotX || px > plotX + plotW || py < plotY || py > plotY + plotH) return;

    const { minMs, maxMs, maxEth } = getDomain();
    const clickMs = minMs + ((px - plotX) / plotW) * (maxMs - minMs);
    const yOf = (eth) => plotY + plotH - (Math.max(0, eth) / maxEth) * plotH;

    let closest = null;
    let closestDist = 14;
    for (const b of series) {
      const val = evalStepValue(b.points, clickMs);
      if (val <= 0) continue;
      const dist = Math.abs(yOf(val) - py);
      if (dist < closestDist) {
        closestDist = dist;
        closest = b.name;
      }
    }
    if (closest) {
      onSoloBuilder(soloBuilder === closest ? null : closest);
    }
  }

  function handleWindowResize() {
    requestAnimationFrame(() => resize());
  }

  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  canvas.addEventListener('click', handleClick);
  window.addEventListener('resize', handleWindowResize);
  window.addEventListener('orientationchange', handleWindowResize);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  resize();

  return {
    setAuction(nextAuction) {
      auction = nextAuction || null;
      series = normalizeBuilderSeries(auction);
      delivered = getDeliveredInfo(auction);
      draw();
    },
    setReplayState(nextState) {
      if (!nextState) return;
      replayState = nextState;
      draw();
    },
    setEthUsd(price) {
      if (Number.isFinite(price) && price > 0) {
        ethUsd = price;
        if (unit === 'usd') draw();
      }
    },
    setUnit(nextUnit) {
      unit = nextUnit === 'usd' ? 'usd' : 'eth';
      draw();
    },
    setSoloBuilder(name) {
      soloBuilder = name || null;
      draw();
    },
    setTheme(nextTheme) {
      themeName = nextTheme === 'blueprint' ? 'blueprint' : 'paper';
      draw();
    },
    resize,
    destroy() {
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('click', handleClick);
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('orientationchange', handleWindowResize);
      if (ro) ro.disconnect();
    },
  };
}
