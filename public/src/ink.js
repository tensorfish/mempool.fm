// Procedural dip-pen ink, misregistered matte watercolor wash, cotton/cyanotype paper tooth,
// stippled sunbursts, 4x4 ordered Bayer dithering, 90-degree architectural circuit rails,
// and Swiss/Marathon stenciled telemetry pills.

import { getActiveTheme, getActiveThemeName, THEMES } from './themes.js';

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

// Generate and cache seamless cotton-rag paper or archival cyanotype blueprint grain tile per theme.
export function createPaperPattern(ctx, themeName = getActiveThemeName()) {
  const key = themeName === 'blueprint' ? 'blueprint' : 'paper';
  if (patternCache.has(key)) {
    return patternCache.get(key);
  }

  const theme = THEMES[key];
  const size = 256;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');

  octx.fillStyle = theme.bg;
  octx.fillRect(0, 0, size, size);

  if (key === 'paper') {
    // Warm mottled watercolor-paper tone clouds
    for (let i = 0; i < 42; i++) {
      const x = hash1D(i * 3.1 + 1) * size;
      const y = hash1D(i * 5.7 + 2) * size;
      const r = 18 + hash1D(i * 7.3 + 3) * 34;
      const g = octx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(214, 198, 165, 0.085)' : 'rgba(255, 252, 244, 0.095)');
      g.addColorStop(1, 'rgba(243, 238, 224, 0)');
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(x, y, r, 0, Math.PI * 2);
      octx.fill();
    }

    // Fine cotton tooth & tiny organic flecks
    const img = octx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const px = i >> 2;
      const n = (hash1D(px * 0.73 + 11.4) - 0.5) * 9;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * 0.95));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n * 0.85));
    }
    octx.putImageData(img, 0, 0);

    // Faint cellulose paper fibers
    octx.strokeStyle = 'rgba(130, 114, 92, 0.075)';
    octx.lineWidth = 0.7;
    for (let i = 0; i < 38; i++) {
      const x = hash1D(i * 13.7 + 5) * size;
      const y = hash1D(i * 19.1 + 9) * size;
      const ang = hash1D(i * 23.3) * Math.PI * 2;
      const len = 4 + hash1D(i * 29.9) * 8;
      octx.beginPath();
      octx.moveTo(x, y);
      octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      octx.stroke();
    }
  } else {
    // Archival Cyanotype Blueprint indigo wash clouds
    for (let i = 0; i < 36; i++) {
      const x = hash1D(i * 4.3 + 2) * size;
      const y = hash1D(i * 6.9 + 5) * size;
      const r = 22 + hash1D(i * 8.1 + 3) * 44;
      const g = octx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(58, 166, 216, 0.07)' : 'rgba(6, 16, 32, 0.14)');
      g.addColorStop(1, 'rgba(14, 33, 58, 0)');
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(x, y, r, 0, Math.PI * 2);
      octx.fill();
    }

    // Subtle sensitized rag grain
    const img = octx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const px = i >> 2;
      const n = (hash1D(px * 0.79 + 19.2) - 0.5) * 7.5;
      d[i] = Math.min(255, Math.max(0, d[i] + n * 0.8));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * 0.9));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
    }
    octx.putImageData(img, 0, 0);

    // Crisp architectural drafting grid (major 64px, minor 16px, registration crosses)
    octx.strokeStyle = 'rgba(243, 237, 224, 0.045)';
    octx.lineWidth = 1;
    for (let g = 0; g < size; g += 16) {
      octx.beginPath();
      octx.moveTo(g + 0.5, 0);
      octx.lineTo(g + 0.5, size);
      octx.stroke();
      octx.beginPath();
      octx.moveTo(0, g + 0.5);
      octx.lineTo(size, g + 0.5);
      octx.stroke();
    }

    octx.strokeStyle = 'rgba(243, 237, 224, 0.10)';
    for (let g = 0; g < size; g += 64) {
      octx.beginPath();
      octx.moveTo(g + 0.5, 0);
      octx.lineTo(g + 0.5, size);
      octx.stroke();
      octx.beginPath();
      octx.moveTo(0, g + 0.5);
      octx.lineTo(size, g + 0.5);
      octx.stroke();
    }

    // Delicate white-chalk rag fibers
    octx.strokeStyle = 'rgba(243, 237, 224, 0.04)';
    octx.lineWidth = 0.65;
    for (let i = 0; i < 24; i++) {
      const x = hash1D(i * 17.3 + 4) * size;
      const y = hash1D(i * 21.7 + 8) * size;
      const ang = hash1D(i * 27.1) * Math.PI * 2;
      const len = 4 + hash1D(i * 31.3) * 7;
      octx.beginPath();
      octx.moveTo(x, y);
      octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      octx.stroke();
    }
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
    for (let d = 0; d < dashes; d++) {
      const a = rot + (d / dashes) * Math.PI * 2 + (hash1D(seed * 19 + rIdx * 31 + d) - 0.5) * 0.08;
      const rJitter = (hash1D(seed * 7 + rIdx * 13 + d * 2) - 0.5) * 2.2;
      const r0 = r + rJitter;
      const r1 = r0 + dashLen * (0.75 + hash1D(seed + d * 5.3) * 0.5);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// 4x4 Ordered Bayer Matrix Dithered Rectangle (dither-kit craft for gas bars, candidate blocks, quarry depth)
export function drawDitherRect(ctx, x, y, w, h, density01, color = null, cellSize = 3, opts = {}) {
  if (w <= 0 || h <= 0) return;
  const density = Math.max(0, Math.min(1, density01));
  if (density <= 0.01) return;

  const theme = getActiveTheme();
  const fill = color || theme.ink;
  const alpha = opts.alpha ?? 0.85;
  const gradient = opts.gradient || 'flat'; // 'flat' | 'vertical' | 'vertical-inv' | 'horizontal'
  const cs = Math.max(2, Math.round(cellSize));

  const cols = Math.ceil(w / cs);
  const rows = Math.ceil(h / cs);
  const startX = Math.floor(x);
  const startY = Math.floor(y);

  ctx.save();
  ctx.fillStyle = fill;
  ctx.globalAlpha = alpha;

  // Clip strictly to target rect so fractional edges stay razor-clean
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  for (let row = 0; row < rows; row++) {
    const bayerRow = BAYER_4X4[row & 3];
    const py = startY + row * cs;
    let rowDensity = density;
    if (gradient === 'vertical') {
      rowDensity = density * (0.3 + 0.7 * (row / Math.max(1, rows - 1)));
    } else if (gradient === 'vertical-inv') {
      rowDensity = density * (1 - 0.7 * (row / Math.max(1, rows - 1)));
    }

    for (let col = 0; col < cols; col++) {
      let localDensity = rowDensity;
      if (gradient === 'horizontal') {
        localDensity = density * (0.25 + 0.75 * (col / Math.max(1, cols - 1)));
      }
      const threshold = (bayerRow[col & 3] + 0.5) / 16;
      if (localDensity > threshold) {
        ctx.fillRect(startX + col * cs, py, cs - 0.35, cs - 0.35);
      }
    }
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
  ctx.font = `${fontWeight} ${fontSize}px "IBM Plex Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
  const str = String(text ?? '');
  const metrics = ctx.measureText(str);
  const dotSpace = dotColor ? fontSize * 0.85 + 3 : 0;
  const textW = metrics.width + str.length * fontSize * letterSpacing * 0.35;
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
