/**
 * extras/components/Img.tsx
 *
 * An <img> whose src only exists at runtime (object URLs of dropped images, a pixel-diff data URL). Templates mount it
 * through <x-import component-from-global-scope="OpenDevvImg">, so the page never holds an <img src="{{ … }}"> that the
 * browser would try to fetch while the template is parsed.
 */
import { h } from '../../../runtime/src/shared/react';

export function Img(props: { src?: string; alt?: string; maxHeight?: string; overlay?: boolean; opacity?: string }) {
  if (!props.src) return null;
  const base = { borderRadius: 12 };
  const style = props.overlay
    ? { ...base, position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill', opacity: props.opacity != null ? Number(props.opacity) : 1 }
    : { ...base, display: 'block', maxWidth: '100%', maxHeight: props.maxHeight || '420px', objectFit: 'contain', border: '1px solid var(--e-line)', background: 'repeating-conic-gradient(#eee 0 25%, #fff 0 50%) 50% / 16px 16px' };
  return h('img', { src: props.src, alt: props.alt || '', style });
}
