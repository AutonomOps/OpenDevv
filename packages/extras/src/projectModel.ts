/**
 * extras/projectModel.ts
 *
 * Per-project default model (Workspaces → a project's details → "Model for this project"). The map lives in
 * localStorage (opendevv.extras.projectModels = { projectName: modelId }); ProjectState records the open project's
 * name in window.__opendevvProject, and ask() / askStream() use the project's model when a call names none.
 * The model runs on the route you are connected to (key, subscription or engine); test mode keeps its own model.
 */
export const PROJECT_MODELS_KEY = 'opendevv.extras.projectModels';

export function projectModels(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(PROJECT_MODELS_KEY) || '{}') || {}; } catch { return {}; }
}

export function setProjectModel(project: string, model: string): void {
  const m = projectModels();
  if (model.trim()) m[project] = model.trim(); else delete m[project];
  try { localStorage.setItem(PROJECT_MODELS_KEY, JSON.stringify(m)); } catch { /* blocked */ }
}

/** The model for the project open on this page, or '' when none is set. */
export function currentProjectModel(): string {
  const name = String((window as any).__opendevvProject || '');
  return name ? projectModels()[name] || '' : '';
}
