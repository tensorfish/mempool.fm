// Procedural dip-pen ink, misregistered matte watercolor wash, cotton/cyanotype paper tooth,
// stippled sunbursts, 4x4 ordered Bayer dithering, 90-degree architectural circuit rails,
// and Swiss/Marathon stenciled telemetry pills.

import { getActiveTheme, getActiveThemeName, resolveThemeName, THEMES } from './themes.js';

function hexToRgbTuple(hex) {
  const clean = String(hex || '#1C1B1A').replace('#', '');
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean;
  return [
    parseInt(full.slice(0, 2), 16) || 28,
    parseInt(full.slice(2, 4), 16) || 27,
    parseInt(full.slice(4, 6), 16) || 26,
  ];
}

function rgbaHex(hex, alpha) {
  const [r, g, b] = hexToRgbTuple(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Backward-compatible dynamic proxy exposing the active theme's pigment tokens
export const PALETTE = new Proxy(THEMES.paper, {
  get(_target, prop) {
    const t = getActiveTheme();
    if (prop in t) return t[prop];
    return THEMES.paper[prop];
  },
});

// 4x4 Bayer ordered dithering matrix normalized to [0..15] / 16
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const patternCache = new Map();
const ditherPatternCache = new Map();
const textWidthCache = new Map();

const MAX_DITHER_PATTERNS = 256;
const MAX_TEXT_CACHE = 500;

// Cached text width lookup so 60fps stencil tags & labels never repeatedly trigger font shaping
export function measureTextFast(ctx, text, font = null) {
  const str = String(text ?? '');
  const f = font || ctx.font;
  const key = `${f}\0${str}`;
  const hit = textWidthCache.get(key);
  if (hit !== undefined) return hit;

  let w;
  if (font && ctx.font !== font) {
    const prev = ctx.font;
    ctx.font = font;
    w = ctx.measureText(str).width;
    ctx.font = prev;
  } else {
    w = ctx.measureText(str).width;
  }

  if (textWidthCache.size >= MAX_TEXT_CACHE) {
    textWidthCache.clear();
  }
  textWidthCache.set(key, w);
  return w;
}

function getBayerPattern(ctx, fill, cs, level) {
  const key = `${fill}|${cs}|${level}`;
  let pat = ditherPatternCache.get(key);
  if (pat !== undefined) return pat;

  if (typeof document === 'undefined') return null;
  const tileSize = 4 * cs;
  const off = document.createElement('canvas');
  off.width = tileSize;
  off.height = tileSize;
  const octx = off.getContext('2d');
  octx.fillStyle = fill;

  const dotSize = Math.max(1, cs - 0.35);
  const density = level / 16;
  for (let row = 0; row < 4; row++) {
    const bayerRow = BAYER_4X4[row];
    for (let col = 0; col < 4; col++) {
      if (density > (bayerRow[col] + 0.5) / 16) {
        octx.fillRect(col * cs, row * cs, dotSize, dotSize);
      }
    }
  }

  pat = ctx.createPattern(off, 'repeat');
  if (ditherPatternCache.size >= MAX_DITHER_PATTERNS) {
    // Evict oldest entry (FIFO Map order)
    const firstKey = ditherPatternCache.keys().next().value;
    ditherPatternCache.delete(firstKey);
  }
  ditherPatternCache.set(key, pat);
  return pat;
}

// Fast deterministic hash for stable hand-drawn jitter (no flickering at rest).
export function hash1D(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function noise1D(x, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1D(i + seed * 57.3) * 2 - 1;
  const b = hash1D(i + 1 + seed * 57.3) * 2 - 1;
  return a + (b - a) * u;
}

// Generate and cache seamless cotton/washi rag paper or archival dark drafting-grid grain tile per theme.
export function createPaperPattern(ctx, themeName = getActiveThemeName()) {
  const key = resolveThemeName(themeName);
  if (patternCache.has(key)) {
    return patternCache.get(key);
  }

  const theme = THEMES[key] || THEMES.paper;
  const baseBg = theme.paper || theme.bg;
  const warmBg = theme.paperWarm || theme.bgWarm || baseBg;
  const size = 256;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');

  octx.fillStyle = baseBg;
  octx.fillRect(0, 0, size, size);

  if (!theme.isDark) {
    // Light archival rag (Cotton Paper, Kyoto Washi, Flexoki Linen): warm mottled tone clouds
    for (let i = 0; i < 42; i++) {
      const x = hash1D(i * 3.1 + 1) * size;
      const y = hash1D(i * 5.7 + 2) * size;
      const r = 18 + hash1D(i * 7.3 + 3) * 34;
      const g = octx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? rgbaHex(warmBg, 0.24) : rgbaHex('#FFFFFF', 0.11));
      g.addColorStop(1, rgbaHex(baseBg, 0));
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(x, y, r, 0, Math.PI * 2);
      octx.fill();
    }

    // Fine cotton / washi tooth & tiny organic flecks
    const img = octx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const px = i >> 2;
      const n = (hash1D(px * 0.73 + 11.4) - 0.5) * 8.5;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * 0.95));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n * 0.88));
    }
    octx.putImageData(img, 0, 0);

    // Faint cellulose rag fibers tinted from theme umber
    octx.strokeStyle = rgbaHex(theme.umber, 0.085);
    octx.lineWidth = 0.7;
    octx.beginPath();
    for (let i = 0; i < 38; i++) {
      const x = hash1D(i * 13.7 + 5) * size;
      const y = hash1D(i * 19.1 + 9) * size;
      const ang = hash1D(i * 23.3) * Math.PI * 2;
      const len = 4 + hash1D(i * 29.9) * 8;
      octx.moveTo(x, y);
      octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    }
    octx.stroke();
  } else {
    // Dark archival drafting ground (Cyanotype, Marathon HUD, Velvet Gold): subtle tonal wash clouds
    const accentWash = key === 'obsidian' ? theme.ochre : key === 'plum' ? theme.plum : theme.cobalt;
    for (let i = 0; i < 36; i++) {
      const x = hash1D(i * 4.3 + 2) * size;
      const y = hash1D(i * 6.9 + 5) * size;
      const r = 22 + hash1D(i * 8.1 + 3) * 44;
      const g = octx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? rgbaHex(accentWash, 0.055) : rgbaHex(warmBg, 0.24));
      g.addColorStop(1, rgbaHex(baseBg, 0));
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(x, y, r, 0, Math.PI * 2);
      octx.fill();
    }

    // Subtle sensitized rag tooth
    const img = octx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const px = i >> 2;
      const n = (hash1D(px * 0.79 + 19.2) - 0.5) * 7.2;
      d[i] = Math.min(255, Math.max(0, d[i] + n * 0.85));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * 0.90));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
    }
    octx.putImageData(img, 0, 0);

    // Crisp architectural drafting grid (minor 16px, major 64px)
    octx.strokeStyle = rgbaHex(theme.ink, 0.042);
    octx.lineWidth = 1;
    octx.beginPath();
    for (let g = 0; g < size; g += 16) {
      octx.moveTo(g + 0.5, 0);
      octx.lineTo(g + 0.5, size);
      octx.moveTo(0, g + 0.5);
      octx.lineTo(size, g + 0.5);
    }
    octx.stroke();

    octx.strokeStyle = rgbaHex(theme.ink, 0.095);
    octx.beginPath();
    for (let g = 0; g < size; g += 64) {
      octx.moveTo(g + 0.5, 0);
      octx.lineTo(g + 0.5, size);
      octx.moveTo(0, g + 0.5);
      octx.lineTo(size, g + 0.5);
    }
    octx.stroke();

    // Delicate chalk rag fibers
    octx.strokeStyle = rgbaHex(theme.ink, 0.038);
    octx.lineWidth = 0.65;
    octx.beginPath();
    for (let i = 0; i < 24; i++) {
      const x = hash1D(i * 17.3 + 4) * size;
      const y = hash1D(i * 21.7 + 8) * size;
      const ang = hash1D(i * 27.1) * Math.PI * 2;
      const len = 4 + hash1D(i * 31.3) * 7;
      octx.moveTo(x, y);
      octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    }
    octx.stroke();
  }

  const pattern = ctx.createPattern(off, 'repeat');
  patternCache.set(key, pattern);
  return pattern;
}

// Subdivide a polyline and apply organic hand-tremolo perpendicular jitter.
export function wobblyPoints(pts, {
  closed = false,
  step = 6,
  wobble = 0.9,
  seed = 1,
  boilFrame = 0,
} = {}) {
  const out = [];
  const count = closed ? pts.length : pts.length - 1;
  const fSeed = seed + boilFrame * 31.7;
  let distAcc = 0;

  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const segs = Math.max(1, Math.round(len / step));
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const edgeFade = closed ? 1 : Math.sin(Math.min(1, (i + t) / count) * Math.PI);
      const jitter = noise1D((distAcc + t * len) * 0.14, fSeed) * wobble * (closed ? 1 : (0.35 + 0.65 * edgeFade));
      out.push({ x: px + nx * jitter, y: py + ny * jitter });
    }
    distAcc += len;
  }
  if (!closed && pts.length > 0) {
    out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
  }
  return out;
}

// Draw a brittle fine-nib soot/drafting ink stroke with subtle pressure variation.
export function drawInkPath(ctx, pts, {
  closed = false,
  color = null,
  lineWidth = 1.45,
  alpha = 0.92,
  wobble = 0.85,
  step = 6,
  seed = 1,
  boilFrame = 0,
  doublePass = false,
  dash = null,
} = {}) {
  if (!pts || pts.length < 2) return;
  const wp = wobble > 0.02
    ? wobblyPoints(pts, { closed, step, wobble, seed, boilFrame })
    : pts;
  if (wp.length < 2) return;

  const theme = getActiveTheme();
  const strokeColor = color || theme.ink;

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = alpha;
  if (dash) ctx.setLineDash(dash);

  const trace = (list) => {
    ctx.beginPath();
    ctx.moveTo(list[0].x, list[0].y);
    for (let i = 1; i < list.length - 1; i++) {
      const mx = (list[i].x + list[i + 1].x) * 0.5;
      const my = (list[i].y + list[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(list[i].x, list[i].y, mx, my);
    }
    const last = list[list.length - 1];
    ctx.lineTo(last.x, last.y);
    if (closed) ctx.closePath();
    ctx.stroke();
  };

  trace(wp);

  if (doublePass) {
    const wp2 = wobblyPoints(pts, {
      closed,
      step: step + 2,
      wobble: wobble * 1.15,
      seed: seed + 99,
      boilFrame,
    });
    ctx.globalAlpha = alpha * 0.32;
    ctx.lineWidth = lineWidth * 0.7;
    trace(wp2);
  }
  ctx.restore();
}

// Draw a matte watercolor/gouache wash shape with theme-aware blend, granulation & soft dry rim.
export function drawWashShape(ctx, pts, {
  color = null,
  deepColor = null,
  alpha = 0.78,
  offsetX = 0,
  offsetY = 0,
  wobble = 1.5,
  step = 7,
  seed = 7,
  boilFrame = 0,
  multiply = null,
  edgeBleed = true,
  fast = false,
} = {}) {
  if (!pts || pts.length < 3) return;
  const wp = wobblyPoints(pts, { closed: true, step, wobble, seed, boilFrame });
  if (wp.length < 3) return;

  const theme = getActiveTheme();
  const fillColor = color || theme.taupe;
  const useMultiply = multiply === null ? !theme.isDark : (multiply && !theme.isDark);

  ctx.save();
  ctx.translate(offsetX, offsetY);
  if (useMultiply) ctx.globalCompositeOperation = 'multiply';

  const makePath = (list) => {
    ctx.beginPath();
    ctx.moveTo(list[0].x, list[0].y);
    for (let i = 1; i < list.length; i++) {
      const curr = list[i];
      const next = list[(i + 1) % list.length];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    ctx.closePath();
  };

  makePath(wp);
  ctx.fillStyle = fillColor;
  ctx.globalAlpha = alpha;
  ctx.fill();

  if (!fast) {
    // Second slightly offset thin glaze for authentic hand-brushed uneven gouache density
    const wp2 = wobblyPoints(pts, {
      closed: true,
      step: step + 3,
      wobble: wobble * 1.3,
      seed: seed + 41,
      boilFrame,
    });
    ctx.save();
    ctx.translate(0.9, 0.7);
    makePath(wp2);
    ctx.fillStyle = deepColor || fillColor;
    ctx.globalAlpha = alpha * 0.28;
    ctx.fill();
    ctx.restore();
  }

  if (edgeBleed) {
    makePath(wp);
    ctx.strokeStyle = deepColor || fillColor;
    ctx.lineWidth = 1.25;
    ctx.globalAlpha = alpha * 0.22;
    ctx.stroke();
  }

  ctx.restore();
}

// Draw a stippled concentric sunburst (the signature saffron/tangerine mural motif).
export function drawStippledSunburst(ctx, x, y, maxR, {
  color = null,
  rings = 6,
  alpha = 0.75,
  seed = 1,
  phase = 0,
  ringScale = 1,
} = {}) {
  const theme = getActiveTheme();
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color || theme.ochre;
  ctx.lineCap = 'round';

  for (let rIdx = 0; rIdx < rings; rIdx++) {
    const frac = (rIdx + 1) / rings;
    const r = maxR * frac * ringScale;
    if (r < 3) continue;
    const dashes = Math.max(8, Math.round(r * 0.65));
    const dashLen = 3.2 + frac * 2.8;
    ctx.lineWidth = 1.15 + (1 - frac) * 0.55;
    ctx.globalAlpha = alpha * (0.95 - frac * 0.2);

    const rot = phase * (rIdx % 2 === 0 ? 1 : -0.7) + hash1D(seed + rIdx * 3.1) * Math.PI;
    // Batch every dash in the ring into ONE path & ONE stroke (~30x faster!)
    ctx.beginPath();
    for (let d = 0; d < dashes; d++) {
      const a = rot + (d / dashes) * Math.PI * 2 + (hash1D(seed * 19 + rIdx * 31 + d) - 0.5) * 0.08;
      const rJitter = (hash1D(seed * 7 + rIdx * 13 + d * 2) - 0.5) * 2.2;
      const r0 = r + rJitter;
      const r1 = r0 + dashLen * (0.75 + hash1D(seed + d * 5.3) * 0.5);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.moveTo(ca * r0, sa * r0);
      ctx.lineTo(ca * r1, sa * r1);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// 4x4 Ordered Bayer Matrix Dithered Rectangle backed by 4*cs x 4*cs CanvasPattern tile cache (~400x faster!)
export function drawDitherRect(ctx, x, y, w, h, density01, color = null, cellSize = 3, opts = {}) {
  if (w <= 0 || h <= 0) return;
  const density = Math.max(0, Math.min(1, density01));
  if (density <= 0.01) return;

  const theme = getActiveTheme();
  const fill = color || theme.ink;
  const alpha = opts.alpha ?? 0.85;
  const gradient = opts.gradient || 'flat'; // 'flat' | 'vertical' | 'vertical-inv' | 'horizontal'
  const cs = Math.max(2, Math.round(cellSize));

  ctx.save();
  ctx.globalAlpha = alpha;

  const fillBand = (bx, by, bw, bh, localDensity) => {
    if (bw <= 0 || bh <= 0) return;
    const level = Math.max(1, Math.min(16, Math.round(localDensity * 16)));
    const pat = getBayerPattern(ctx, fill, cs, level);
    ctx.fillStyle = pat || fill;
    ctx.fillRect(bx, by, bw, bh);
  };

  if (gradient === 'flat') {
    fillBand(x, y, w, h, density);
  } else if (gradient === 'vertical' || gradient === 'vertical-inv') {
    const bands = 4;
    const bandH = h / bands;
    for (let b = 0; b < bands; b++) {
      const frac = (b + 0.5) / bands;
      const mult = gradient === 'vertical' ? (0.32 + 0.68 * frac) : (1 - 0.68 * frac);
      const y0 = y + b * bandH;
      const bh = b === bands - 1 ? Math.max(0, y + h - y0) : Math.min(y + h - y0, Math.ceil(bandH));
      fillBand(x, y0, w, bh, density * mult);
    }
  } else if (gradient === 'horizontal') {
    const bands = 4;
    const bandW = w / bands;
    for (let b = 0; b < bands; b++) {
      const frac = (b + 0.5) / bands;
      const mult = 0.28 + 0.72 * frac;
      const x0 = x + b * bandW;
      const bw = b === bands - 1 ? Math.max(0, x + w - x0) : Math.min(x + w - x0, Math.ceil(bandW));
      fillBand(x0, y, bw, h, density * mult);
    }
  } else {
    fillBand(x, y, w, h, density);
  }

  ctx.restore();
}

// Crisp 90-degree orthogonal architectural ink rail (pbs.foundation inspired) with animated ink-bead pulses.
export function drawCircuitRail(ctx, points, opts = {}) {
  if (!points || points.length < 2) return;
  const theme = getActiveTheme();
  const {
    color = theme.inkSoft,
    activeColor = theme.ochre,
    lineWidth = 1.25,
    alpha = 0.55,
    active = false,
    dashed = false,
    time = 0,
    pulseCount = 0,
    pulseSpeed = 0.45,
    pulsePhase = 0,
    pulseRadius = 2.6,
    showEndpoints = true,
    cornerRadius = 5,
  } = opts;

  // Compute segment lengths for pulse interpolation
  const segs = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 0.01) {
      segs.push({ a, b, len, start: totalLen });
      totalLen += len;
    }
  }
  if (totalLen < 0.1) return;

  ctx.save();
  ctx.strokeStyle = active ? activeColor : color;
  ctx.lineWidth = active ? lineWidth + 0.55 : lineWidth;
  ctx.globalAlpha = active ? Math.min(1, alpha + 0.32) : alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (dashed) ctx.setLineDash([4, 4]);

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(cornerRadius, d1 * 0.45, d2 * 0.45);
    if (r > 0.5) {
      ctx.arcTo(curr.x, curr.y, next.x, next.y, r);
    } else {
      ctx.lineTo(curr.x, curr.y);
    }
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();

  if (dashed) ctx.setLineDash([]);

  // Architectural junction solder pins at endpoints
  if (showEndpoints) {
    ctx.fillStyle = active ? activeColor : color;
    ctx.globalAlpha = active ? 0.92 : alpha * 0.85;
    for (const pt of [points[0], last]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Animated marching ink-beads along the rail
  const count = pulseCount > 0 ? pulseCount : (active ? 2 : 0);
  if (count > 0) {
    const sampleAt = (dist) => {
      for (const s of segs) {
        if (dist <= s.start + s.len) {
          const u = (dist - s.start) / s.len;
          return {
            x: s.a.x + (s.b.x - s.a.x) * u,
            y: s.a.y + (s.b.y - s.a.y) * u,
          };
        }
      }
      return last;
    };

    for (let i = 0; i < count; i++) {
      const frac = ((time * pulseSpeed + pulsePhase + i / count) % 1 + 1) % 1;
      const p = sampleAt(frac * totalLen);
      const pTrail = sampleAt(Math.max(0, frac * totalLen - 8));

      // Subtle trailing tail
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = Math.max(1.5, lineWidth + 0.8);
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(pTrail.x, pTrail.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // Crisp bead core
      ctx.fillStyle = activeColor;
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pulseRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = theme.bg;
      ctx.lineWidth = 0.8;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
    }
  }

  ctx.restore();
}

// Swiss / Marathon monospace micro-pill stencil (1px ink border, tabular numerals, zero fuzzy shadows).
export function drawStenciledTag(ctx, x, y, text, opts = {}) {
  const theme = getActiveTheme();
  const {
    fontSize = 10,
    fontWeight = 600,
    bg = theme.surface,
    fg = theme.ink,
    borderColor = theme.ink,
    dotColor = null,
    align = 'left', // 'left' | 'center' | 'right'
    paddingX = 6,
    paddingY = 3,
    chamfer = 3,
    alpha = 1,
    borderAlpha = 0.82,
    letterSpacing = 0.04,
  } = opts;

  ctx.save();
  ctx.globalAlpha = alpha;
  const fontStr = `${fontWeight} ${fontSize}px "IBM Plex Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.font = fontStr;
  const str = String(text ?? '');
  const measuredW = measureTextFast(ctx, str, fontStr);
  const dotSpace = dotColor ? fontSize * 0.85 + 3 : 0;
  const textW = measuredW + str.length * fontSize * letterSpacing * 0.35;
  const w = Math.ceil(textW + paddingX * 2 + dotSpace);
  const h = Math.ceil(fontSize + paddingY * 2 + 2);

  let rx = x;
  if (align === 'center') rx = x - w * 0.5;
  else if (align === 'right') rx = x - w;
  const ry = y - h * 0.5;

  const c = Math.min(chamfer, h * 0.35);

  const traceTag = () => {
    ctx.beginPath();
    ctx.moveTo(rx + c, ry);
    ctx.lineTo(rx + w - c, ry);
    ctx.lineTo(rx + w, ry + c);
    ctx.lineTo(rx + w, ry + h - c);
    ctx.lineTo(rx + w - c, ry + h);
    ctx.lineTo(rx + c, ry + h);
    ctx.lineTo(rx, ry + h - c);
    ctx.lineTo(rx, ry + c);
    ctx.closePath();
  };

  // Matte fill
  traceTag();
  ctx.fillStyle = bg;
  ctx.fill();

  // Crisp 1px architectural border
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.globalAlpha = alpha * borderAlpha;
  ctx.stroke();

  // Optional status pigment dot
  ctx.globalAlpha = alpha;
  if (dotColor) {
    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(rx + paddingX + 3.2, ry + h * 0.5, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Monospace tabular label
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, rx + paddingX + dotSpace, ry + h * 0.5 + 0.5);

  ctx.restore();
  return { x: rx, y: ry, w, h };
}
