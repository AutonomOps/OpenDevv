import { toast } from './Toast';

// Present the wrapper that owns the canvas and its controls. A document-wide
// SVG search also matches navigation icons, often before the graph renders.
export async function presentCanvas(): Promise<void> {
  const canvas = document.querySelector<HTMLElement>('[data-presentation-canvas]');
  if (!canvas) {
    toast('Open a diagram or graph to present it.', 'err');
    return;
  }
  try {
    await canvas.requestFullscreen();
  } catch {
    toast('Full screen is unavailable in this window.', 'err');
  }
}
