/**
 * extras-entry.ts: entry point of dist/extras.js, the runtime of the Extras pages (the OpenDevv feature set).
 *
 * Exposes the controllers and helpers on window.OpenDevv.extras and the React components the templates mount through
 * <x-import component-from-global-scope="…">: OpenDevvMarkdown, OpenDevvMermaid, OpenDevvCode (highlighted code panel),
 * OpenDevvCodeGraph (CodeViz's interactive graph), OpenDevvNetworkEdges and OpenDevvImg (runtime image sources). Pages load it together with dist/mascot.js
 * for their robots.
 */
import '../../../runtime/src/shared/legacy';
import * as extras from '../../../extras/src/index';

window.OpenDevv = { ...(window.OpenDevv || {}), extras };
const w = window as unknown as Record<string, unknown>;
w.OpenDevvMarkdown = extras.Markdown;
w.OpenDevvMermaid = extras.Mermaid;
w.OpenDevvCode = extras.CodeView;
w.OpenDevvCodeGraph = extras.CodeGraph;
w.OpenDevvNetworkEdges = extras.NetworkEdges;
w.OpenDevvImg = extras.Img;
w.OpenDevvCounter = extras.Counter;
w.OpenDevvStage3D = extras.Stage3D;
w.OpenDevvToast = extras.Toast;
w.OpenDevvCodeEditor = extras.CodeEditor;
w.OpenDevvSections = extras.Sections;
// A robot picked for this tool in the 3D Studio replaces the tool's default hero robot (src/extras/robotSwap.ts).
extras.applyRobotSwap();
