import { t } from "./i18n";

export const SKIN_IDS = [
  "obsidian",
  "deep-sky",
  "pine-ink",
  "warm-ember",
  "pitch-night",
  "mist-paper",
  "xuan-paper",
  "titanium-light",
  "parchment",
] as const;

export type SkinId = (typeof SKIN_IDS)[number];

export const THEME_PREFERENCES = [
  "auto",
  "adaptive",
  ...SKIN_IDS,
] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedSkin = SkinId | "adaptive";
export type ColorScheme = "dark" | "light";
export type ThemeGroup = "smart" | "dark" | "light";

export interface ThemeOptionMeta {
  id: ThemePreference;
  group: ThemeGroup;
  scheme?: ColorScheme;
  swatch: readonly [string, string];
  label(): string;
  subtitle(): string;
}

export interface ExportPalette {
  scheme: ColorScheme;
  ground: string;
  groundRgb: readonly [number, number, number];
  accent: string;
  cardAccent: string;
  cardAccentGlow: string;
  ink: string;
  cardInk: string;
  muted: string;
  creditTitle: string;
  creditMuted: string;
  divider: string;
  cardBorder: string;
  cardRule: string;
  pillBg: string;
  pillBorder: string;
  pillInk: string;
  tagBg: string;
  tagBorder: string;
  avatarStart: string;
  avatarEnd: string;
}

const LIGHT_SKINS = new Set<SkinId>([
  "mist-paper",
  "xuan-paper",
  "titanium-light",
  "parchment",
]);

export const THEME_OPTIONS: readonly ThemeOptionMeta[] = [
  {
    id: "auto",
    group: "smart",
    swatch: ["#0a0d12", "#fffaf5"],
    label: () => t("Follow light/dark"),
    subtitle: () => t("Obsidian in dark, mist paper in light"),
  },
  {
    id: "adaptive",
    group: "smart",
    swatch: ["#1b222c", "#7f9bb8"],
    label: () => t("Match Obsidian theme"),
    subtitle: () => t("Inherit current Obsidian colors and accent"),
  },
  {
    id: "obsidian",
    group: "dark",
    scheme: "dark",
    swatch: ["#0a0d12", "#d8dcdf"],
    label: () => t("Obsidian"),
    subtitle: () => t("Graphite · titanium stars"),
  },
  {
    id: "deep-sky",
    group: "dark",
    scheme: "dark",
    swatch: ["#07101f", "#7cb4e8"],
    label: () => t("Deep sky"),
    subtitle: () => t("Midnight indigo · warm amber"),
  },
  {
    id: "pine-ink",
    group: "dark",
    scheme: "dark",
    swatch: ["#091212", "#88b5b0"],
    label: () => t("Pine ink"),
    subtitle: () => t("Celadon soot · gilt bronze"),
  },
  {
    id: "warm-ember",
    group: "dark",
    scheme: "dark",
    swatch: ["#14100e", "#e4ad74"],
    label: () => t("Warm ember"),
    subtitle: () => t("Espresso slate · copper glow"),
  },
  {
    id: "pitch-night",
    group: "dark",
    scheme: "dark",
    swatch: ["#000000", "#eef2f6"],
    label: () => t("Pitch night"),
    subtitle: () => t("Pure black · platinum stars"),
  },
  {
    id: "mist-paper",
    group: "light",
    scheme: "light",
    swatch: ["#fffaf5", "#98374a"],
    label: () => t("Mist paper"),
    subtitle: () => t("Apricot paper · rose stars"),
  },
  {
    id: "xuan-paper",
    group: "light",
    scheme: "light",
    swatch: ["#f7f4ec", "#a63a32"],
    label: () => t("Xuan paper"),
    subtitle: () => t("Warm rice paper · cinnabar seal"),
  },
  {
    id: "titanium-light",
    group: "light",
    scheme: "light",
    swatch: ["#f7f9fc", "#2d5b88"],
    label: () => t("Titanium light"),
    subtitle: () => t("Cool studio white · cobalt ink"),
  },
  {
    id: "parchment",
    group: "light",
    scheme: "light",
    swatch: ["#f2eadc", "#8c432b"],
    label: () => t("Parchment"),
    subtitle: () => t("Aged vellum · sepia bronze"),
  },
];

const OPTION_MAP = new Map<ThemePreference, ThemeOptionMeta>(
  THEME_OPTIONS.map((option) => [option.id, option]),
);

export function getThemeOption(preference: ThemePreference): ThemeOptionMeta {
  return OPTION_MAP.get(preference) ?? THEME_OPTIONS[0]!;
}

export function normalizeThemePreference(value: unknown): ThemePreference {
  if (typeof value !== "string") return "auto";
  if (value === "system") return "auto";
  if (value === "dark") return "obsidian";
  if (value === "light") return "mist-paper";
  return (THEME_PREFERENCES as readonly string[]).includes(value)
    ? (value as ThemePreference)
    : "auto";
}

export function isLightSkin(skin: SkinId): boolean {
  return LIGHT_SKINS.has(skin);
}

export function isHostLightMode(doc?: Document | null): boolean {
  if (!doc) return false;
  if (doc.body?.classList?.contains("theme-light")) return true;
  if (doc.body?.classList?.contains("theme-dark")) return false;
  return doc.documentElement?.getAttribute?.("data-theme") === "light";
}

type Rgb = readonly [number, number, number];

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex([r, g, b]: Rgb): string {
  return (
    "#" +
    [r, g, b]
      .map((channel) => clampByte(channel).toString(16).padStart(2, "0"))
      .join("")
  );
}

function rgba([r, g, b]: Rgb, alpha: number): string {
  const clean = Math.round(Math.max(0, Math.min(1, alpha)) * 1000) / 1000;
  return `rgba(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)}, ${clean})`;
}

function mixRgb(a: Rgb, b: Rgb, weightB: number): Rgb {
  const t = Math.max(0, Math.min(1, weightB));
  return [
    clampByte(a[0] + (b[0] - a[0]) * t),
    clampByte(a[1] + (b[1] - a[1]) * t),
    clampByte(a[2] + (b[2] - a[2]) * t),
  ];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const light = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  const [r1, g1, b1] =
    hue < 60 ? [c, x, 0]
    : hue < 120 ? [x, c, 0]
    : hue < 180 ? [0, c, x]
    : hue < 240 ? [0, x, c]
    : hue < 300 ? [x, 0, c]
    : [c, 0, x];
  return [
    clampByte((r1 + m) * 255),
    clampByte((g1 + m) * 255),
    clampByte((b1 + m) * 255),
  ];
}

export function parseCssColor(
  raw: string | undefined | null,
  doc?: Document | null,
): Rgb | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  const hex = value.match(/^#([0-9a-f]{3,8})$/i)?.[1];
  if (hex) {
    if (hex.length === 3 || hex.length === 4) {
      return [
        Number.parseInt(hex[0]! + hex[0]!, 16),
        Number.parseInt(hex[1]! + hex[1]!, 16),
        Number.parseInt(hex[2]! + hex[2]!, 16),
      ];
    }
    if (hex.length === 6 || hex.length === 8) {
      return [
        Number.parseInt(hex.slice(0, 2), 16),
        Number.parseInt(hex.slice(2, 4), 16),
        Number.parseInt(hex.slice(4, 6), 16),
      ];
    }
  }
  const rgbMatch = value.match(
    /^rgba?\(\s*([+-]?\d+(?:\.\d+)?%?)\s*(?:,|\s)\s*([+-]?\d+(?:\.\d+)?%?)\s*(?:,|\s)\s*([+-]?\d+(?:\.\d+)?%?)/i,
  );
  if (rgbMatch) {
    const channel = (part: string) =>
      part.endsWith("%")
        ? clampByte((Number.parseFloat(part) / 100) * 255)
        : clampByte(Number.parseFloat(part));
    return [channel(rgbMatch[1]!), channel(rgbMatch[2]!), channel(rgbMatch[3]!)];
  }
  const hslMatch = value.match(
    /^hsla?\(\s*([+-]?\d+(?:\.\d+)?)(?:deg)?\s*(?:,|\s)\s*([+-]?\d+(?:\.\d+)?)%\s*(?:,|\s)\s*([+-]?\d+(?:\.\d+)?)%/i,
  );
  if (hslMatch) {
    return hslToRgb(
      Number.parseFloat(hslMatch[1]!),
      Number.parseFloat(hslMatch[2]!) / 100,
      Number.parseFloat(hslMatch[3]!) / 100,
    );
  }
  const owner = doc?.defaultView as (Window & { createEl?: typeof createEl }) | null | undefined;
  const makeCanvas = owner?.createEl;
  if (typeof makeCanvas === "function") {
    try {
      const probe = makeCanvas("canvas");
      probe.width = 1;
      probe.height = 1;
      const ctx = probe.getContext?.("2d");
      if (ctx) {
        ctx.fillStyle = "#010203";
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        if (data[3]! > 0) return [data[0]!, data[1]!, data[2]!];
      }
    } catch {
      // Headless or host-double environments fall back cleanly.
    }
  }
  return undefined;
}

export function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export interface HostThemeSample {
  bgPrimary?: string;
  bgSecondary?: string;
  textNormal?: string;
  textMuted?: string;
  accent?: string;
}

export interface AdaptiveThemeResult {
  scheme: ColorScheme;
  tokens: Record<string, string>;
  exportPalette: ExportPalette;
  swatch: readonly [string, string];
}

export function sampleHostTheme(doc?: Document | null): HostThemeSample {
  const view = doc?.defaultView;
  const source = doc?.body ?? doc?.documentElement;
  if (!view || typeof view.getComputedStyle !== "function" || !source) {
    return {};
  }
  const style = view.getComputedStyle(source);
  const read = (prop: string) => style.getPropertyValue(prop).trim() || undefined;
  return {
    bgPrimary: read("--background-primary"),
    bgSecondary: read("--background-secondary"),
    textNormal: read("--text-normal"),
    textMuted: read("--text-muted"),
    accent: read("--interactive-accent") ?? read("--color-accent"),
  };
}

export function deriveAdaptiveTheme(
  sample: HostThemeSample,
  fallbackLight = false,
  doc?: Document | null,
): AdaptiveThemeResult {
  const parsedBg = parseCssColor(sample.bgPrimary, doc);
  const isLight = parsedBg
    ? relativeLuminance(parsedBg) > 0.42
    : fallbackLight;
  const scheme: ColorScheme = isLight ? "light" : "dark";
  const baseBg: Rgb = parsedBg ?? (isLight ? [250, 248, 244] : [16, 20, 26]);
  const raisedBg: Rgb =
    parseCssColor(sample.bgSecondary, doc) ??
    mixRgb(baseBg, isLight ? [0, 0, 0] : [255, 255, 255], isLight ? 0.035 : 0.04);
  const deepBg: Rgb = mixRgb(
    baseBg,
    isLight ? [214, 204, 192] : [0, 0, 0],
    isLight ? 0.14 : 0.25,
  );
  const textPrimary: Rgb =
    parseCssColor(sample.textNormal, doc) ??
    (isLight ? [36, 41, 48] : [236, 240, 244]);
  const textMuted: Rgb =
    parseCssColor(sample.textMuted, doc) ??
    mixRgb(textPrimary, baseBg, 0.42);
  const textSecondary: Rgb = mixRgb(textPrimary, textMuted, 0.36);
  const rawAccent: Rgb =
    parseCssColor(sample.accent, doc) ??
    (isLight ? [44, 94, 138] : [220, 192, 136]);
  // Restrain extreme saturation so third-party neon accents stay legible on stars.
  const accent: Rgb = mixRgb(
    rawAccent,
    isLight ? [52, 64, 78] : [228, 214, 186],
    isLight ? 0.16 : 0.22,
  );
  const accentStrong: Rgb = mixRgb(
    accent,
    isLight ? [16, 20, 28] : [255, 250, 240],
    0.2,
  );
  const surface2 = mixRgb(raisedBg, textPrimary, isLight ? 0.06 : 0.07);
  const surfaceHover = mixRgb(raisedBg, textPrimary, isLight ? 0.12 : 0.13);

  const coolPole: Rgb = isLight ? [50, 88, 128] : [118, 168, 216];
  const neutralPole: Rgb = mixRgb(
    textSecondary,
    isLight ? [72, 92, 112] : [168, 184, 198],
    0.55,
  );
  const warmPole: Rgb = mixRgb(
    accent,
    isLight ? [158, 92, 64] : [196, 170, 134],
    0.55,
  );
  const domainAi = mixRgb(coolPole, accent, 0.18);
  const domainEng = mixRgb(coolPole, neutralPole, 0.24);
  const domainLearn = mixRgb(coolPole, neutralPole, 0.44);
  const domainHealth = mixRgb(coolPole, neutralPole, 0.65);
  const domainOverview = mixRgb(neutralPole, accent, 0.2);
  const domainSocial = mixRgb(neutralPole, warmPole, 0.3);
  const domainHumanities = mixRgb(neutralPole, warmPole, 0.58);
  const domainBusiness = mixRgb(neutralPole, warmPole, 0.78);
  const domainFinance = warmPole;

  const nodeNote = mixRgb(neutralPole, coolPole, 0.35);
  const nodeUnderstory = mixRgb(nodeNote, baseBg, isLight ? 0.28 : 0.26);
  const nodeCanopy = mixRgb(nodeNote, textPrimary, isLight ? 0.28 : 0.36);
  const nodeMoc = isLight
    ? mixRgb(accent, [148, 56, 72], 0.35)
    : mixRgb(textPrimary, accent, 0.22);
  const nodeSource = mixRgb(textMuted, baseBg, 0.22);
  const edgeRgb = isLight ? mixRgb(nodeNote, textPrimary, 0.2) : mixRgb(nodeCanopy, [180, 200, 216], 0.45);
  const pathRgb = isLight ? mixRgb(accent, [164, 98, 34], 0.38) : accent;

  const groundHex = rgbToHex(baseBg);
  const raisedHex = rgbToHex(raisedBg);
  const deepHex = rgbToHex(deepBg);
  const accentHex = rgbToHex(accent);
  const accentStrongHex = rgbToHex(accentStrong);
  const textPrimaryHex = rgbToHex(textPrimary);
  const textSecondaryHex = rgbToHex(textSecondary);
  const textMutedHex = rgbToHex(textMuted);

  const tokens: Record<string, string> = {
    "color-scheme": scheme,
    "--stf-host-bg": groundHex,
    "--stf-host-accent": accentHex,
    "--graph-field-base": groundHex,
    "--graph-field-raised": raisedHex,
    "--graph-field-deep": deepHex,
    "--graph-field": groundHex,
    "--bg-deepest": deepHex,
    "--bg-primary": raisedHex,
    "--bg-secondary": raisedHex,
    "--surface": rgbToHex(surface2),
    "--surface-raised": rgbToHex(surface2),
    "--surface-hover": rgbToHex(surfaceHover),
    "--surface-control": rgba(raisedBg, 0.96),
    "--surface-panel": rgba(raisedBg, 0.95),
    "--surface-panel-strong": rgba(raisedBg, 0.985),
    "--material-surface-1": raisedHex,
    "--material-surface-2": rgbToHex(surface2),
    "--material-surface-3": rgbToHex(surfaceHover),
    "--material-surface-hover": rgbToHex(surfaceHover),
    "--material-canopy": rgbToHex(nodeCanopy),
    "--material-platinum": textPrimaryHex,
    "--text-primary": textPrimaryHex,
    "--text-secondary": textSecondaryHex,
    "--text-muted": textMutedHex,
    "--text-faint": rgbToHex(mixRgb(textMuted, baseBg, 0.22)),
    "--accent-gold": accentHex,
    "--accent-gold-strong": accentStrongHex,
    "--accent-gold-soft": rgba(accent, 0.13),
    "--focus-ring": accentStrongHex,
    "--path-accent": rgbToHex(pathRgb),
    "--line": rgba(textPrimary, isLight ? 0.13 : 0.12),
    "--line-soft": rgba(textPrimary, isLight ? 0.08 : 0.08),
    "--line-strong": rgba(textPrimary, isLight ? 0.23 : 0.2),
    "--node-understory": rgbToHex(nodeUnderstory),
    "--node-note": rgbToHex(nodeNote),
    "--node-default": rgbToHex(nodeNote),
    "--node-canopy": rgbToHex(nodeCanopy),
    "--node-featured": rgbToHex(mixRgb(nodeCanopy, textPrimary, 0.2)),
    "--node-moc": rgbToHex(nodeMoc),
    "--node-domain": rgbToHex(nodeCanopy),
    "--node-profile": textPrimaryHex,
    "--node-source": rgbToHex(nodeSource),
    "--node-core": isLight ? "#ffffff" : rgbToHex(mixRgb(textPrimary, [255, 255, 255], 0.45)),
    "--node-selected": accentHex,
    "--node-hover": isLight ? accentStrongHex : rgbToHex(mixRgb(nodeCanopy, accent, 0.35)),
    "--domain-ai": rgbToHex(domainAi),
    "--domain-engineering": rgbToHex(domainEng),
    "--domain-learning": rgbToHex(domainLearn),
    "--domain-health": rgbToHex(domainHealth),
    "--domain-overview": rgbToHex(domainOverview),
    "--domain-social": rgbToHex(domainSocial),
    "--domain-humanities": rgbToHex(domainHumanities),
    "--domain-business": rgbToHex(domainBusiness),
    "--domain-finance": rgbToHex(domainFinance),
    "--domain-source": rgbToHex(nodeSource),
    "--edge-base": rgba(edgeRgb, isLight ? 0.2 : 0.42),
    "--edge-default": rgba(edgeRgb, isLight ? 0.2 : 0.42),
    "--edge-structure": rgba(edgeRgb, isLight ? 0.33 : 0.54),
    "--edge-context": rgba(edgeRgb, isLight ? 0.33 : 0.54),
    "--edge-hover": rgba(accent, 0.65),
    "--edge-selected": rgba(pathRgb, isLight ? 0.82 : 0.7),
    "--edge-path": rgbToHex(pathRgb),
    "--edge-active": rgbToHex(pathRgb),
    "--graph-label-primary": isLight ? textPrimaryHex : rgbToHex(mixRgb(textSecondary, baseBg, 0.14)),
    "--graph-label-secondary": textMutedHex,
    "--graph-label-muted": rgbToHex(mixRgb(textMuted, baseBg, 0.22)),
    "--graph-label-focus": textPrimaryHex,
    "--node-label": isLight ? textPrimaryHex : rgbToHex(mixRgb(textSecondary, baseBg, 0.14)),
    "--node-label-strong": textPrimaryHex,
    "--node-label-selected": isLight ? textPrimaryHex : rgbToHex(mixRgb(textPrimary, accent, 0.18)),
    "--node-label-stroke": groundHex,
    "--shadow-panel": isLight
      ? `0 18px 54px ${rgba(textPrimary, 0.09)}`
      : "0 22px 72px rgba(0, 0, 0, 0.32)",
    "--atlas-resting-star-enabled": isLight ? "0" : "1",
    "--atlas-node-default-alpha": isLight ? "0.8" : "0.9",
    "--atlas-node-canopy-alpha": "0.96",
    "--atlas-node-neighbor-alpha": isLight ? "0.92" : "0.88",
    "--atlas-node-focus-alpha": isLight ? "0.28" : "0.5",
    "--atlas-node-core-alpha": isLight ? "0.4" : "0.24",
    "--atlas-canopy-core-alpha": isLight ? "0.91" : "0.5",
    "--atlas-canopy-core-ratio": isLight ? "0.33" : "0.4",
    "--atlas-canopy-halo-alpha": isLight ? "0.08" : "0.03",
    "--atlas-moc-ring-alpha": isLight ? "0.47" : "0.5",
  };

  const borderMix = mixRgb(baseBg, textPrimary, isLight ? 0.18 : 0.16);
  const ruleMix = mixRgb(baseBg, textPrimary, isLight ? 0.15 : 0.14);
  const pillBg = mixRgb(baseBg, textPrimary, isLight ? 0.055 : 0.07);
  const pillBorder = mixRgb(baseBg, textPrimary, isLight ? 0.2 : 0.18);
  const exportPalette: ExportPalette = {
    scheme,
    ground: groundHex,
    groundRgb: baseBg,
    accent: accentHex,
    cardAccent: accentHex,
    cardAccentGlow: rgba(accent, 0.32),
    ink: textPrimaryHex,
    cardInk: textPrimaryHex,
    muted: textSecondaryHex,
    creditTitle: rgbToHex(mixRgb(textPrimary, textMuted, 0.28)),
    creditMuted: textMutedHex,
    divider: rgbToHex(ruleMix),
    cardBorder: rgbToHex(borderMix),
    cardRule: rgbToHex(ruleMix),
    pillBg: rgbToHex(pillBg),
    pillBorder: rgbToHex(pillBorder),
    pillInk: textSecondaryHex,
    tagBg: rgba(raisedBg, 0.93),
    tagBorder: rgbToHex(pillBorder),
    avatarStart: rgbToHex(mixRgb(raisedBg, accent, 0.25)),
    avatarEnd: rgbToHex(mixRgb(deepBg, textPrimary, 0.08)),
  };

  return {
    scheme,
    tokens,
    exportPalette,
    swatch: [groundHex, accentHex],
  };
}

const ADAPTIVE_TOKEN_KEYS = [
  "color-scheme",
  "--stf-host-bg",
  "--stf-host-accent",
  "--graph-field-base",
  "--graph-field-raised",
  "--graph-field-deep",
  "--graph-field",
  "--bg-deepest",
  "--bg-primary",
  "--bg-secondary",
  "--surface",
  "--surface-raised",
  "--surface-hover",
  "--surface-control",
  "--surface-panel",
  "--surface-panel-strong",
  "--material-surface-1",
  "--material-surface-2",
  "--material-surface-3",
  "--material-surface-hover",
  "--material-canopy",
  "--material-platinum",
  "--text-primary",
  "--text-secondary",
  "--text-muted",
  "--text-faint",
  "--accent-gold",
  "--accent-gold-strong",
  "--accent-gold-soft",
  "--focus-ring",
  "--path-accent",
  "--line",
  "--line-soft",
  "--line-strong",
  "--node-understory",
  "--node-note",
  "--node-default",
  "--node-canopy",
  "--node-featured",
  "--node-moc",
  "--node-domain",
  "--node-profile",
  "--node-source",
  "--node-core",
  "--node-selected",
  "--node-hover",
  "--domain-ai",
  "--domain-engineering",
  "--domain-learning",
  "--domain-health",
  "--domain-overview",
  "--domain-social",
  "--domain-humanities",
  "--domain-business",
  "--domain-finance",
  "--domain-source",
  "--edge-base",
  "--edge-default",
  "--edge-structure",
  "--edge-context",
  "--edge-hover",
  "--edge-selected",
  "--edge-path",
  "--edge-active",
  "--graph-label-primary",
  "--graph-label-secondary",
  "--graph-label-muted",
  "--graph-label-focus",
  "--node-label",
  "--node-label-strong",
  "--node-label-selected",
  "--node-label-stroke",
  "--shadow-panel",
  "--atlas-resting-star-enabled",
  "--atlas-node-default-alpha",
  "--atlas-node-canopy-alpha",
  "--atlas-node-neighbor-alpha",
  "--atlas-node-focus-alpha",
  "--atlas-node-core-alpha",
  "--atlas-canopy-core-alpha",
  "--atlas-canopy-core-ratio",
  "--atlas-canopy-halo-alpha",
  "--atlas-moc-ring-alpha",
] as const;

export const STATIC_EXPORT_PALETTES: Record<SkinId, ExportPalette> = {
  // Exact verified dark baseline for pixel-identical default snapshots.
  obsidian: {
    scheme: "dark",
    ground: "#090d12",
    groundRgb: [9, 13, 18],
    accent: "#e0c589",
    cardAccent: "#e6c78b",
    cardAccentGlow: "#e6c78b55",
    ink: "#e2e7ea",
    cardInk: "#eef2f5",
    muted: "#a9bdcd",
    creditTitle: "#c8d3dd",
    creditMuted: "#91a5b7",
    divider: "#273341",
    cardBorder: "#293846",
    cardRule: "#253341",
    pillBg: "#141e29",
    pillBorder: "#2c3e50",
    pillInk: "#d6e1eb",
    tagBg: "#101923eb",
    tagBorder: "#364555",
    avatarStart: "#304154",
    avatarEnd: "#101820",
  },
  "deep-sky": {
    scheme: "dark",
    ground: "#070e1a",
    groundRgb: [7, 14, 26],
    accent: "#e8c27a",
    cardAccent: "#ecc782",
    cardAccentGlow: "#ecc78255",
    ink: "#e6eef8",
    cardInk: "#f0f5fc",
    muted: "#9ebadd",
    creditTitle: "#c9daf0",
    creditMuted: "#88a5c7",
    divider: "#203452",
    cardBorder: "#243b5c",
    cardRule: "#1e324f",
    pillBg: "#0f1d33",
    pillBorder: "#29466e",
    pillInk: "#d7e6f7",
    tagBg: "#0c182beb",
    tagBorder: "#2f4e78",
    avatarStart: "#27456b",
    avatarEnd: "#0b1526",
  },
  "pine-ink": {
    scheme: "dark",
    ground: "#091010",
    groundRgb: [9, 16, 16],
    accent: "#dcb97e",
    cardAccent: "#e2c088",
    cardAccentGlow: "#e2c08855",
    ink: "#e3ecea",
    cardInk: "#edf4f2",
    muted: "#9fc0bc",
    creditTitle: "#c7dad7",
    creditMuted: "#88aaa5",
    divider: "#213838",
    cardBorder: "#264040",
    cardRule: "#1f3535",
    pillBg: "#112020",
    pillBorder: "#2b4a49",
    pillInk: "#d5e6e3",
    tagBg: "#0e1b1beb",
    tagBorder: "#325251",
    avatarStart: "#284746",
    avatarEnd: "#0c1616",
  },
  "warm-ember": {
    scheme: "dark",
    ground: "#120f0d",
    groundRgb: [18, 15, 13],
    accent: "#e4ad74",
    cardAccent: "#eab57e",
    cardAccentGlow: "#eab57e55",
    ink: "#ece6e1",
    cardInk: "#f5efe9",
    muted: "#bfb1a6",
    creditTitle: "#d9cec6",
    creditMuted: "#a4958a",
    divider: "#3b302a",
    cardBorder: "#443730",
    cardRule: "#362c27",
    pillBg: "#211b17",
    pillBorder: "#4c3d35",
    pillInk: "#e5dbd3",
    tagBg: "#1b1613eb",
    tagBorder: "#524239",
    avatarStart: "#4a3a31",
    avatarEnd: "#17120f",
  },
  "pitch-night": {
    scheme: "dark",
    ground: "#020305",
    groundRgb: [2, 3, 5],
    accent: "#ebd6a3",
    cardAccent: "#f0dcad",
    cardAccentGlow: "#f0dcad55",
    ink: "#f2f5f8",
    cardInk: "#f8fafc",
    muted: "#b5c0cb",
    creditTitle: "#d5dde5",
    creditMuted: "#96a3b0",
    divider: "#242c36",
    cardBorder: "#2a333e",
    cardRule: "#222933",
    pillBg: "#0d1117",
    pillBorder: "#303a47",
    pillInk: "#e3e9ef",
    tagBg: "#0a0d12eb",
    tagBorder: "#384352",
    avatarStart: "#2a3442",
    avatarEnd: "#07090d",
  },
  "mist-paper": {
    scheme: "light",
    ground: "#fffdf8",
    groundRgb: [255, 253, 248],
    accent: "#98374a",
    cardAccent: "#98374a",
    cardAccentGlow: "rgba(152, 55, 74, 0.2)",
    ink: "#352839",
    cardInk: "#352839",
    muted: "#6d5563",
    creditTitle: "#463547",
    creditMuted: "#765d6b",
    divider: "#dfd0c8",
    cardBorder: "#dccbc2",
    cardRule: "#e4d5cd",
    pillBg: "#f6ece5",
    pillBorder: "#d7c3ba",
    pillInk: "#4d3946",
    tagBg: "rgba(255, 250, 245, 0.94)",
    tagBorder: "#d4bfb6",
    avatarStart: "#efe0d7",
    avatarEnd: "#faf3ed",
  },
  "xuan-paper": {
    scheme: "light",
    ground: "#f7f4ec",
    groundRgb: [247, 244, 236],
    accent: "#a63a32",
    cardAccent: "#a63a32",
    cardAccentGlow: "rgba(166, 58, 50, 0.2)",
    ink: "#26292b",
    cardInk: "#26292b",
    muted: "#5c6265",
    creditTitle: "#363b3e",
    creditMuted: "#686e71",
    divider: "#d8d1c2",
    cardBorder: "#cfc7b6",
    cardRule: "#dad3c5",
    pillBg: "#ede8dc",
    pillBorder: "#cbc2b0",
    pillInk: "#373c3f",
    tagBg: "rgba(247, 244, 236, 0.94)",
    tagBorder: "#c8bfb0",
    avatarStart: "#e4ddd0",
    avatarEnd: "#f3efe5",
  },
  "titanium-light": {
    scheme: "light",
    ground: "#f7f9fc",
    groundRgb: [247, 249, 252],
    accent: "#24579c",
    cardAccent: "#24579c",
    cardAccentGlow: "rgba(36, 87, 156, 0.18)",
    ink: "#182230",
    cardInk: "#182230",
    muted: "#526378",
    creditTitle: "#283648",
    creditMuted: "#5e7086",
    divider: "#d5dde8",
    cardBorder: "#cbd5e2",
    cardRule: "#d8e0eb",
    pillBg: "#edf2f8",
    pillBorder: "#c5d1e0",
    pillInk: "#29384b",
    tagBg: "rgba(247, 249, 252, 0.94)",
    tagBorder: "#c2cfe0",
    avatarStart: "#dde6f2",
    avatarEnd: "#f1f5fa",
  },
  parchment: {
    scheme: "light",
    ground: "#f2eadc",
    groundRgb: [242, 234, 220],
    accent: "#8c432b",
    cardAccent: "#8c432b",
    cardAccentGlow: "rgba(140, 67, 43, 0.2)",
    ink: "#2f251d",
    cardInk: "#2f251d",
    muted: "#67584b",
    creditTitle: "#3f3329",
    creditMuted: "#706052",
    divider: "#d4c6b0",
    cardBorder: "#cabaa1",
    cardRule: "#d7c9b3",
    pillBg: "#e8decb",
    pillBorder: "#c6b59b",
    pillInk: "#42352a",
    tagBg: "rgba(242, 234, 220, 0.94)",
    tagBorder: "#c3b297",
    avatarStart: "#dfd2bc",
    avatarEnd: "#efe6d6",
  },
};

export function resolveTheme(
  preference: ThemePreference,
  doc?: Document | null,
): {
  preference: ThemePreference;
  skin: ResolvedSkin;
  scheme: ColorScheme;
  adaptive?: AdaptiveThemeResult;
} {
  const hostLight = isHostLightMode(doc);
  if (preference === "adaptive") {
    const adaptive = deriveAdaptiveTheme(sampleHostTheme(doc), hostLight, doc);
    return {
      preference,
      skin: "adaptive",
      scheme: adaptive.scheme,
      adaptive,
    };
  }
  const skin: SkinId =
    preference === "auto"
      ? hostLight
        ? "mist-paper"
        : "obsidian"
      : preference;
  return {
    preference,
    skin,
    scheme: isLightSkin(skin) ? "light" : "dark",
  };
}

/**
 * Locked Atlas 1.4.0 observes documentElement data-theme/data-skin mutations to
 * trigger synchronous canvas redraws even under prefers-reduced-motion.
 * Pulse and restore cleanly so we leave zero global attributes on Obsidian's root.
 */
export function notifyAtlasThemeChange(doc?: Document | null): void {
  const root = doc?.documentElement;
  if (!root || typeof root.setAttribute !== "function" || typeof root.removeAttribute !== "function") {
    return;
  }
  const previous = typeof root.getAttribute === "function" ? root.getAttribute("data-skin") : null;
  root.setAttribute("data-skin", previous === "stf-sync" ? "stf-sync-2" : "stf-sync");
  if (previous === null) root.removeAttribute("data-skin");
  else root.setAttribute("data-skin", previous);
}

export function applyThemeToElements(
  preference: ThemePreference,
  targets: ReadonlyArray<HTMLElement | undefined>,
  doc?: Document | null,
): ReturnType<typeof resolveTheme> {
  const resolved = resolveTheme(preference, doc);
  for (const target of targets) {
    if (!target) continue;
    target.setAttribute("data-stf-theme", resolved.preference);
    target.setAttribute("data-stf-skin", resolved.skin);
    target.setAttribute("data-stf-scheme", resolved.scheme);
    const style = target.style;
    if (style && typeof style.setProperty === "function" && typeof style.removeProperty === "function") {
      if (resolved.adaptive) {
        for (const [key, value] of Object.entries(resolved.adaptive.tokens)) {
          style.setProperty(key, value);
        }
      } else {
        for (const key of ADAPTIVE_TOKEN_KEYS) {
          style.removeProperty(key);
        }
      }
    }
  }
  notifyAtlasThemeChange(doc);
  return resolved;
}

export function resolveExportPalette(element?: HTMLElement | null): ExportPalette {
  const doc = element?.ownerDocument ?? null;
  let cursor: HTMLElement | null | undefined = element;
  let skinAttr: string | null = null;
  while (cursor) {
    const candidate =
      typeof cursor.getAttribute === "function"
        ? cursor.getAttribute("data-stf-skin")
        : (cursor as unknown as { attributes?: Record<string, string> }).attributes?.["data-stf-skin"] ?? null;
    if (candidate) {
      skinAttr = candidate;
      break;
    }
    cursor = cursor.parentElement;
  }
  if (skinAttr === "adaptive") {
    return deriveAdaptiveTheme(sampleHostTheme(doc), isHostLightMode(doc), doc).exportPalette;
  }
  if (skinAttr && (SKIN_IDS as readonly string[]).includes(skinAttr)) {
    return STATIC_EXPORT_PALETTES[skinAttr as SkinId];
  }
  return isHostLightMode(doc)
    ? STATIC_EXPORT_PALETTES["mist-paper"]
    : STATIC_EXPORT_PALETTES.obsidian;
}
