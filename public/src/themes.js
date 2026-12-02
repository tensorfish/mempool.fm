// Museum-grade archival themes, deterministic Ethereum PBS builder pigments,
// and forensic transaction taxonomy palettes for mempool.fm.
// 6 curated themes: Cotton Paper, Cyanotype, Kyoto Washi, Flexoki Linen, Marathon HUD, Velvet Gold.

export const THEME_ORDER = ['paper', 'blueprint', 'matcha', 'terracotta', 'obsidian', 'plum'];

export const THEMES = {
  paper: {
    name: 'paper',
    label: 'Cotton Paper',
    shortLabel: 'PAPER',
    themeColor: '#F3EEE0',
    isDark: false,
    washBlend: 'multiply',

    // Ground & surfaces
    bg: '#F3EEE0',
    bgWarm: '#EFE8D5',
    paper: '#F3EEE0',
    paperWarm: '#EFE8D5',
    surface: '#F7F3E8',
    surfaceAlt: '#EAE2CE',
    chamberBg: 'rgba(247, 243, 232, 0.84)',
    railBg: 'rgba(243, 238, 224, 0.78)',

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
    umberDeep: '#593F33',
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
    blockText: '#F3EEE0',
    blockMuted: '#BFB3A2',
    shadowColor: '#593F33',
    glowTop: 'rgba(255, 251, 238, 0.24)',
    glowEdge: 'rgba(214, 200, 172, 0.16)',
  },

  blueprint: {
    name: 'blueprint',
    label: 'Cyanotype',
    shortLabel: 'CYAN',
    themeColor: '#0E213A',
    isDark: true,
    washBlend: 'source-over',

    // Ground & surfaces
    bg: '#0E213A',
    bgWarm: '#132B4A',
    paper: '#0E213A',
    paperWarm: '#132B4A',
    surface: '#152F52',
    surfaceAlt: '#1B3B66',
    chamberBg: 'rgba(13, 30, 54, 0.86)',
    railBg: 'rgba(10, 24, 44, 0.78)',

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
    umberDeep: '#081426',
    gold: '#E8C44A',
    taupe: '#6E89A6',
    taupeDeep: '#4B6787',
    wing: '#365273',
    wingDeep: '#203652',
    belly: '#F3EDE0',
    cobalt: '#44B6E8',
    plum: '#D47AA8',
    verdigris: '#4BD6A4',
    vermilion: '#F25F5C',

    // Stage & chain accents
    groundWash: '#081426',
    blockFill: '#081426',
    blockFillSoft: '#163459',
    blockInk: '#F3EDE0',
    blockText: '#F3EDE0',
    blockMuted: '#8CA8C7',
    shadowColor: '#040B16',
    glowTop: 'rgba(68, 182, 232, 0.10)',
    glowEdge: 'rgba(4, 11, 22, 0.34)',
  },

  matcha: {
    name: 'matcha',
    label: 'Kyoto Washi',
    shortLabel: 'WASHI',
    themeColor: '#E9EFE2',
    isDark: false,
    washBlend: 'multiply',

    // Ground & surfaces
    bg: '#E9EFE2',
    bgWarm: '#DFE7D6',
    paper: '#E9EFE2',
    paperWarm: '#DFE7D6',
    surface: '#F2F6EC',
    surfaceAlt: '#DCE5D2',
    chamberBg: 'rgba(242, 246, 236, 0.86)',
    railBg: 'rgba(233, 239, 226, 0.78)',

    // Ink & architectural rules
    ink: '#16241B',
    inkSoft: '#293D30',
    inkMuted: '#586D5C',
    rule: 'rgba(22, 36, 27, 0.16)',
    ruleStrong: 'rgba(22, 36, 27, 0.36)',

    // Kyoto sage-washi & sumi pigments
    ochre: '#C9A42C',
    ochreSoft: '#D1B348',
    tangerine: '#D9532F',
    peach: '#C6B08E',
    umber: '#536854',
    umberDark: '#3A4C3C',
    umberDeep: '#3A4C3C',
    gold: '#C9A42C',
    taupe: '#6D7F6E',
    taupeDeep: '#4F6150',
    wing: '#3E4F41',
    wingDeep: '#28362B',
    belly: '#F4F7EF',
    cobalt: '#25537A',
    plum: '#5B2B49',
    verdigris: '#247252',
    vermilion: '#C73E26',

    // Stage & chain accents
    groundWash: '#B6C5AD',
    blockFill: '#18261D',
    blockFillSoft: '#293C2F',
    blockInk: '#EDF2E6',
    blockText: '#EDF2E6',
    blockMuted: '#A7B8A8',
    shadowColor: '#3A4C3C',
    glowTop: 'rgba(248, 252, 242, 0.24)',
    glowEdge: 'rgba(176, 194, 166, 0.16)',
  },

  terracotta: {
    name: 'terracotta',
    label: 'Flexoki Linen',
    shortLabel: 'LINEN',
    themeColor: '#F4E9D7',
    isDark: false,
    washBlend: 'multiply',

    // Ground & surfaces
    bg: '#F4E9D7',
    bgWarm: '#ECDCBF',
    paper: '#F4E9D7',
    paperWarm: '#ECDCBF',
    surface: '#FAF2E4',
    surfaceAlt: '#E8D5B7',
    chamberBg: 'rgba(250, 242, 228, 0.86)',
    railBg: 'rgba(244, 233, 215, 0.78)',

    // Ink & architectural rules
    ink: '#261A14',
    inkSoft: '#443026',
    inkMuted: '#7B6051',
    rule: 'rgba(38, 26, 20, 0.17)',
    ruleStrong: 'rgba(38, 26, 20, 0.36)',

    // Warm Tuscan ochre & sienna studio pigments
    ochre: '#D6981E',
    ochreSoft: '#DDA83C',
    tangerine: '#C84B28',
    peach: '#D7A384',
    umber: '#84543B',
    umberDark: '#613B28',
    umberDeep: '#613B28',
    gold: '#D6981E',
    taupe: '#98735E',
    taupeDeep: '#735342',
    wing: '#5D4032',
    wingDeep: '#3D2920',
    belly: '#FAF3E6',
    cobalt: '#1D6F6E',
    plum: '#6A2541',
    verdigris: '#3A7A4C',
    vermilion: '#C43824',

    // Stage & chain accents
    groundWash: '#CEB08E',
    blockFill: '#241812',
    blockFillSoft: '#3A281F',
    blockInk: '#F5EAD8',
    blockText: '#F5EAD8',
    blockMuted: '#BDA692',
    shadowColor: '#613B28',
    glowTop: 'rgba(255, 249, 236, 0.24)',
    glowEdge: 'rgba(208, 178, 142, 0.18)',
  },

  obsidian: {
    name: 'obsidian',
    label: 'Marathon HUD',
    shortLabel: 'HUD',
    themeColor: '#141518',
    isDark: true,
    washBlend: 'source-over',

    // Ground & surfaces
    bg: '#141518',
    bgWarm: '#1B1D22',
    paper: '#141518',
    paperWarm: '#1B1D22',
    surface: '#1D1F25',
    surfaceAlt: '#262932',
    chamberBg: 'rgba(24, 26, 31, 0.88)',
    railBg: 'rgba(18, 19, 23, 0.82)',

    // Ink & architectural rules
    ink: '#EFECE2',
    inkSoft: '#C6C4BA',
    inkMuted: '#8D929E',
    rule: 'rgba(239, 236, 226, 0.18)',
    ruleStrong: 'rgba(239, 236, 226, 0.38)',

    // Neo-industrial graphite & acid chartreuse signal pigments
    ochre: '#C4EC42',
    ochreSoft: '#B2DA38',
    tangerine: '#FF5E3A',
    peach: '#8C94A6',
    umber: '#2B2E36',
    umberDark: '#1E2026',
    umberDeep: '#1E2026',
    gold: '#E8B838',
    taupe: '#727785',
    taupeDeep: '#4E525E',
    wing: '#3E424D',
    wingDeep: '#272A32',
    belly: '#EFECE2',
    cobalt: '#4CC9F0',
    plum: '#FF5E99',
    verdigris: '#46D39A',
    vermilion: '#FF5247',

    // Stage & chain accents
    groundWash: '#0C0D10',
    blockFill: '#0C0D10',
    blockFillSoft: '#1B1E24',
    blockInk: '#EFECE2',
    blockText: '#EFECE2',
    blockMuted: '#9196A4',
    shadowColor: '#07080A',
    glowTop: 'rgba(196, 236, 66, 0.06)',
    glowEdge: 'rgba(5, 6, 8, 0.42)',
  },

  plum: {
    name: 'plum',
    label: 'Velvet Gold',
    shortLabel: 'PLUM',
    themeColor: '#1B1222',
    isDark: true,
    washBlend: 'source-over',

    // Ground & surfaces
    bg: '#1B1222',
    bgWarm: '#24182E',
    paper: '#1B1222',
    paperWarm: '#24182E',
    surface: '#281B33',
    surfaceAlt: '#332342',
    chamberBg: 'rgba(32, 21, 41, 0.88)',
    railBg: 'rgba(24, 16, 31, 0.82)',

    // Ink & architectural rules
    ink: '#F5ECD7',
    inkSoft: '#D1C4B4',
    inkMuted: '#A894B5',
    rule: 'rgba(245, 236, 215, 0.20)',
    ruleStrong: 'rgba(245, 236, 215, 0.40)',

    // Nocturnal aubergine & burnished gold leaf pigments
    ochre: '#E8C04A',
    ochreSoft: '#D8B044',
    tangerine: '#E86F68',
    peach: '#B58EB8',
    umber: '#442C52',
    umberDark: '#2E1D38',
    umberDeep: '#2E1D38',
    gold: '#E8C04A',
    taupe: '#8A7096',
    taupeDeep: '#654E70',
    wing: '#523C5E',
    wingDeep: '#35253E',
    belly: '#F5ECD7',
    cobalt: '#7AA6E8',
    plum: '#C780D8',
    verdigris: '#5EC4A0',
    vermilion: '#F0645E',

    // Stage & chain accents
    groundWash: '#120B18',
    blockFill: '#120B18',
    blockFillSoft: '#261830',
    blockInk: '#F5ECD7',
    blockText: '#F5ECD7',
    blockMuted: '#B39EC0',
    shadowColor: '#0B060F',
    glowTop: 'rgba(232, 192, 74, 0.08)',
    glowEdge: 'rgba(10, 5, 14, 0.40)',
  },
};

const BUILDER_PALETTES = {
  paper: [
    '#C8402C', // 0: Vermilion (Titan)
    '#1A549E', // 1: Cobalt (BuilderNet)
    '#2B7A5B', // 2: Verdigris (Quasar)
    '#CF8A17', // 3: Deep Saffron (Eureka)
    '#6E2E64', // 4: Mulberry Plum (Beaver)
    '#B85A1E', // 5: Burnt Sienna (Rsync)
    '#276F8B', // 6: Prussian Teal (Bob / Bombora)
    '#5A6E2C', // 7: Moss Ochre (Other)
  ],
  blueprint: [
    '#F25F5C', // 0: Coral Vermilion (Titan)
    '#4BC2F5', // 1: Cyan Wash (BuilderNet)
    '#4BD6A4', // 2: Mint Verdigris (Quasar)
    '#F0C94C', // 3: Antique Gold (Eureka)
    '#DF82B5', // 4: Plum-Rose (Beaver)
    '#F59351', // 5: Bright Coral (Rsync)
    '#8EA8FF', // 6: Periwinkle Chalk (Bob / Bombora)
    '#A8DD6A', // 7: Chartreuse Chalk (Other)
  ],
  matcha: [
    '#C73E26', // 0: Persimmon Vermilion (Titan)
    '#25537A', // 1: Indigo Slate (BuilderNet)
    '#247252', // 2: Pine Verdigris (Quasar)
    '#B88F1D', // 3: Antique Ochre (Eureka)
    '#6B2D54', // 4: Ume Plum (Beaver)
    '#C95424', // 5: Maple Sienna (Rsync)
    '#2B6E75', // 6: Seigaiha Teal (Bob / Bombora)
    '#4E6B31', // 7: Matcha Moss (Other)
  ],
  terracotta: [
    '#C43824', // 0: Siena Vermilion (Titan)
    '#1D6F6E', // 1: Aegean Teal (BuilderNet)
    '#3A7A4C', // 2: Tuscan Cypress (Quasar)
    '#C78412', // 3: Raw Ochre (Eureka)
    '#6A2541', // 4: Chianti Plum (Beaver)
    '#C84B28', // 5: Burnt Terracotta (Rsync)
    '#355A82', // 6: Fresco Cobalt (Bob / Bombora)
    '#6E7228', // 7: Olive Earth (Other)
  ],
  obsidian: [
    '#FF5247', // 0: Signal Red (Titan)
    '#4CC9F0', // 1: Cyber Cyan (BuilderNet)
    '#46D39A', // 2: Telemetry Mint (Quasar)
    '#C4EC42', // 3: Acid Chartreuse (Eureka)
    '#FF5E99', // 4: Neon Magenta (Beaver)
    '#FF8C3A', // 5: Amber Flare (Rsync)
    '#8E9CFF', // 6: Electric Indigo (Bob / Bombora)
    '#E8B838', // 7: Signal Gold (Other)
  ],
  plum: [
    '#F0645E', // 0: Rose Vermilion (Titan)
    '#7AA6E8', // 1: Starlight Blue (BuilderNet)
    '#5EC4A0', // 2: Celadon Mint (Quasar)
    '#E8C04A', // 3: Burnished Gold (Eureka)
    '#D48AE6', // 4: Orchid Plum (Beaver)
    '#F0925A', // 5: Peach Coral (Rsync)
    '#64C2D8', // 6: Moonlit Cyan (Bob / Bombora)
    '#B5D66B', // 7: Gilded Chartreuse (Other)
  ],
};

let activeThemeName = 'paper';

export function resolveThemeName(name) {
  const key = String(name || '').toLowerCase().trim();
  if (key === 'cyanotype') return 'blueprint';
  if (key in THEMES) return key;
  return 'paper';
}

export function getActiveThemeName() {
  return activeThemeName;
}

export function getActiveTheme() {
  return THEMES[activeThemeName] || THEMES.paper;
}

export function setActiveTheme(name) {
  activeThemeName = resolveThemeName(name);
  return getActiveTheme();
}

// Export BUILDER_COLORS supporting `BUILDER_COLORS[themeName][i]` across all 6 themes
// AND direct active-theme indexing `BUILDER_COLORS[i % BUILDER_COLORS.length]`.
export const BUILDER_COLORS = {
  ...BUILDER_PALETTES,
  length: 8,
};

for (let i = 0; i < 8; i++) {
  Object.defineProperty(BUILDER_COLORS, i, {
    enumerable: false,
    get() {
      const list = BUILDER_PALETTES[activeThemeName] || BUILDER_PALETTES.paper;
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
  const key = resolveThemeName(themeName);
  const palette = BUILDER_PALETTES[key] || BUILDER_PALETTES.paper;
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

// Archival transaction taxonomy glyph & base semantic role (resolved per-theme cleanly for all 6 themes!)
const TX_KIND_SPEC = {
  poison:   { glyph: '☠', label: 'POISON',  notable: true,  pick: (t) => t.vermilion },
  swap:     { glyph: '⇄', label: 'SWAP',    notable: true,  pick: (t) => t.cobalt },
  exchange: { glyph: '⇄', label: 'CEX',     notable: true,  pick: (t) => t.isDark ? t.gold : '#C78A16' },
  approval: { glyph: '✎', label: 'APPROVE', notable: true,  pick: (t) => t.plum },
  token:    { glyph: '◉', label: 'TOKEN',   notable: true,  pick: (t) => t.verdigris },
  blob:     { glyph: '◆', label: 'BLOB',    notable: true,  pick: (t) => t.isDark ? t.cobalt : '#0F6BA8' },
  mev:      { glyph: '⚡', label: 'MEV',     notable: true,  pick: (t) => t.tangerine },
  whale:    { glyph: '★', label: 'WHALE',   notable: true,  pick: (t) => t.isDark ? t.ochre : '#9B5A16' },
  defi:     { glyph: '◩', label: 'DEFI',    notable: true,  pick: (t) => t.isDark ? '#5CD0D6' : '#276F78' },
  bridge:   { glyph: '⇶', label: 'BRIDGE',  notable: true,  pick: (t) => t.isDark ? '#8EA8FF' : '#456789' },
  nft:      { glyph: '◈', label: 'NFT',     notable: true,  pick: (t) => t.isDark ? '#E07BB5' : '#8B3E6C' },
  deploy:   { glyph: '⌘', label: 'DEPLOY',  notable: true,  pick: (t) => t.isDark ? t.gold : '#4A4338' },
  transfer: { glyph: 'Ξ', label: 'ETH',     notable: false, pick: (t) => t.isDark ? t.inkMuted : t.taupe },
};

// Normalize legacy/alias kinds cleanly
export function normalizeTxKind(kind) {
  const k = String(kind || 'transfer').toLowerCase();
  if (k === 'dex') return 'swap';
  if (k === 'stable') return 'token';
  return k in TX_KIND_SPEC ? k : 'transfer';
}

export const TX_KIND_STYLES = {};
for (const themeId of THEME_ORDER) {
  const t = THEMES[themeId];
  TX_KIND_STYLES[themeId] = Object.fromEntries(
    Object.entries(TX_KIND_SPEC).map(([k, spec]) => [
      k,
      { kind: k, glyph: spec.glyph, label: spec.label, color: spec.pick(t), notable: spec.notable },
    ])
  );
}

// Also attach active-theme direct property lookup (e.g. TX_KIND_STYLES.poison.color)
for (const k of Object.keys(TX_KIND_SPEC)) {
  Object.defineProperty(TX_KIND_STYLES, k, {
    enumerable: true,
    get() {
      const mode = resolveThemeName(activeThemeName);
      return TX_KIND_STYLES[mode][k];
    },
  });
}

export function getTxKindStyle(kind, themeName = activeThemeName) {
  const norm = normalizeTxKind(kind);
  const mode = resolveThemeName(themeName);
  return TX_KIND_STYLES[mode][norm] || TX_KIND_STYLES[mode].transfer;
}
