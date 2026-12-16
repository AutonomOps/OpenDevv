/**
 * mascot.ts: entry point of dist/mascot.js.
 *
 * Pages that show 3D objects but do not run the app (landing, features, docs, galleries) load only this bundle,
 * after the renderer scripts in assets/3d/. It defines window.OpenDevvMascot for
 * <x-import component-from-global-scope="OpenDevvMascot">. The app pages load it next to dist/opendevv.js.
 */
import { Mascot } from '../../../visuals/src/mascot/Mascot';

window.OpenDevvMascot = Mascot;
