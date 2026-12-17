/**
 * extras/handoffs.ts
 *
 * Hand-offs between Extras tools that are read when a page opens (written by studio/workshop.ts):
 *   opendevv.flowiq.handoff     { kind: 'mermaid' | 'sql' | 'openapi', text, title }  → Flow IQ opens the diagram,
 *                                imports the schema, or prepares the API designer
 *   opendevv.testpilot.handoff  { plan, title }  → TestPilot uses the test plan as the focus of its flight plan
 * And the Studio pages' URL parameters: ?restore=<history id> (Document Library), ?template=<id> (Template gallery).
 * Each hand-off is used once and only within ten minutes of being written.
 */
import type { FlowIQController } from './flowiq/controller';

const take = (key: string): any => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    localStorage.setItem(key, 'null');
    return v && Date.now() - (v.at || 0) < 10 * 60 * 1000 ? v : null;
  } catch {
    return null;
  }
};

/** Flow IQ: returns a note for the page, or '' when there was nothing to take. */
export function takeFlowIqHandoff(ctl: FlowIQController): string {
  const h = take('opendevv.flowiq.handoff');
  if (!h || typeof h.text !== 'string') return '';
  const title = String(h.title || 'Blueprint');
  if (h.kind === 'sql') {
    ctl.setTab('db-schema');
    ctl.importSqlText(h.text, title);
    return `Schema from ${title} imported`;
  }
  if (h.kind === 'openapi') {
    // This is a new design. Leaving the restored diagram in place would re-enable
    // refinement on a tab switch and send the old diagram with the specification.
    ctl.setTab('api');
    ctl.setDiagram('api', undefined);
    ctl.refine = false;
    if (ctl.proj.selected.size) ctl.proj.setAll(false);
    ctl.prompts = { ...(ctl.prompts || {}), api: `Design the API described by this OpenAPI document (from ${title}):\n\n${h.text.slice(0, 12000)}` };
    return `The API from ${title} is ready in the API designer: press Draw`;
  }
  const first = h.text.trim().split('\n')[0] || '';
  const tab = /^sequenceDiagram/.test(first) ? 'sequence' : /^classDiagram/.test(first) ? 'uml' : /^stateDiagram/.test(first) ? 'state-machine' : /^erDiagram/.test(first) ? 'data-map' : 'flow';
  ctl.setTab(tab);
  ctl.setDiagram(tab, { title, mermaid: h.text, notes: [`From ${title}. Edit the Mermaid code or describe a change and press Refine.`], artefact: '', at: Date.now(), model: '', prompt: '' });
  ctl.refine = true;
  return `Diagram from ${title} opened`;
}

/** TestPilot: the test plan becomes the focus of the next flight plan. */
export function takeTestPilotHandoff(ctl: any): string {
  const h = take('opendevv.testpilot.handoff');
  if (!h || typeof h.plan !== 'string') return '';
  ctl.focus = `Follow this test plan from ${h.title || 'Blueprint'}:\n${h.plan.slice(0, 8000)}`;
  return `Test plan from ${h.title || 'Blueprint'} loaded as the focus`;
}

/** Studio tools: ?restore=<id> reopens a saved run, ?template=<id> applies a template (built-in or your own). */
export function studioUrlParams(ctl: any): void {
  const q = new URLSearchParams(location.search);
  const r = q.get('restore');
  if (r && ctl.history && ctl.history.some((h: any) => h.id === r)) ctl.restore(r);
  const t = q.get('template');
  if (t) {
    const own = (() => { try { return JSON.parse(localStorage.getItem(`opendevv.extras.${ctl.featureId}.userTemplates`) || '[]'); } catch { return []; } })().find((x: any) => x.id === t);
    if (own && typeof own.text === 'string') { ctl.input = own.text; ctl.saveDraft(); }
    else { ctl.pickTemplate(t); ctl.applyTemplate(); }
  }
}
