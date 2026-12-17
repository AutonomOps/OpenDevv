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
  const previousTabIndex = canvas.getAttribute('tabindex');
  // Filters can replace their cards during presentation. Resolve the active
  // tab stops on each key press, including keyboard-selectable SVG nodes.
  const controls = () => Array.from(canvas.querySelectorAll<HTMLElement | SVGElement>(
    'button, a[href], input, select, textarea, [tabindex]',
  )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert], [aria-hidden="true"]')
    // Hidden SVG groups can pass Chromium's visibility check but have no box.
    && el.getClientRects().length > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  const keepFocus = (event: KeyboardEvent) => {
    if (!canvas.matches(':popover-open')) return;
    // Let Escape close the popover without also clearing the graph selection.
    if (event.key === 'Escape') event.stopPropagation();
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const items = controls();
    const index = items.findIndex(el => el === document.activeElement);
    const next = event.shiftKey ? items[index - 1] ?? items.at(-1) : items[index + 1] ?? items[0];
    (next ?? canvas).focus();
  };
  const restore = () => {
    if (canvas.matches(':popover-open')) return;
    canvas.removeEventListener('toggle', restore);
    canvas.removeEventListener('keydown', keepFocus);
    if (previousTabIndex === null) canvas.removeAttribute('tabindex');
    else canvas.setAttribute('tabindex', previousTabIndex);
    canvas.removeAttribute('popover');
    canvas.style.cssText = style;
    if (origin instanceof HTMLElement) origin.focus({ preventScroll: true });
  };
  canvas.popover = 'auto';
  canvas.tabIndex = -1;
  canvas.addEventListener('toggle', restore);
  canvas.addEventListener('keydown', keepFocus);
  Object.assign(canvas.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%', minHeight: '0',
    border: '0', margin: '0', boxSizing: 'border-box', padding: canvas.style.padding || '0',
  });
  // The dependency list normally borrows its dark background from the panel.
  if (!canvas.style.background) canvas.style.background = '#0A1222';
  try {
    canvas.showPopover();
    const items = controls();
    const exit = items.find(el => el.getAttribute('aria-label') === 'Full screen');
    (exit ?? items[0] ?? canvas).focus({ preventScroll: true });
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
