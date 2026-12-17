import { forceLayout } from './layout';

// Only topology crosses the worker boundary. Labels, paths and source stay in the page.
self.onmessage = ({ data }: MessageEvent<{ pairs: number[]; groups: Int32Array }>) => {
  const positions = forceLayout(data.groups.length, data.pairs, data.groups);
  self.postMessage(positions, { transfer: [positions.buffer] });
};
