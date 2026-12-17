/**
 * extras/registry.ts
 *
 * Every Extras tool (the OpenDevv feature set, rebuilt for OpenDevv): where its page lives, how it is grouped in the
 * OpenDevv side menu, its robot, and its sub-tabs. The OpenDevv shell builds the Extras menu and hub from this list,
 * and each tool page reads its own entry for its header.
 */

export type ExtrasGroup = 'context' | 'create' | 'code';

export interface ExtrasTab {
  id: string;
  label: string;
}

export interface ExtrasFeature {
  id: string;
  label: string;
  /** Page at the project root (opened on its own or inside the OpenDevv app). */
  file: string;
  group: ExtrasGroup;
  /** One line under the name. */
  blurb: string;
  /** Robot shown in the hero (assets/3d/opendevv-gl-robots.js). */
  robot: string;
  /** Utility object shown next to it (assets/3d/opendevv-gl-utility.js). */
  prop: string;
  /** SVG path data for the 24×24 menu icon. */
  icon: string;
  /** Sub-tabs listed under the tool in the menu. */
  tabs?: ExtrasTab[];
  /** Was this tool in OpenDevv's side navigation (as opposed to a section of another page)? */
  nav: boolean;
  /** False while the page is still being rebuilt; the menu lists it as coming next. */
  ready?: boolean;
}

export const GROUPS: { id: ExtrasGroup; label: string; blurb: string }[] = [
  { id: 'context', label: 'Context', blurb: 'Pick the right files and prompts' },
  { id: 'create', label: 'Create', blurb: 'Write, plan and chat with experts' },
  { id: 'code', label: 'Code', blurb: 'Review, test, document and visualise' },
];

export const FEATURES: ExtrasFeature[] = [
  { id: 'amplify', label: 'Amplify Prompt', file: 'Extras - Amplify Prompt.dc.html', group: 'context', nav: true, robot: 'bot-context-curator', prop: 'u-context-stack', blurb: 'Pick files, shape the instructions, copy a perfect prompt', icon: 'M4 6h16M4 12h10M4 18h7M17 14l3 3-3 3' },
  { id: 'workspaces', label: 'Workspaces', file: 'Extras - Workspaces.dc.html', group: 'context', nav: true, robot: 'bot-orchestrator', prop: 'u-folder', blurb: 'Every project you opened, with stats', icon: 'M3 7h7l2 2h9v10H3zM3 7V5h6' },
  { id: 'workflows', label: 'Workflows', file: 'Extras - Workflows.dc.html', group: 'context', nav: true, robot: 'bot-integrator', prop: 'u-pipeline', blurb: 'Saved file sets and prompts you reuse', icon: 'M5 5h5v5H5zM14 14h5v5h-5zM10 7.5h4a2 2 0 0 1 2 2V14' },
  { id: 'compare', label: 'File Compare', file: 'Extras - File Compare.dc.html', group: 'context', nav: true, robot: 'bot-diff-reader', prop: 'u-diff', blurb: 'Text, file and folder diffs with an AI summary', icon: 'M8 3v18M16 3v18M3 8h5M16 16h5M3 16h5M16 8h5' },
  { id: 'mind', label: "What's on Your Mind", file: "Extras - What's on Your Mind.dc.html", group: 'create', nav: true, robot: 'bot-thinker', prop: 'u-chat', blurb: 'Turn rough thoughts into a clear message', icon: 'M12 3a7 7 0 0 1 4 12.7V18H8v-2.3A7 7 0 0 1 12 3zM9 21h6' },
  { id: 'prompts', label: '1 Million Prompts', file: 'Extras - 1 Million Prompts.dc.html', group: 'create', nav: true, robot: 'bot-librarian', prop: 'u-document', blurb: 'A generative library of expert prompts', icon: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM8 7h6M8 11h8' },
  { id: 'promptlab', label: 'Prompt Lab', file: 'Extras - Prompt Lab.dc.html', group: 'create', nav: true, robot: 'bot-prompt-enhancer', prop: 'u-wand', blurb: 'Your prompts, expert network and framework builder', icon: 'M9 3h6M10 3v6L5 18a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3', tabs: [{ id: 'my-prompts', label: 'My Prompts' }, { id: 'expert-network', label: 'Expert Network' }, { id: 'framework-builder', label: 'Framework Builder' }] },
  { id: 'experts', label: 'Experts Chat', file: 'Extras - Experts Chat.dc.html', group: 'create', nav: true, robot: 'bot-reasoner', prop: 'u-brain-chip', blurb: 'Chat with specialist AI experts', icon: 'M4 5h16v11H8l-4 4zM8 9h8M8 12h5' },
  { id: 'studio3d', label: '3D Studio', file: 'Extras - 3D Studio.dc.html', group: 'create', nav: false, robot: 'bot-ui-architect', prop: 'u-memory-crystal', blurb: 'Preview, pose and export the robots and props: GLB, USDZ, PNG, GIF', icon: 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M21 7l-9 5-9-5', tabs: [{ id: 'robots', label: 'Robots' }, { id: 'utility', label: 'Utility' }, { id: 'glossy', label: 'Glossy' }, { id: 'tool', label: 'Tools' }, { id: 'mcp', label: 'MCP servers' }] },
  { id: 'blueprint', label: 'Blueprint AI', file: 'Extras - Blueprint AI.dc.html', group: 'create', nav: true, robot: 'bot-architect', prop: 'u-document', blurb: 'PRDs, tech specs and architecture from an idea', icon: 'M3 3h18v18H3zM3 9h18M9 21V9' },
  { id: 'docforge', label: 'DocForge AI', file: 'Extras - DocForge AI.dc.html', group: 'create', nav: true, robot: 'bot-doc-writer', prop: 'u-document', blurb: 'READMEs, API references and guides from code', icon: 'M6 3h9l5 5v13H6zM14 3v6h6M9 13h8M9 17h6' },
  { id: 'whisper', label: 'CodeWhisper', file: 'Extras - CodeWhisper.dc.html', group: 'code', nav: true, robot: 'bot-ts-dev', prop: 'u-braces', blurb: 'Explain, improve, complete or translate code', icon: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13 5l-2 14' },
  { id: 'testpilot', label: 'TestPilot AI', file: 'Extras - TestPilot AI.dc.html', group: 'code', nav: true, robot: 'bot-test-automator', prop: 'u-test-tube', blurb: 'Pick a module, see what is untested, generate tests that fit your stack', icon: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M8 14h8', tabs: [{ id: 'gaps', label: 'Coverage gaps' }, { id: 'plan', label: 'Flight plan' }, { id: 'tests', label: 'Generated tests' }] },
  { id: 'codehawk', label: 'CodeHawk AI', file: 'Extras - CodeHawk AI.dc.html', group: 'code', nav: true, robot: 'bot-reviewer', prop: 'u-magnifier', blurb: 'Severity-ranked code review with line references', icon: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z' },
  { id: 'insights', label: 'CodeInsights AI', file: 'Extras - CodeInsights AI.dc.html', group: 'code', nav: true, robot: 'bot-arch-validator', prop: 'u-gauge', blurb: 'Pain-point dashboards for frontend and Spring Boot', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { id: 'flowiq', label: 'Flow IQ', file: 'Extras - Flow IQ.dc.html', group: 'code', nav: true, robot: 'bot-system-designer', prop: 'u-pipeline', blurb: 'Schemas, UML, sequences and flows from a sentence or code', icon: 'M5 4h5v5H5zM14 15h5v5h-5zM7.5 9v3.5a2 2 0 0 0 2 2H14', tabs: [
    { id: 'db-schema', label: 'DB Schema Designer' }, { id: 'uml', label: 'UML Diagrams' }, { id: 'sequence', label: 'Sequence Diagram' }, { id: 'flow', label: 'Flow Diagram' },
    { id: 'api', label: 'API Designer' }, { id: 'data-map', label: 'Data Map (ETL)' }, { id: 'use-case', label: 'Use Case' }, { id: 'state-machine', label: 'State Machine' },
  ] },
  { id: 'codeviz', label: 'CodeViz AI', file: 'Extras - CodeViz AI.dc.html', group: 'code', nav: true, robot: 'bot-researcher', prop: 'u-repo', blurb: 'See how your code fits together', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5', tabs: [
    { id: 'code-graphs', label: 'Code Graphs' }, { id: 'flow-diagrams', label: 'Flow Diagrams' }, { id: 'call-trees', label: 'Call Trees' },
    { id: 'dependencies', label: 'Dependencies' }, { id: 'state-flow', label: 'State Flow' }, { id: 'architecture', label: 'Architecture' },
  ] },
];

export const featureById = (id: string): ExtrasFeature | undefined => FEATURES.find((f) => f.id === id);

/** URL of a tool page, optionally on a sub-tab. `embed` hides the page's own back link inside the app. */
export function featureUrl(f: ExtrasFeature, tab?: string, embed = false): string {
  const q = [embed ? 'embed=1' : '', tab ? 'tab=' + encodeURIComponent(tab) : ''].filter(Boolean).join('&');
  return encodeURI(f.file).replace(/'/g, '%27') + (q ? '?' + q : '');
}
