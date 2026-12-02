// Museum-grade archival themes and deterministic Ethereum PBS builder pigments
// for mempool.fm: Sunlit Australian Cotton Rag ('paper') & Archival Cyanotype ('blueprint').

export const THEMES = {
  paper: {
    name: 'paper',
    label: 'PAPER',
    isDark: false,
    washBlend: 'multiply',

    // Ground & surfaces
    bg: '#F3EEE0',
    bgWarm: '#EFE8D5',
    surface: '#F7F3E8',
    surfaceAlt: '#EAE2CE',
    chamberBg: 'rgba(247, 243, 232, 0.80)',
    railBg: 'rgba(243, 238, 224, 0.72)',

    // Ink & architectural rules
    ink: '#1C1B1A',
    inkSoft: '#2E2A27',
    inkMuted: '#6A5F56',
    rule: 'rgba(28, 27, 26, 0.16)',
    ruleStrong: 'rgba(28, 27, 26, 0.36)',

    // Gouache mural pigments
    ochre: '#E4BC30',
    ochreSoft: '#DFBE4A',
    tangerine: '#DE6E27',
    peach: '#DFB08A',
    umber: '#745343',
    umberDark: '#593F33',
    gold: '#E2BA1E',
    taupe: '#8E756B',
    taupeDeep: '#6B554D',
    wing: '#5B4942',
    wingDeep: '#3A2E2A',
    belly: '#F7F3E8',
    cobalt: '#1A549E',
    plum: '#3E1C36',
    verdigris: '#2B7A5B',
    vermilion: '#C8402C',

    // Stage & chain accents
    groundWash: '#C7B69B',
    blockFill: '#221E1C',
    blockFillSoft: '#352E2A',
    blockInk: '#F3EEE0',
    blockMuted: '#BFB3A2',
    shadowColor: '#593F33',
    glowTop: 'rgba(255, 251, 238, 0.24)',
    glowEdge: 'rgba(214, 200, 172, 0.16)',
  },

  blueprint: {
    name: 'blueprint',
    label: 'CYANOTYPE',
    isDark: true,
    washBlend: 'source-over',

    // Ground & surfaces
    bg: '#0E213A',
    bgWarm: '#132B4A',
    surface: '#152F52',
    surfaceAlt: '#1B3B66',
    chamberBg: 'rgba(13, 30, 54, 0.82)',
    railBg: 'rgba(10, 24, 44, 0.74)',

    // Ink & architectural rules
    ink: '#F3EDE0',
    inkSoft: '#DDD5C5',
    inkMuted: '#8CA8C7',
    rule: 'rgba(243, 237, 224, 0.22)',
    ruleStrong: 'rgba(243, 237, 224, 0.44)',

    // Archival cyanotype & chalk pigments
    ochre: '#E8C44A',
    ochreSoft: '#D7B74E',
    tangerine: '#F0784B',
    peach: '#6D9CC7',
    umber: '#1C3F68',
    umberDark: '#081426',
    gold: '#E8C44A',
    taupe: '#6E89A6',
    taupeDeep: '#4B6787',
    wing: '#365273',
    wingDeep: '#203652',
    belly: '#F3EDE0',
    cobalt: '#3AA6D8',
    plum: '#C96B9B',
    verdigris: '#4BD6A4',
    vermilion: '#F25F5C',

    // Stage & chain accents
    groundWash: '#081426',
    blockFill: '#081426',
    blockFillSoft: '#163459',
    blockInk: '#F3EDE0',
    blockMuted: '#8CA8C7',
    shadowColor: '#040B16',
    glowTop: 'rgba(58, 166, 216, 0.10)',
    glowEdge: 'rgba(4, 11, 22, 0.34)',
  },
};

const PAPER_BUILDER_COLORS = [
  '#C8402C', // 0: Vermilion (Titan)
  '#1A549E', // 1: Cobalt (BuilderNet)
  '#2B7A5B', // 2: Verdigris (Quasar)
  '#CF8A17', // 3: Deep Saffron (Eureka)
  '#6E2E64', // 4: Mulberry Plum (Beaver)
  '#B85A1E', // 5: Burnt Sienna (Rsync)
  '#276F8B', // 6: Prussian Teal (Bob / Bombora)
  '#5A6E2C', // 7: Moss Ochre (Other)
];

const BLUEPRINT_BUILDER_COLORS = [
  '#F25F5C', // 0: Coral Vermilion (Titan)
  '#4BC2F5', // 1: Cyan Wash (BuilderNet)
  '#4BD6A4', // 2: Mint Verdigris (Quasar)
  '#F0C94C', // 3: Antique Gold (Eureka)
  '#DF82B5', // 4: Plum-Rose (Beaver)
  '#F59351', // 5: Bright Coral (Rsync)
  '#8EA8FF', // 6: Periwinkle Chalk (Bob / Bombora)
  '#A8DD6A', // 7: Chartreuse Chalk (Other)
];

let activeThemeName = 'paper';

export function getActiveThemeName() {
  return activeThemeName;
}

export function getActiveTheme() {
  return THEMES[activeThemeName] || THEMES.paper;
}

export function setActiveTheme(name) {
  if (name === 'blueprint' || name === 'cyanotype') {
    activeThemeName = 'blueprint';
  } else {
    activeThemeName = 'paper';
  }
  return getActiveTheme();
}

// Export BUILDER_COLORS supporting both `BUILDER_COLORS.paper[i]` / `BUILDER_COLORS[theme][i]`
// AND direct active-theme indexing `BUILDER_COLORS[i % BUILDER_COLORS.length]`.
export const BUILDER_COLORS = {
  paper: PAPER_BUILDER_COLORS,
  blueprint: BLUEPRINT_BUILDER_COLORS,
  length: 8,
};

for (let i = 0; i < 8; i++) {
  Object.defineProperty(BUILDER_COLORS, i, {
    enumerable: false,
    get() {
      const list = activeThemeName === 'blueprint' ? BLUEPRINT_BUILDER_COLORS : PAPER_BUILDER_COLORS;
      return list[i];
    },
  });
}

// Deterministic builder-name -> color index mapping (mirrors backend conventions)
const KNOWN_BUILDER_PATTERNS = [
  { match: 'titan', idx: 0 },
  { match: 'buildernet', idx: 1 },
  { match: 'flashbots', idx: 1 },
  { match: 'quasar', idx: 2 },
  { match: 'eureka', idx: 3 },
  { match: 'beaver', idx: 4 },
  { match: 'rsync', idx: 5 },
  { match: 'bob', idx: 6 },
  { match: 'bombora', idx: 6 },
  { match: 'jetbldr', idx: 7 },
  { match: 'penguin', idx: 2 },
];

export function getBuilderColorIndex(nameOrIdx) {
  if (typeof nameOrIdx === 'number' && Number.isFinite(nameOrIdx)) {
    return ((Math.floor(nameOrIdx) % 8) + 8) % 8;
  }
  const s = String(nameOrIdx || '').toLowerCase();
  if (!s) return 7;
  for (const entry of KNOWN_BUILDER_PATTERNS) {
    if (s.includes(entry.match)) return entry.idx;
  }
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  }
  return ((hash % 8) + 8) % 8;
}

export function getBuilderColor(nameOrIdx, themeName = activeThemeName) {
  const palette = themeName === 'blueprint' ? BLUEPRINT_BUILDER_COLORS : PAPER_BUILDER_COLORS;
  const idx = getBuilderColorIndex(nameOrIdx);
  return palette[idx];
}

// Clean human-friendly short display label for builder tags & block pills
export function formatBuilderLabel(name, maxLen = 11) {
  if (!name) return 'VANILLA';
  const cleaned = String(name)
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u2728\uFE0F]/gu, '')
    .trim();
  if (!cleaned) return 'BUILDER';
  const upper = cleaned.toUpperCase();
  if (upper.length <= maxLen) return upper;
  return `${upper.slice(0, maxLen - 1)}…`;
}

export function formatBuilderMonogram(name) {
  const cleaned = String(name || 'ETH')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u2728\uFE0F]/gu, '')
    .trim();
  if (!cleaned) return 'ET';
  if (/titan/i.test(cleaned)) return 'TI';
  if (/buildernet/i.test(cleaned)) return 'BN';
  if (/quasar/i.test(cleaned)) return 'QS';
  if (/eureka/i.test(cleaned)) return 'EU';
  if (/beaver/i.test(cleaned)) return 'BV';
  if (/rsync/i.test(cleaned)) return 'RS';
  if (/flashbots/i.test(cleaned)) return 'FB';
  if (/bob/i.test(cleaned)) return 'BB';
  if (/bombora/i.test(cleaned)) return 'BM';
  return cleaned.slice(0, 2).toUpperCase();
}

// Archival transaction taxonomy palette, glyph, and micro-label per theme
const TX_KIND_META = {
  poison:   { glyph: '☠', label: 'POISON',  paper: '#C8402C', blueprint: '#F25F5C', notable: true },
  swap:     { glyph: '⇄', label: 'SWAP',    paper: '#1A549E', blueprint: '#4BC2F5', notable: true },
  exchange: { glyph: '⇄', label: 'CEX',     paper: '#C78A16', blueprint: '#F0C94C', notable: true },
  approval: { glyph: '✎', label: 'APPROVE', paper: '#6E2E64', blueprint: '#DF82B5', notable: true },
  token:    { glyph: '◉', label: 'TOKEN',   paper: '#2B7A5B', blueprint: '#4BD6A4', notable: true },
  blob:     { glyph: '◆', label: 'BLOB',    paper: '#0F6BA8', blueprint: '#3AA6D8', notable: true },
  mev:      { glyph: '⚡', label: 'MEV',     paper: '#DE6E27', blueprint: '#F0784B', notable: true },
  whale:    { glyph: '★', label: 'WHALE',   paper: '#9B5A16', blueprint: '#E8C44A', notable: true },
  defi:     { glyph: '◩', label: 'DEFI',    paper: '#276F78', blueprint: '#5CD0D6', notable: true },
  bridge:   { glyph: '⇶', label: 'BRIDGE',  paper: '#456789', blueprint: '#8EA8FF', notable: true },
  nft:      { glyph: '◈', label: 'NFT',     paper: '#8B3E6C', blueprint: '#E07BB5', notable: true },
  deploy:   { glyph: '⌘', label: 'DEPLOY',  paper: '#4A4338', blueprint: '#E8C44A', notable: true },
  transfer: { glyph: 'Ξ', label: 'ETH',     paper: '#8E756B', blueprint: '#8CA8C7', notable: false },
};

// Normalize legacy/alias kinds cleanly
export function normalizeTxKind(kind) {
  const k = String(kind || 'transfer').toLowerCase();
  if (k === 'dex') return 'swap';
  if (k === 'stable') return 'token';
  return k in TX_KIND_META ? k : 'transfer';
}

export const TX_KIND_STYLES = {
  paper: Object.fromEntries(
    Object.entries(TX_KIND_META).map(([k, v]) => [
      k,
      { kind: k, glyph: v.glyph, label: v.label, color: v.paper, notable: v.notable },
    ])
  ),
  blueprint: Object.fromEntries(
    Object.entries(TX_KIND_META).map(([k, v]) => [
      k,
      { kind: k, glyph: v.glyph, label: v.label, color: v.blueprint, notable: v.notable },
    ])
  ),
};

// Also attach active-theme direct property lookup (e.g. TX_KIND_STYLES.poison.color)
for (const k of Object.keys(TX_KIND_META)) {
  Object.defineProperty(TX_KIND_STYLES, k, {
    enumerable: true,
    get() {
      const mode = activeThemeName === 'blueprint' ? 'blueprint' : 'paper';
      return TX_KIND_STYLES[mode][k];
    },
  });
}

export function getTxKindStyle(kind, themeName = activeThemeName) {
  const norm = normalizeTxKind(kind);
  const mode = themeName === 'blueprint' ? 'blueprint' : 'paper';
  return TX_KIND_STYLES[mode][norm] || TX_KIND_STYLES[mode].transfer;
}

