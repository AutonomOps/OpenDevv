/**
 * present-entry.ts: entry point of dist/present.js, the runtime of Quick PPT, Quick PDF, the Experts Chat code-graph
 * attachment and the Design Library's "Code widgets" tab.
 *
 *   window.OpenDevvPresent = { PresentController, GraphAttach, codeWidgetGallery, version }
 *   window.OpenDevvSummaryPage   one A4 page of a PDF summary (React, mounted with <x-import component-from-global-scope>)
 *   window.OpenDevvGraphCanvas   the OpenDevv-Graph canvas, defined here only when dist/opendevv.js has not done it
 *   window.OpenDevvCodeWidget    the code-widget renderer (light / glossy), likewise
 *
 * Pages that use it also load the AIMinds layers it reads at run time: app/aiminds-design.js (AIM_DESIGN),
 * app/aiminds-export.js (AIM_EXPORT) and visuals/runtime/browser.js (AIMVisual).
 */
import { PresentController } from '../../../presentations/src/controller';
import { GraphAttach } from '../../../presentations/src/graphAttach';
import { codeWidgetGallery, galleryScene } from '../../../presentations/src/gallery';
import { SummaryPage } from '../../../presentations/src/SummaryPage';
import { GraphCanvas } from '../../../graph/src/GraphCanvas';
import { CodeWidget } from '../../../ask-code/src/view/CodeWidget';
import { ensureGraph } from '../../../graph/src/indexer';
import { parseFile } from '../../../graph/src/parse';
import { createMcpServer } from '../../../graph/src/mcp';
import { shapeCheck } from '../../../graph/src/shapes';
import { gql } from '../../../graph/src/gql';
import { ensureKnowledge } from '../../../graph/src/knowledge';
import { pdfText, captionsText } from '../../../graph/src/media';
import { planRename, applyRename, renameText, undoRename, replaceWord } from '../../../graph/src/refactor';
import { dataFlow, dataFlowText, traceVariable } from '../../../graph/src/dataflow';
import { contractsOf, contractBreaks, registryLinks, registryText, sameContract, normPath, repoKey, satisfies, registrySummary, forgetRepo } from '../../../graph/src/contracts';
import { reviewChange, changesFromDiff, SUMMARY_MARK, findingMark, noisy } from '../../../graph/src/review';
import { detectChanges } from '../../../graph/src/api';
import { graphReport } from '../../../graph/src/analysis';
import { setKvBackend } from '../../../workspaces/src/kv';
import { toNodeLink } from '../../../graph/src/exporters';

const w = window as unknown as Record<string, unknown>;
w.OpenDevvPresent = { PresentController, GraphAttach, codeWidgetGallery, galleryScene, graph: { ensureGraph, ensureKnowledge, parseFile, createMcpServer, shapeCheck, gql, pdfText, captionsText, planRename, applyRename, renameText, undoRename, replaceWord, dataFlow, dataFlowText, traceVariable, contractsOf, contractBreaks, registryLinks, registryText, sameContract, normPath, repoKey, satisfies, registrySummary, forgetRepo, reviewChange, changesFromDiff, SUMMARY_MARK, findingMark, noisy, detectChanges, graphReport, toNodeLink, setKvBackend }, version: '__OPENDEVV_VERSION__' };
w.OpenDevvSummaryPage = SummaryPage;
if (!w.OpenDevvGraphCanvas) w.OpenDevvGraphCanvas = GraphCanvas;
if (!w.OpenDevvCodeWidget) w.OpenDevvCodeWidget = CodeWidget;
