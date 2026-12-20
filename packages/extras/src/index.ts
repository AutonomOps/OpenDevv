/**
 * extras/index.ts
 *
 * Public surface of the Extras runtime (dist/extras.js). Each Extras page loads the bundle in its <helmet>, then its
 * logic class creates the controller for its tool and binds the template to controller.view():
 *
 *   const X = window.OpenDevv.extras;
 *   this.ctl = new X.StudioController('docforge', () => this.forceUpdate(), React);
 *
 * React components for the pieces templates cannot express are registered as globals:
 *   <x-import component-from-global-scope="OpenDevvMarkdown" text="{{ outputText }}">
 *   <x-import component-from-global-scope="OpenDevvMermaid" code="{{ code }}" on-rendered="{{ onRendered }}">
 */
export { FEATURES, GROUPS, featureById, featureUrl } from './registry';
export { StudioController, STUDIOS, PAIN_POINTS } from './studio';
export { ribbonView, RIBBON_FOR } from './studio/ribbon';
export { studioPower } from './studio/power';
export { studioExtra, restoreShared, EXPERTS_PREFILL_KEY } from './studio/extra';
export { studioPlus2 } from './studio/plus2';
export { studioPlus3 } from './studio/plus3';
export { docHealth } from './studio/docHealth';
export { textStats, splitVersions, extractCode } from './studio/text';
export { selfTest } from './selftest';
export { amplifySelfTest } from './amplify/selftest';
export { workspacesSelfTest } from './workspace/selftest';
export { workflowsSelfTest } from './workspace/workflowsSelfTest';
export { compareSelfTest } from './compare/selftest';
export { millionSelfTest } from './library/millionSelfTest';
export { labSelfTest } from './library/labSelfTest';
export { CONTEXT_BUDGETS, CONTEXT_ROT_SHARE, fmtTokens, estimateTokens } from './tokens';
export { FlowIQController, DIALECTS } from './flowiq/controller';
export { flowView } from './flowiq/view';
export { flowIqPlus } from './flowiq/plus';
export { flowIqSelfTest } from './flowiq/selftest';
export { CodeVizController, VIZ_TABS } from './codeviz/controller';
export { vizView } from './codeviz/view';
export { codeVizPlus } from './codeviz/plus';
export { codeVizSelfTest } from './codeviz/selftest';
export { analyze } from './codeviz/graph';
export { highlight, tokenColor } from './syntax';
export { CodeView } from './components/Code';
export { CodeGraph } from './components/CodeGraph';
export { AmplifyController } from './amplify/controller';
export { CompareController, AI_ACTIONS as COMPARE_AI_ACTIONS } from './compare/controller';
export { ReviewController } from './review/controller';
export { reviewView } from './review/view';
export { dashboardWorkspaces, loadDashboard, parseRepo as parseRepoRef } from './review/dashboard';
export { TestPilotController } from './testpilot/controller';
export { testPilotView } from './testpilot/view';
export { testPilotPlus } from './testpilot/plus';
export { testPilotSelfTest } from './testpilot/selftest';
export { compareView } from './compare/view';
export { ProjectState } from './project';
export { MillionController } from './library/millionController';
export { PromptLabController } from './library/promptLabController';
export { WorkspacesController } from './workspace/workspacesController';
export { workspacesView } from './workspace/workspacesView';
export { WorkflowsController } from './workspace/workflowsController';
export { NetworkEdges } from './components/NetworkEdges';
export { Img } from './components/Img';
export { Counter } from './components/Counter';
export { ask, askJSON, connectionLabel, enableTestMode, resolveSettings, NotConnectedError } from './ai';
export { sampleProject } from './files';
export { syncTheme, isEmbedded, sendToAICoding, copyText, downloadText } from './state';
export { Markdown } from './components/Markdown';
export { Mermaid, renderMermaid } from './components/Mermaid';
export { Studio3DController } from './studio3d/controller';
export { studio3dView } from './studio3d/view';
export { studio3dSelfTest } from './studio3d/selftest';
export { suiteSelfTest } from './studio/suiteSelfTest';
export { Stage as Stage3D } from './studio3d/Stage';
export { registerImport as importGlb, inspectGlb } from './studio3d/glbRead';
export { applyRobotSwap, currentToolId } from './robotSwap';
export { takeFlowIqHandoff, takeTestPilotHandoff, studioUrlParams } from './handoffs';
export { docHealth as docHealthOf } from './studio/docHealth';
export { STUDIOS as STUDIO_CONFIGS } from './studio';
export { loadHistory } from './state';
export { DocLibraryController, TemplateGalleryController } from './library/docLibrary';
export { Toast, toast } from './components/Toast';
export { CodeEditor, Sections } from './components/CodeEditor';
export { studioWhisper3 } from './studio/whisper3';
export { projectModels, setProjectModel, currentProjectModel } from './projectModel';
// Flat stand-ins for the robots where a page cannot draw them (Mascot's children): the bot glyph and an object's colour.
export { BOT_GLYPH, objectColor } from '../../runtime/src/shared/flat3d';
