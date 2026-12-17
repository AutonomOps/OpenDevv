/**
 * index.ts: entry point of dist/opendevv.js.
 *
 * The bundle is a classic script (IIFE), loaded from each page's <helmet>. It exposes the runtime on
 * window.OpenDevvModules; the Design Components wait for it and mount their store:
 *   OpenDevv.dc.html     → new OpenDevvModules.app.OpenDevvStore(...)   (the OpenDevv design)
 *   OpenDevv-v0.dc.html  → new OpenDevvModules.v0.Store(...)           (the legacy design)
 * OpenDevv-Graph (src/opendevv-graph) ships here too: window.OpenDevvModules.graph, and its canvas renderer as the
 * global component `OpenDevvGraphCanvas` (mounted with <x-import component-from-global-scope>).
 *
 * Import order matters: the legacy-storage migration must run before any store reads its settings.
 */
import '../../../runtime/src/shared/legacy';
import * as app from '../app';
import * as v0 from '../classic-root';
import * as graph from '../../../graph/src';
import { AskAnswer } from '../../../ask-code/src/AskAnswer';
import { CodeWidget } from '../../../ask-code/src/view/CodeWidget';
import { GlossyObject } from '../../../ask-code/src/view/GlossyObject';
import { BuildUp } from '../../../graph/src/BuildUp';

/** Build stamp, replaced by the build script. */
export const VERSION = '__OPENDEVV_VERSION__';

window.OpenDevvModules = { app, v0, graph, version: VERSION };
(window as unknown as Record<string, unknown>).OpenDevvGraphCanvas = graph.GraphCanvas;
// The first index of a repository, drawn live (opendevv-graph/BuildUp.tsx)
(window as unknown as Record<string, unknown>).OpenDevvGraphBuildUp = BuildUp;
// Ask Code's answer renderer (Markdown + citation chips + AIMinds visual cards)
(window as unknown as Record<string, unknown>).OpenDevvAskAnswer = AskAnswer;
// The code-widget renderer (light and glossy skins), shared with dist/present.js
(window as unknown as Record<string, unknown>).OpenDevvCodeWidget = CodeWidget;
// One glossy 3D object (assets/3d/opendevv-gl-glossy.js) in a canvas, for the glossy graph style
(window as unknown as Record<string, unknown>).OpenDevvGlossyObject = GlossyObject;
