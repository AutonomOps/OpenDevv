/**
 * AIMinds design tokens for code.
 *
 * The CSS files in this folder are the source of truth for the browser. This module mirrors them for places that
 * cannot read CSS variables: React Native (Expo, Uniwind/StyleSheet), canvas/SVG chart code, email templates and
 * server-rendered OG images. Keep both in sync; `pnpm tokens:check` (see docs/design-system.md) diffs them.
 */

export const color = {
  ink: "#0F1522",
  ink2: "#2B3443",
  mute: "#5D6778",
  faint: "#98A2B3",
  line: "rgba(15, 21, 34, 0.08)",
  lineStrong: "rgba(15, 21, 34, 0.14)",
  ground: "#EEF3F8",
  groundDeep: "#E5ECF4",
  card: "#FFFFFF",
  chip: "#EEF1F5",
  blue300: "#7DB2FF",
  blue500: "#3F7EF6",
  blue600: "#2F6FEB",
  blue700: "#2459C9",
  ok: "#22B573",
  warn: "#F2A93B",
  bad: "#EF5B6B",
} as const;

/** The eight candy voices: one saturated core of light each. `soft` is the pastel edge. */
export const voice = {
  violet: { core: "#8E6CF6", soft: "#C9B8FF", edge: "#B9A3FF" },
  rose: { core: "#F2557F", soft: "#FFB3C7", edge: "#FF9DB6" },
  azure: { core: "#4C74F5", soft: "#A9BEFF", edge: "#A2B6FF" },
  sky: { core: "#3D8DF0", soft: "#A8D2FF", edge: "#9ACBFF" },
  lime: { core: "#2FD25F", soft: "#C4F7CF", edge: "#B9F5C6" },
  magenta: { core: "#EE4FD6", soft: "#FAC2F0", edge: "#F7B9EE" },
  ocean: { core: "#1677B8", soft: "#9ED3F5", edge: "#2B8FD8" },
  amber: { core: "#F5A524", soft: "#FFD9A0", edge: "#FFD08A" },
} as const;

export type Voice = keyof typeof voice;

/** Which voice each studio owns. Used for nav keys, progress, tiles and charts inside that studio. */
export const studioVoice: Record<
  "chat" | "compare" | "image" | "video" | "slides" | "docs" | "sites" | "research",
  Voice
> = {
  chat: "azure",
  compare: "violet",
  image: "rose",
  video: "magenta",
  slides: "sky",
  docs: "ocean",
  sites: "ocean",
  research: "amber",
};

export const radius = { xs: 8, sm: 12, md: 16, lg: 22, xl: 28, xxl: 36, pill: 999 } as const;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64, 20: 80 } as const;

export const font = {
  ui: "Onest",
  serif: "Cormorant Garamond",
  dots: "Doto",
  mono: "Geist Mono",
} as const;

export const motion = {
  ease: [0.2, 0.8, 0.2, 1] as const,
  easeInOut: [0.65, 0, 0.35, 1] as const,
  dur: { fast: 150, base: 250, slow: 400, slower: 700 },
} as const;

/** Glass and candy surfaces as CSS strings (web). React Native uses `expo-linear-gradient` with `voice` stops. */
export const surface = {
  glass: "linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(255,255,255,0.6) 100%)",
  glassSolid: "linear-gradient(180deg, #FFFFFF 0%, #F7FAFE 100%)",
  button: "linear-gradient(180deg, #7DB2FF 0%, #3F7EF6 48%, #2B66E6 100%)",
  buttonShadow:
    "inset 0 1px 0 rgba(255,255,255,0.55), inset 0 -1px 0 rgba(0,30,120,0.25), 0 10px 22px -10px rgba(47,111,235,0.7)",
  shadow1: "0 1px 2px rgba(20,40,80,0.06), 0 10px 24px -18px rgba(30,60,110,0.35)",
  shadow2: "0 2px 6px rgba(20,40,80,0.06), 0 24px 48px -30px rgba(30,60,110,0.42)",
  rim: "inset 0 1px 0 rgba(255,255,255,0.95), inset 0 0 0 1px rgba(255,255,255,0.55)",
} as const;

/** Radial candy tile for a voice, matching tokens/glass.css. */
export function tile(v: Voice): string {
  const { core, soft, edge } = voice[v];
  return `radial-gradient(66% 58% at 52% 52%, ${core} 0%, ${core}BF 32%, ${soft}8C 66%, ${soft}80 100%), linear-gradient(160deg, ${edge} 0%, ${core}CC 100%)`;
}

/** Provider monogram colours (no third-party logos are shipped). */
export const providerColor: Record<string, string> = {
  anthropic: "#C96A4A",
  openai: "#10A37F",
  google: "#4C8DF6",
  xai: "#1F2937",
  meta: "#0866FF",
  deepseek: "#4D6BFE",
  mistral: "#F2661C",
  qwen: "#615CED",
  moonshot: "#334155",
  cohere: "#39594D",
  amazon: "#E08A00",
  perplexity: "#20808D",
  minimax: "#E2167E",
  bytedance: "#2F7BF6",
  kling: "#00A88F",
  runway: "#111827",
  bfl: "#374151",
  wan: "#7C3AED",
};
