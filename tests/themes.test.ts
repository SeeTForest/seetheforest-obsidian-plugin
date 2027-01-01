import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SKIN_IDS,
  STATIC_EXPORT_PALETTES,
  THEME_OPTIONS,
  THEME_PREFERENCES,
  applyThemeToElements,
  deriveAdaptiveTheme,
  normalizeThemePreference,
  parseCssColor,
  resolveExportPalette,
  resolveTheme,
} from "../src/themes.ts";
import { paintShare } from "../src/share.ts";
import { cardScale, paintSocialCard, type SocialCard } from "../src/social-card.ts";

test("theme preferences normalize valid skins, legacy aliases and invalid inputs", () => {
  for (const id of THEME_PREFERENCES) {
    assert.equal(normalizeThemePreference(id), id);
  }
  assert.equal(THEME_OPTIONS.length, 11);
  assert.equal(SKIN_IDS.length, 9);
  assert.equal(normalizeThemePreference("system"), "auto");
  assert.equal(normalizeThemePreference("dark"), "obsidian");
  assert.equal(normalizeThemePreference("light"), "mist-paper");
  assert.equal(normalizeThemePreference("unknown"), "auto");
  assert.equal(normalizeThemePreference(null), "auto");
  assert.equal(normalizeThemePreference(42), "auto");
});

test("auto mode follows host light/dark while explicit presets keep their own scheme", () => {
  const darkDoc = {
    body: { classList: { contains: (cls: string) => cls === "theme-dark" } },
  } as unknown as Document;
  const lightDoc = {
    body: { classList: { contains: (cls: string) => cls === "theme-light" } },
  } as unknown as Document;

  assert.deepEqual(resolveTheme("auto", darkDoc), {
    preference: "auto",
    skin: "obsidian",
    scheme: "dark",
  });
  assert.deepEqual(resolveTheme("auto", lightDoc), {
    preference: "auto",
    skin: "mist-paper",
    scheme: "light",
  });
  assert.deepEqual(resolveTheme("deep-sky", lightDoc), {
    preference: "deep-sky",
    skin: "deep-sky",
    scheme: "dark",
  });
  assert.deepEqual(resolveTheme("xuan-paper", darkDoc), {
    preference: "xuan-paper",
    skin: "xuan-paper",
    scheme: "light",
  });
});

test("CSS color parsing and adaptive theme derivation handle dark and light host palettes", () => {
  assert.deepEqual(parseCssColor("#09c"), [0, 153, 204]);
  assert.deepEqual(parseCssColor("#123456"), [18, 52, 86]);
  assert.deepEqual(parseCssColor("rgb(10, 20, 30)"), [10, 20, 30]);
  assert.deepEqual(parseCssColor("rgba(100% 50% 0% / 0.8)"), [255, 128, 0]);
  assert.deepEqual(parseCssColor("hsl(210, 50%, 40%)"), [51, 102, 153]);
  assert.equal(parseCssColor(""), undefined);

  const darkAdaptive = deriveAdaptiveTheme({
    bgPrimary: "#1e1e2e",
    bgSecondary: "#181825",
    textNormal: "#cdd6f4",
    textMuted: "#a6adc8",
    accent: "#cba6f7",
  });
  assert.equal(darkAdaptive.scheme, "dark");
  assert.equal(darkAdaptive.tokens["--graph-field-base"], "#1e1e2e");
  assert.equal(darkAdaptive.tokens["--atlas-resting-star-enabled"], "1");
  assert.equal(darkAdaptive.exportPalette.ground, "#1e1e2e");
  assert.equal(darkAdaptive.exportPalette.scheme, "dark");

  const lightAdaptive = deriveAdaptiveTheme({
    bgPrimary: "#faf7f2",
    bgSecondary: "#f2ece4",
    textNormal: "#2c2a29",
    textMuted: "#6e6a66",
    accent: "#2d6a9f",
  });
  assert.equal(lightAdaptive.scheme, "light");
  assert.equal(lightAdaptive.tokens["--graph-field-base"], "#faf7f2");
  assert.equal(lightAdaptive.tokens["--atlas-resting-star-enabled"], "0");
  assert.equal(lightAdaptive.exportPalette.ground, "#faf7f2");
  assert.equal(lightAdaptive.exportPalette.scheme, "light");
});

test("applying themes sets local attributes, cleans up inline adaptive tokens and leaves root clean", () => {
  const rootAttrs = new Map<string, string>();
  const mutations: string[] = [];
  const doc = {
    body: {
      classList: { contains: () => false },
    },
    documentElement: {
      getAttribute: (k: string) => rootAttrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => {
        rootAttrs.set(k, v);
        mutations.push(`set:${k}=${v}`);
      },
      removeAttribute: (k: string) => {
        rootAttrs.delete(k);
        mutations.push(`remove:${k}`);
      },
    },
    defaultView: {
      getComputedStyle: () => ({
        getPropertyValue: (prop: string) =>
          prop === "--background-primary"
            ? "#f5f2eb"
            : prop === "--text-normal"
              ? "#22252a"
              : prop === "--interactive-accent"
                ? "#98374a"
                : "",
      }),
    },
  } as unknown as Document;

  const props = new Map<string, string>();
  const attrs = new Map<string, string>();
  const target = {
    ownerDocument: doc,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    style: {
      setProperty: (k: string, v: string) => props.set(k, v),
      removeProperty: (k: string) => props.delete(k),
    },
  } as unknown as HTMLElement;

  applyThemeToElements("adaptive", [target], doc);
  assert.equal(attrs.get("data-stf-theme"), "adaptive");
  assert.equal(attrs.get("data-stf-skin"), "adaptive");
  assert.equal(attrs.get("data-stf-scheme"), "light");
  assert.equal(props.get("--graph-field-base"), "#f5f2eb");
  assert.equal(resolveExportPalette(target).ground, "#f5f2eb");
  assert.equal(rootAttrs.has("data-skin"), false);
  assert.ok(mutations.length >= 2);

  applyThemeToElements("pine-ink", [target], doc);
  assert.equal(attrs.get("data-stf-theme"), "pine-ink");
  assert.equal(attrs.get("data-stf-skin"), "pine-ink");
  assert.equal(attrs.get("data-stf-scheme"), "dark");
  assert.equal(props.size, 0, "Switching back to a preset removes inline adaptive variables");
  assert.equal(resolveExportPalette(target).ground, STATIC_EXPORT_PALETTES["pine-ink"].ground);
  assert.equal(rootAttrs.has("data-skin"), false);
});

test("light-paper export palettes scale constellations and tint brand credit cleanly", () => {
  const mist = STATIC_EXPORT_PALETTES["mist-paper"];
  const data = new Uint8ClampedArray(100 * 70 * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = mist.groundRgb[0];
    data[i + 1] = mist.groundRgb[1];
    data[i + 2] = mist.groundRgb[2];
    data[i + 3] = 255;
  }
  const centerIdx = (35 * 100 + 45) * 4;
  data[centerIdx] = 53;
  data[centerIdx + 1] = 84;
  data[centerIdx + 2] = 128;
  const surface = {
    width: 100,
    height: 70,
    getContext: () => ({ getImageData: () => ({ data }) }),
  } as unknown as HTMLCanvasElement;
  assert.equal(cardScale(surface, mist.groundRgb), 1.3);
  data[0] = 53;
  data[1] = 84;
  data[2] = 128;
  assert.equal(cardScale(surface, mist.groundRgb), 1);

  const fills: string[] = [];
  const filters: string[] = [];
  const createCanvasMock = () => {
    const state = {
      fillStyle: "",
      strokeStyle: "",
      filter: "none",
      font: "",
      lineWidth: 1,
      shadowBlur: 0,
      shadowColor: "",
      textAlign: "left",
      textBaseline: "alphabetic",
      imageSmoothingQuality: "low",
      save() {},
      restore() { this.filter = "none"; },
      beginPath() {},
      arc() {},
      clip() {},
      stroke() {},
      fill() { fills.push(String(this.fillStyle)); },
      roundRect() {},
      fillRect() { fills.push(String(this.fillStyle)); },
      drawImage() { filters.push(this.filter); },
      fillText() { fills.push(String(this.fillStyle)); },
      measureText: (txt: string) => ({ width: txt.length * 14 }),
      createLinearGradient: () => ({ addColorStop() {} }),
    };
    return {
      width: 0,
      height: 0,
      getContext: () => state,
    } as unknown as HTMLCanvasElement;
  };

  const shareCanvas = createCanvasMock();
  paintShare(
    shareCanvas,
    shareCanvas,
    { title: "Theme test", signature: "Perrin", counts: true, date: false },
    "12 nodes",
    mist,
  );
  assert.equal(fills[0], mist.ground);
  assert.ok(fills.includes(mist.accent));
  assert.ok(fills.includes(mist.ink));

  filters.length = 0;
  const cardCanvas = createCanvasMock();
  const social: SocialCard = {
    portrait: false,
    name: "River",
    topics: "Graph, Design",
    contact: "example.org",
    credit: true,
    logo: {} as ImageBitmap,
    zoom: 1,
    x: 0.5,
    y: 0.5,
    highlights: [{ title: "Note A", x: 500, y: 350 }],
  };
  paintSocialCard(cardCanvas, cardCanvas, social, "12 nodes", 1, mist);
  assert.ok(
    filters.some((f) => f.includes("brightness")),
    "Light social card darkens the pale emblem for paper contrast",
  );

  filters.length = 0;
  paintSocialCard(
    cardCanvas,
    cardCanvas,
    social,
    "12 nodes",
    1,
    STATIC_EXPORT_PALETTES.obsidian,
  );
  assert.ok(
    filters.every((f) => f === "none"),
    "Dark social card draws the original emblem unfiltered",
  );
});
