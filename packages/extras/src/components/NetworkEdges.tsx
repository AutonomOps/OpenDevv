/** @jsx h */
/**
 * extras/components/NetworkEdges.tsx
 *
 * <OpenDevvNetworkEdges edges="{{ netEdges }}" />: the lines of Prompt Lab's Expert Network. Coordinates are percentages
 * of the container, so the nodes (positioned in the template with left/top percentages) and the lines always line up
 * at any size. Hot edges (the selected or hovered expert) are drawn in the accent colour on top.
 */
import { h } from '../../../runtime/src/shared/react';

interface Edge { key: string; x1: number; y1: number; x2: number; y2: number; hot: boolean }

export function NetworkEdges(props: { edges?: Edge[] }) {
  const edges = props.edges || [];
  const line = (e: Edge) => (
    <line key={e.key} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke={e.hot ? 'var(--e-accent)' : 'var(--e-line-2)'} strokeWidth={e.hot ? 2.2 : 1} strokeOpacity={e.hot ? 0.9 : 0.55} vectorEffect="non-scaling-stroke" strokeDasharray={e.hot ? undefined : '3 4'} />
  );
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
      {edges.filter((e) => !e.hot).map(line)}
      {edges.filter((e) => e.hot).map(line)}
    </svg>
  );
}
