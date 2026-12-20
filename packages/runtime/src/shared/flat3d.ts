/**
 * shared/flat3d.ts
 *
 * Flat stand-ins for the glossy 3D objects. Where a page's decorative 3D objects can never be drawn (no WebGL, or
 * software WebGL on a page that is not <html data-3d="content">), <OpenDevvMascot> shows its children in place of
 * the canvas (visuals/src/mascot/Mascot.tsx). Pages build those children from a glyph (24-unit SVG path data) and a
 * colour; these are the ones several pages share. With a GPU the children never reach the page.
 */
import { accentOf } from './tint3d';

/**
 * A robot's head (Lucide "bot", ISC; see THIRD_PARTY_NOTICES.md): the flat glyph of a robot as such, one that stands
 * for no step, tool or page of its own (a persona, an expert, a specialist, the asset library's robots) or for agents.
 */
export const BOT_GLYPH =
  'M12 8V4H8 M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z M2 14h2 M20 14h2 M15 13v2 M9 13v2';

/** A cube, the 3D assets icon: the flat glyph of a utility object shown for its own sake (the asset library). */
export const OBJECT_GLYPH = 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M21 7l-9 5-9-5';

/**
 * The accent colour the kits draw an object with ('#rrggbb': a robot's collection colour, a utility object's category
 * colour; see accentOf), so its flat stand-in keeps the object's colour. `fallback` when that is unknown: outside a
 * browser (tests, server renders), before the kit scripts ran, or for an id that no loaded kit defines.
 */
export function objectColor(id: string, fallback = 'var(--e-accent)'): string {
  return (typeof window !== 'undefined' && !!id && accentOf(id)) || fallback;
}
