/**
 * beat-boredom/loader.ts
 *
 * Loads the copied Burp runtime (beat-boredom/burp/…) on demand, in the order Burp's own loader uses
 * (burp/games/index.js): the kit and its layers first, then a game's group helper, then the game's files.
 *
 * Resource names. The Burp files ask for each other by Burp's names (BURP.res('burp/games/_lib/gl.js'),
 * 'assets/3d/glossy-300/explainer-gl-ideas-5.js' …). OpenDevv keeps the Burp files under beat-boredom/ and its 3D
 * objects flat in assets/3d/, so BURP.res maps every Burp name onto this project's layout. A published single-file
 * page cannot fetch files: it lists each file it may load as <script type="text/x-burp-res" data-res="<name>" src>
 * (the browser never runs that type; the bundler packs the src). res() prefers those packed URLs.
 *
 * Everything here is idempotent and cached: calling ensureGame() for a game that is already loaded costs nothing.
 */
import { burp, type GameMeta } from './types';
import { ICON_IDS } from './catalog';

/** Folder of the project root, read from this bundle's own URL (dist/beat-boredom.js). */
const ME = (document.currentScript as HTMLScriptElement | null)?.src || '';
const ROOT = ME && !/^(blob|data):/.test(ME) ? ME.replace(/dist\/beat-boredom\.js(\?.*)?$/, '') : new URL('./', document.baseURI).href;

/** The kit and its shared layers, in load order (relative to beat-boredom/). */
const CORE = [
  'burp/engine/kit.js',
  'burp/engine/lib.js',
  'burp/core/flags.js',
  'burp/core/obj3d.js',
  'burp/games/_lib/gl.js',
  'burp/games/_lib/board3d.js',
  'burp/games/_lib/gloss3d.js',
  'burp/games/_lib/premium.js',
];

const PACKED = /^(blob|data):/;

/**
 * name → URL from the page's text/x-burp-res lists. A page can carry two lists: its own (packed into blob: URLs in a
 * single-file copy) and the one of an embedded component (BeatBoredom.dc.html), which a single-file copy leaves as
 * plain network URLs. Packed URLs always win: letting the later list win sent every file over the network.
 */
function resMap(): Record<string, string> {
  const out: Record<string, string> = { ...packBlobs() };
  document.querySelectorAll<HTMLScriptElement>('script[type="text/x-burp-res"][data-res]').forEach((s) => {
    const n = s.getAttribute('data-res'), u = s.src;
    if (!n || !u) return;
    if (!out[n] || (PACKED.test(u) && !PACKED.test(out[n]))) out[n] = u;
  });
  return out;
}

/**
 * The runtime pack (dist/beat-boredom-res.js, built from the same list): name → source. Each source becomes a blob: URL
 * once, so a normal page loads the games exactly like a single-file copy: one request instead of ~50.
 */
const blobs: Record<string, string> = {};
function packBlobs(): Record<string, string> {
  const src = (window as unknown as { __BB_RES?: Record<string, string> }).__BB_RES;
  if (src) for (const n in src) {
    if (!blobs[n]) blobs[n] = URL.createObjectURL(new Blob([src[n] + '\n//# sourceURL=' + ROOT + n], { type: 'text/javascript' }));
  }
  return blobs;
}

let packP: Promise<void> | null = null;
/**
 * Loads the runtime pack once, unless the page already carries packed copies (a single-file copy). Without the pack
 * (a failed request) every file loads on its own, as before.
 */
export function ensurePack(): Promise<void> {
  if (!packP) {
    const packed = Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="text/x-burp-res"]')).some((s) => PACKED.test(s.src));
    packP = packed || (window as unknown as { __BB_RES?: unknown }).__BB_RES
      ? Promise.resolve()
      : new Promise<void>((ok) => {
          const s = document.createElement('script');
          s.src = ROOT + 'dist/beat-boredom-res.js';
          s.onload = () => ok();
          s.onerror = () => ok(); // no pack: files load one by one
          document.head.appendChild(s);
        });
  }
  return packP;
}

/** URL of a project file (path relative to the project root). null only for optional packed-only files. */
export function res(rel: string): string | null {
  const packed = resMap()[rel];
  if (packed) return packed;
  if (rel === 'three.cjs' || rel === 'planck.min.js') return null; // only a published page carries these
  return ROOT + rel;
}

/** Burp's resource names → this project's paths. */
function mapBurpName(name: string): string | null {
  if (name.startsWith('burp/')) return 'beat-boredom/' + name;
  if (name === 'assets/3d/engine/explainer-gl.js') return 'assets/3d/explainer-gl.js';
  const m = /^assets\/3d\/(glossy-300|rewards|streak-365)\/(.+)$/.exec(name);
  if (m) return 'assets/3d/' + m[2];
  if (name.startsWith('assets/3d/games/')) return 'beat-boredom/' + name;
  if (name === 'three.cjs') return name;
  return null;
}

/**
 * Installs BURP.res before any Burp file runs (obj3d.js and gl.js read it while they load), and BURP.warm3d, which
 * premium.js asks before it warms up three.js (warm3d below).
 */
function installRes(): void {
  const B = burp();
  if (B.__opendevvRes) return;
  B.__opendevvRes = true;
  B.res = (name: string) => {
    const rel = mapBurpName(name);
    return rel ? res(rel) : null;
  };
  B.warm3d = warm3d;
}

const loading: Record<string, Promise<void>> = {};

/** Loads one script (relative to the project root) once. Scripts already on the page (in <helmet>) are reused. */
export function script(rel: string): Promise<void> {
  const url = res(rel) || ROOT + rel;
  const hit = loading[url] as Promise<void> | undefined;
  if (hit) return hit;
  try {
    const abs = new URL(url, document.baseURI).href;
    for (const s of Array.from(document.scripts)) {
      if (s.src === abs && s.type !== 'text/x-burp-res') return (loading[url] = Promise.resolve());
    }
  } catch {
    /* unusual base URL: just load it */
  }
  return (loading[url] = new Promise<void>((ok, fail) => {
    const s = document.createElement('script');
    s.src = url;
    s.async = false;
    s.onload = () => ok();
    s.onerror = () => {
      delete loading[url];
      fail(new Error('Could not load ' + rel));
    };
    document.head.appendChild(s);
  }));
}

/**
 * Loads several scripts: every download starts at once and they still run in list order (scripts inserted with
 * async = false run in insertion order, also after files a previous call inserted). Loading them one after another
 * cost a full round trip per file: about 0.8 s each on the project server, 8 s before the first game could start.
 */
function ordered(list: string[]): Promise<void> {
  return Promise.all(list.map((f) => script(f))).then(() => undefined);
}

let coreP: Promise<void> | null = null;

/** The Burp kit, its 3D layers and the object loader. */
export function ensureCore(): Promise<void> {
  if (!coreP) {
    installRes();
    ensureFonts();
    coreP = ensurePack().then(() => ordered(CORE.map((f) => 'beat-boredom/' + f))).then(() => {
      if (!burp().games || !burp().kit) throw new Error('The game kit did not start');
    });
    coreP.catch(() => (coreP = null));
  }
  return coreP;
}

const gameP: Record<string, Promise<void>> = {};

/**
 * Loads one game's files (its group helper first). Pacman has none: it registers from TypeScript.
 * The game's files are inserted right after the kit's, so all of them download together and run in order.
 */
export function ensureGame(meta: GameMeta): Promise<void> {
  const hit = gameP[meta.id];
  if (hit) return hit;
  const p = (async () => {
    await ensurePack(); // the game's files come from the pack too
    const core = ensureCore();
    if (meta.kind === 'pacman') {
      await Promise.all([core, ensureRobots()]);
      return;
    }
    // Shared scripts register against the kit as soon as they execute.
    await core;
    await ordered((meta.group ? [`burp/games/_shared/${meta.group}.js`] : []).concat(meta.files).map((f) => 'beat-boredom/' + f));
    if (!burp().games!.has(meta.id)) throw new Error(meta.name + ' did not register');
  })();
  gameP[meta.id] = p;
  p.catch(() => delete gameP[meta.id]);
  return p;
}

/** Renderer names of software WebGL: the same pattern as SOFT_GL in assets/3d/explainer-gl.js (keep them in step). */
const SOFT_GL = /swiftshader|llvmpipe|software/i;
/** The answer of the loader's own probe (softwareGL), null until it has asked. */
let softProbe: boolean | null = null;

/**
 * Whether WebGL runs in software, answered at once. When the engine script is on the page the engine answers
 * (X3G.softwareGL in assets/3d/explainer-gl.js, memoised there and shared with the mascot scheduler). Before that the
 * loader asks the same question itself, the way the engine does: one throwaway WebGL context names its renderer and
 * is released at once. That answer is kept until the engine runs (its own reading then costs no context), so a page
 * makes one probe context either way, and no decision waits for the engine script.
 */
function softwareGL(): boolean {
  const X = window.X3G;
  if (X && typeof X.softwareGL === 'function' && (softProbe === null || X.K)) return !!X.softwareGL();
  if (softProbe === null) {
    softProbe = false;
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const e = gl && gl.getExtension('WEBGL_debug_renderer_info');
      softProbe = SOFT_GL.test(String((gl && e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) || ''));
      const lose = gl && gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    } catch {
      softProbe = false;
    }
  }
  return softProbe;
}

/**
 * Whether the games' 3D on this page is decoration that software WebGL cannot afford: the page is not about its 3D
 * objects (Beat Boredom.dc.html marks itself <html data-3d="content">) and WebGL runs in software (softwareGL above).
 * There the mascot scheduler draws no decorative icon, and starting a 3D renderer (the glossy engine, or the kit's
 * piece renderer that premium.js warms up) holds the main thread for seconds. So no 3D is warmed up ahead: the icons
 * are not loaded (iconsReady stays false and the launcher shows each game's glyph instead, iconsNeverDraw), the idle
 * prefetch waits, a warm-up downloads the games but not Pacman's robots and engine, and premium.js (asking warm3d)
 * leaves three.js to the first game that draws with it. The answer is immediate, also on a page without the engine
 * script (the BeatBoredom components on their own), so with a GPU every load and start happens exactly as before; the
 * one addition is the probe's throwaway context.
 */
function decorOnSoftwareGL(): boolean {
  return document.documentElement.getAttribute('data-3d') !== 'content' && softwareGL();
}

/**
 * premium.js's three.js warm-up asks here (BURP.warm3d) instead of making a check of its own, so the answer has one
 * home: `warm` runs now, or never where the page's 3D is decoration on software WebGL. The answer is immediate, so with
 * a GPU the warm-up starts at the moment it always has.
 */
function warm3d(warm: () => void): void {
  if (!decorOnSoftwareGL()) warm();
}

/**
 * Whether the 3D icons can never draw on this page: the engine failed to start (no WebGL), or the page's 3D is
 * decoration on software WebGL, where the mascot scheduler draws none (decorOnSoftwareGL). False wherever the icons
 * draw, also while they load, so the launcher shows the games' glyphs only where no icon will come.
 */
export function iconsNeverDraw(): boolean {
  return !!window.X3G?.failed || decorOnSoftwareGL();
}

/**
 * Downloads games before they are opened, so they start the moment the play dialog has grown in. Called when the
 * user shows interest (the ring, the All games dialog, a card under the pointer, the AI Coding suggestion).
 */
export function warmGames(list: GameMeta[]): void {
  // Pacman's download is the robots and the glossy engine, 3D only: there it waits for its play dialog.
  const games = decorOnSoftwareGL() ? list.filter((g) => g.kind !== 'pacman') : list;
  games.forEach((g) => ensureGame(g).catch(() => undefined));
}

/** Resolves when the X3G renderer (assets/3d/explainer-gl.js) is ready, or null when it cannot start. */
export function x3gReady(): Promise<any> {
  const X = window.X3G;
  if (!X) return Promise.resolve(null);
  if (X.THREE && X.K) return Promise.resolve(X);
  return new Promise((ok) => {
    let done = false;
    const fin = (v: any) => {
      if (!done) {
        done = true;
        ok(v);
      }
    };
    if (typeof X.onReady === 'function') X.onReady(() => fin(X));
    if (X.ready && typeof X.ready.then === 'function') X.ready.then(() => fin(X.THREE ? X : null), () => fin(null));
    setTimeout(() => fin(X.THREE ? X : null), 15000);
  });
}

let robotsP: Promise<any> | null = null;

/** OpenDevv's robots (assets/3d/opendevv-gl-robots.js) and their choreography, then the renderer. */
export function ensureRobots(): Promise<any> {
  if (!robotsP) {
    robotsP = (async () => {
      const X = window.X3G;
      if (!X || !X.view) await script('assets/3d/explainer-gl.js');
      if (!window.X3G?.defs?.['bot-planner']) await ordered(['assets/3d/opendevv-gl-motion.js', 'assets/3d/opendevv-gl-robots.js']);
      return x3gReady();
    })();
    robotsP.catch(() => (robotsP = null));
  }
  return robotsP;
}

let iconsP: Promise<boolean> | null = null;

/** Every 3D icon the cards and the launcher draw (gm-* game marks, glossy catalog objects, the Rope Rescue hero). */
export function ensureIcons(): Promise<boolean> {
  if (decorOnSoftwareGL()) return Promise.resolve(false);
  if (!iconsP) {
    iconsP = (async () => {
      installRes();
      await ensurePack(); // obj3d and the object files it loads come from the pack
      await script('beat-boredom/burp/core/obj3d.js');
      await ensureRobots();
      const B = burp();
      if (B.obj && B.obj.load) await B.obj.load(ICON_IDS.filter((id) => !id.startsWith('bot-')));
      await x3gReady();
      const ok = ICON_IDS.every((id) => !!window.X3G?.defs?.[id]);
      // canvases that were attached before their object existed draw it now
      try {
        window.OpenDevvMascot?.refresh?.();
      } catch {
        /* older mascot bundle */
      }
      return ok;
    })();
    iconsP.catch(() => (iconsP = null));
  }
  return iconsP;
}

/** The kit's fonts: Orbitron (numbers), Chakra Petch (game text) and Outfit (labels). */
export function ensureFonts(): void {
  if (document.getElementById('bb-fonts')) return;
  const l = document.createElement('link');
  l.id = 'bb-fonts';
  l.rel = 'stylesheet';
  l.href = ROOT + 'vendor/fonts.css';
  document.head.appendChild(l);
}

/** After the page settles: the icons (so the launcher opens with every icon drawn) and the game kit. */
export function prefetch(): void {
  if (decorOnSoftwareGL()) return;
  const go = () => {
    ensureIcons().catch(() => undefined);
    ensureCore().catch(() => undefined);
  };
  const w = window as unknown as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => void };
  if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 1500);
}
