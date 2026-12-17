/**
 * shared/tint3d.ts
 *
 * Recolours an X3G object (assets/3d/explainer-gl.js) to another accent colour without touching its neutrals or its
 * signal colours. Every robot and utility object is drawn from a white / grey shell plus one accent colour (its
 * collection or category colour, see window.OPENDEVV_3D), so a tint only needs to move the hues that sit near that
 * accent: green "pass" lights and red "fail" marks keep their meaning.
 *
 * Original colours are kept in material.userData, so a tint can be changed or removed any number of times. Materials
 * are often shared by several meshes of one object; each material is processed once per call.
 * Used by the mascot scheduler (tinted tiles in the 3D Studio) and by the 3D Studio's viewer and exports.
 */

type AnyObj = any;

const KEYS = ['color', 'emissive'] as const;

/** Materials of one object (meshes can hold an array). */
export function materialsOf(o: AnyObj): AnyObj[] {
  const m = o && o.material;
  return !m ? [] : Array.isArray(m) ? m : [m];
}

/** Every distinct material under `root`. */
export function allMaterials(root: AnyObj): AnyObj[] {
  const seen = new Set<AnyObj>();
  if (root && root.traverse) root.traverse((o: AnyObj) => materialsOf(o).forEach((m) => seen.add(m)));
  return [...seen];
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/**
 * Moves every colour whose hue is within ±0.07 of `baseHex` to the hue of `hex`, keeping each part's relative
 * saturation and lightness so shading and highlights survive. `T` is the three.js namespace (X3G.THREE).
 */
export function tintObject(root: AnyObj, T: AnyObj, hex: string, baseHex: string): void {
  if (!root || !T || !hex || !baseHex) return;
  const space = T.SRGBColorSpace;
  const target = new T.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, space);
  const base = new T.Color(baseHex).getHSL({ h: 0, s: 0, l: 0 }, space);
  for (const m of allMaterials(root)) {
    for (const k of KEYS) {
      const c = m[k];
      if (!c || !c.isColor) continue;
      const key = '__tint0_' + k;
      if (m.userData[key] == null) m.userData[key] = c.getHex();
      else c.setHex(m.userData[key]);
      const hsl = c.getHSL({ h: 0, s: 0, l: 0 }, space);
      if (hsl.s < 0.18 || hsl.l < 0.04) continue; // neutrals (shells, rubber, ink) stay as they are
      let dh = hsl.h - base.h;
      dh -= Math.round(dh);
      if (Math.abs(dh) > 0.07) continue; // another meaning (signal green, warning red): keep it
      const h = (((target.h + dh) % 1) + 1) % 1;
      const s = clamp01(target.s * (hsl.s / Math.max(0.05, base.s)));
      const l = clamp01(hsl.l + (target.l - base.l) * (k === 'emissive' ? 0.5 : 1));
      c.setHSL(h, s, l, space);
    }
  }
}

/** Puts back every colour a tint changed. */
export function untintObject(root: AnyObj): void {
  for (const m of allMaterials(root)) {
    for (const k of KEYS) {
      const key = '__tint0_' + k;
      if (m.userData && m.userData[key] != null && m[k] && m[k].isColor) {
        m[k].setHex(m.userData[key]);
        delete m.userData[key];
      }
    }
  }
}

/** The accent colour of an asset id from window.OPENDEVV_3D / X3G defs ('#rrggbb'), or '' when unknown. */
export function accentOf(id: string): string {
  const A = (window as AnyObj).OPENDEVV_3D;
  const X = (window as AnyObj).X3G;
  const d = X && X.defs && X.defs[id];
  if (!A || !d) return '';
  if (d.col && A.collections && A.collections[d.col]) return A.collections[d.col].color;
  // Stage objects keep the accent they are drawn with (opendevv-gl-stage.js), which can differ from their category:
  // the stop icon is red among the teal shell tools.
  if (typeof d.accent === 'number') return '#' + d.accent.toString(16).padStart(6, '0');
  // Tool icons and MCP tiles publish their own category maps (opendevv-gl-tools.js, opendevv-gl-mcp.js).
  const own = d.group === 'tool' ? A.toolCategories : d.group === 'mcp' ? A.mcpCategories : null;
  if (d.cat && own && own[d.cat]) return own[d.cat].color;
  if (d.cat && A.utilityCategories && A.utilityCategories[d.cat]) return A.utilityCategories[d.cat].color;
  if (d.group === 'glossy') return '#47DCCB';
  return '';
}
