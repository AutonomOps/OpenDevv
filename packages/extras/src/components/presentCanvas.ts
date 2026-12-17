import { toast } from './Toast';

export function presenting(canvas: HTMLElement | null): boolean {
  return !!canvas && (document.fullscreenElement === canvas || (!!canvas.popover && canvas.matches(':popover-open')));
}

// Electron deliberately denies system fullscreen requests. Use the document's
// top layer so the live diagram stays interactive inside the current window,
// even if its normal ancestors clip overflow. Escape dismisses an auto popover.
function presentInWindow(canvas: HTMLElement) {
  const origin = document.activeElement;
  const style = canvas.style.cssText;
  const restore = () => {
    if (canvas.matches(':popover-open')) return;
    canvas.removeEventListener('toggle', restore);
    canvas.removeAttribute('popover');
    canvas.style.cssText = style;
    if (origin instanceof HTMLElement) origin.focus({ preventScroll: true });
  };
  canvas.popover = 'auto';
  canvas.addEventListener('toggle', restore);
  Object.assign(canvas.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%', minHeight: '0',
    border: '0', margin: '0', boxSizing: 'border-box', padding: canvas.style.padding || '0',
  });
  // The dependency list normally borrows its dark background from the panel.
  if (!canvas.style.background) canvas.style.background = '#0A1222';
  try {
    canvas.showPopover();
    canvas.querySelector<HTMLElement>('[aria-label="Full screen"]')?.focus({ preventScroll: true });
  } catch (error) {
    restore();
    throw error;
  }
}

export async function togglePresentation(canvas: HTMLElement): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (presenting(canvas)) canvas.hidePopover();
    else if (location.protocol === 'app:') presentInWindow(canvas);
    else await canvas.requestFullscreen();
  } catch {
    toast('Full screen is unavailable in this window.', 'err');
  }
}

// Present the wrapper that owns the canvas and its controls. A document-wide
// SVG search also matches navigation icons, often before the graph renders.
export function presentCanvas() {
  const canvas = document.querySelector<HTMLElement>('[data-presentation-canvas]');
  if (canvas) return togglePresentation(canvas);
  toast('Open a diagram or graph to present it.', 'err');
}
